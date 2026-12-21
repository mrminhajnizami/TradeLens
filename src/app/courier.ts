import { Decimal } from 'decimal.js';
import { enumValue, number, type Entry, type Values } from './model.ts';

const read=(values:Values,key:string)=>number(values[key]);
const total=(values:Values,keys:string[])=>keys.reduce((sum,key)=>sum.plus(read(values,key)??0),new Decimal(0));
const ratio=(amount:number|null,base:number|null,scale=1)=>amount!==null&&base!==null&&base>0?new Decimal(amount).div(base).times(scale).toNumber():null;
const dayDifference=(from:unknown,to:unknown)=>{
  if(typeof from!=='string'||typeof to!=='string')return null;
  const days=(Date.parse(to)-Date.parse(from))/86_400_000;
  return Number.isFinite(days)?days:null;
};

export function courierQuote(values:Values,weightOverride?:number){
  const weight=weightOverride??read(values,'actualWeight');
  const dimensions=['length','width','height'].map(key=>read(values,key));
  const divisor=read(values,'volumeDivisor');
  const volumetric=number(values['volumetricWeight'])??(divisor&&divisor>0&&dimensions.every(value=>value!==null)?
    dimensions.reduce((volume,value)=>volume.times(value!),new Decimal(1)).div(divisor).toNumber():null);
  const step=read(values,'weightStep')??250;
  const chargeable=weight===null&&volumetric===null||step<=0?null:new Decimal(Math.max(weight??0,volumetric??0)).div(step).ceil().times(step).toNumber();
  const slab=chargeable===null||chargeable<=0?null:
    read(values,chargeable<=250?'rate250':chargeable<=500?'rate500':'rate1000');
  const extra=read(values,'additionalWeightFee');
  const base=slab===null||chargeable===null||chargeable>1000&&extra===null?null:
    new Decimal(slab).plus(chargeable>1000?new Decimal(chargeable-1000).div(step).ceil().times(extra!):0);
  const cod=read(values,'codAmount'), codType=values['codChargeType'];
  const codFixed=read(values,'codFixed'), codRate=read(values,'codRate');
  const applicable=codType==='Fixed'&&codFixed!==null?new Decimal(codFixed):
    codType==='Percentage'&&codRate!==null&&cod!==null?new Decimal(cod).times(codRate).div(100):null;
  const codFee=cod===0?0:applicable===null?null:Decimal.max(applicable,read(values,'minimumCodFee')??0).toNumber();
  const subtotal=base!==null&&(codFee!==null||(!codType&&cod===null))?
    base.plus(codFee??0).plus(total(values,['pickupFee','insuranceFee'])):null;
  const surcharge=(prefix:string,basis:Decimal)=>{
    const mode=values[prefix+'Type'], amount=read(values,prefix+'Charge');
    return amount===null?new Decimal(0):mode==='Percentage'?basis.times(amount).div(100):new Decimal(amount);
  };
  const withFuel=subtotal?.plus(surcharge('fuel',subtotal));
  return {volumetricWeight:volumetric,chargeableWeight:chargeable,calculatedCodFee:codFee,
    quotedTotal:withFuel?.plus(surcharge('gst',withFuel)).toNumber()??null};
}

export function courierPerformance(values:Values){
  const dispatched=read(values,'dispatched'), delivered=read(values,'deliveredOrders'), rto=read(values,'rtoOrders'),
    lost=read(values,'lost'), damaged=read(values,'damagedParcels'), onTime=read(values,'onTime');
  const amounts=['outboundExpense','courierCodExpense','returnExpense','additionalCourierExpense','serviceSurcharges'];
  const expense=amounts.every(key=>read(values,key)!==null)?total(values,amounts).toNumber():null;
  const finalized=[delivered,rto,lost,damaged].every(value=>value!==null)?(delivered!+rto!+lost!+damaged!):null;
  const valid=dispatched!==null&&(finalized??((delivered??0)+(rto??0)+(lost??0)+(damaged??0)))<=dispatched&&
    (onTime===null||delivered!==null&&onTime<=delivered);
  const success=valid?ratio(delivered,dispatched,100):null;
  const complete=valid&&dispatched!>=10&&finalized!==null&&finalized>=10&&success!==null&&expense!==null&&read(values,'averageDelivery')!==null&&read(values,'averageSettlement')!==null;
  return {
    courierExpense:expense,deliverySuccess:success,rtoRate:valid?ratio(rto,dispatched,100):null,
    finalizedSuccess:valid?ratio(delivered,finalized,100):null,onTimeRate:valid?ratio(onTime,delivered,100):null,
    perDispatch:valid?ratio(expense,dispatched):null,perDelivery:valid?ratio(expense,delivered):null,
    courierRecommendation:complete?'Compare cost, delivery and settlement':'Insufficient comparable observations',
  };
}

export function expectedRemittance(values:Values){
  const collected=read(values,'codAmount');
  if(collected===null)return null;
  const service=total(values,['bookingCharge','codServiceCharge','otherDeductions']);
  const separately=read(values,'paidSeparately')??0;
  return new Decimal(collected).minus(Decimal.max(0,service.minus(separately))).minus(read(values,'withholding')??0).toNumber();
}
export const activeRemittances=(rows:Entry[])=>rows.filter(row=>row.collection==='courier-records'&&row.values['courierKind']==='remittance'&&
  row.values['sheetSnapshot']!==true&&row.values['status']!=='Archived');
export const remittanceKey=(values:Values)=>JSON.stringify([values['order'],enumValue(values['batch']).trim().toLowerCase(),enumValue(values['bankRef']).trim().toLowerCase()]);

export function remittanceMetrics(values:Values,rows:Entry[],id?:string){
  const siblings=activeRemittances(rows).filter(row=>row.id!==id&&row.values['order']===values['order']&&row.values['currency']===values['currency']);
  const expected=expectedRemittance(values);
  const allocated=total(values,['receivedAmount']).plus(siblings.reduce((sum,row)=>sum.plus(read(row.values,'receivedAmount')??0),new Decimal(0)));
  const difference=expected===null?null:new Decimal(expected).minus(allocated).toNumber();
  return {
    expectedRemittance:expected,orderReceived:allocated.toNumber(),remittanceOutstanding:difference===null?null:Math.max(0,difference),
    paymentDiscrepancy:difference===null?null:-difference,settlementDelay:dayDifference(values['expectedSettlement'],values['receivedOn']),
    remittanceStatus:difference===null?'Enter COD amount':difference===0?'Reconciled':difference<0?'Overpaid':allocated.gt(0)?'Partial':'Outstanding',
  };
}

export function validateCourierRecord(values:Values){
  if(values['sheetSnapshot']===true)return;
  if(values['courierKind']==='remittance'){
    if(!values['order'])throw new Error('Select a saved COD order.');
    if(expectedRemittance(values)===null||expectedRemittance(values)!<0)throw new Error('Enter the COD amount and review deductions.');
    if((read(values,'receivedAmount')??0)>0&&(!values['batch']||!values['bankRef']||!values['receivedOn']))
      throw new Error('A remittance needs a batch ID, bank reference and receipt date.');
  }
  if(values['courierKind']==='performance'){
    const keys=['dispatched','deliveredOrders','pendingParcels','rtoOrders','lost','damagedParcels','onTime','late','complaints','resolvedComplaints'];
    if(keys.some(key=>read(values,key)!==null&&!Number.isSafeInteger(read(values,key))))throw new Error('Parcel and complaint counts must be whole numbers.');
    const dispatched=read(values,'dispatched'), delivered=read(values,'deliveredOrders');
    if(dispatched!==null&&total(values,['deliveredOrders','pendingParcels','rtoOrders','lost','damagedParcels']).gt(dispatched))
      throw new Error('Tracked outcomes exceed dispatched orders. Count each parcel outcome once.');
    if(delivered!==null&&total(values,['onTime','late']).gt(delivered))throw new Error('On-time and late counts exceed deliveries.');
    const complaints=read(values,'complaints');
    if(complaints!==null&&(read(values,'resolvedComplaints')??0)>complaints)throw new Error('Resolved complaints exceed the complaint count.');
  }
}

export function validateRemittanceLedger(rows:Entry[]){
  const orders=new Map(rows.filter(row=>row.collection==='orders').map(row=>[row.id,row.values]));
  const posted=new Set<string>(), terms=new Map<string,number>();
  for(const row of activeRemittances(rows)){
    const v=row.values, order=orders.get(String(v['order']));
    if(!order||order['paymentMethod']!=='COD'||order['currency']!==v['currency'])throw new Error('Use an existing COD order and its currency.');
    if((read(order,'settled')??0)>0)throw new Error('This order already uses a consolidated settlement. Keep its payments in one ledger.');
    const expected=expectedRemittance(v);
    const prior=terms.get(String(v['order']));
    if(expected!==null&&prior!==undefined&&expected!==prior)throw new Error('Use the same expected net COD amount on each installment for an order.');
    if(expected!==null)terms.set(String(v['order']),expected);
    if((read(v,'receivedAmount')??0)>0){
      const key=remittanceKey(v);
      if(posted.has(key))throw new Error('This order already has a receipt for that bank reference and batch.');
      posted.add(key);
    }
  }
}
