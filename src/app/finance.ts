import { Decimal } from 'decimal.js';
import type { Values } from './model';

function decimal(value: unknown): Decimal | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return null;
  try {
    const parsed = new Decimal(value);
    return parsed.isFinite() ? parsed : null;
  } catch {
    return null;
  }
}

export const defaultTargetMargin=20;

export function profit(values: Values, targetMargin=defaultTargetMargin) {
  const price = decimal(values['price']);
  const sourcing = decimal(values['cost']);
  const quantity = decimal(values['quantity']) ?? new Decimal(1);
  if (!price || !sourcing || price.isNegative() || sourcing.isNegative() || !quantity.isInteger() || quantity.lte(0)) return null;
  const expenseKeys=['shippingRevenue','marketRate','paymentRate','adRate','shipping','fixedFee','paymentFixed','adCost','packaging','tax','conversion','returns','otherCost','targetMargin','marketplaceAmount','internationalRate','taxRate','platformCost','acquisitionCost','codFee','rtoCost','inboundDuty','inboundClearance','courierCost','fulfillmentCost','handlingCost','damageAllowance','returnLossPerUnit','expectedReturnRate'];
  const percentKeys=['marketRate','paymentRate','adRate','targetMargin','internationalRate','taxRate','expectedReturnRate'];
  const invalid=(key:string)=>{
    const raw=values[key];
    if(raw===undefined||raw===null||raw==='')return false;
    const value=decimal(raw);
    return !value||value.isNegative()||percentKeys.includes(key)&&value.gt(100);
  };
  if(expenseKeys.some(invalid)||invalid('quantity'))return null;
  const get = (key: string) => decimal(values[key]) ?? new Decimal(0);
  const shippingRevenue = get('shippingRevenue');
  const has=(key:string)=>decimal(values[key])!==null;
  const marketplaceRate=has('marketplaceAmount')?new Decimal(0):get('marketRate');
  const marketplaceFixed=has('marketplaceAmount')?get('marketplaceAmount'):get('fixedFee');
  const advertisingRate=has('acquisitionCost')?new Decimal(0):get('adRate');
  const advertisingFixed=has('acquisitionCost')?get('acquisitionCost'):get('adCost');
  const feeRate=marketplaceRate.plus(get('paymentRate')).plus(advertisingRate)
    .plus(get('internationalRate')).plus(get('taxRate')).div(100);
  const priceOnly=values['feeBase']==='Item price';
  const landed=sourcing.plus(get('shipping')).plus(get('tax')).plus(get('inboundDuty')).plus(get('inboundClearance'));
  const expectedReturnRate=decimal(values['expectedReturnRate']);
  const returnLoss=decimal(values['returnLossPerUnit']);
  const returnAllowance=decimal(values['returns'])??(expectedReturnRate?.isZero()?new Decimal(0):
    expectedReturnRate&&returnLoss?expectedReturnRate.times(returnLoss).div(100):null);
  const damageAllowance=decimal(values['damageAllowance']);
  const otherCosts=['shipping','paymentFixed','packaging','tax','conversion','otherCost','platformCost','codFee','rtoCost','inboundDuty','inboundClearance','handlingCost']
    .reduce((sum,field)=>sum.plus(get(field)),marketplaceFixed.plus(advertisingFixed).plus(returnAllowance??0)
      .plus(damageAllowance??0).plus(has('fulfillmentCost')?get('fulfillmentCost'):get('courierCost')));
  const fixedCosts=sourcing.plus(otherCosts);
  const revenue=price.plus(shippingRevenue).times(quantity);
  const feeBase=priceOnly?price:price.plus(shippingRevenue);
  const fees=feeBase.times(quantity).times(feeRate);
  const totalCost = fixedCosts.times(quantity).plus(fees);
  const net = revenue.minus(totalCost);
  const investedCost=values['investmentBasis']==='Total cost'?totalCost:(values['investmentBasis']==='Landed cost'?landed:fixedCosts).times(quantity);
  const advertisingPerUnit=feeBase.times(advertisingRate).div(100).plus(advertisingFixed);
  const shippingNet = priceOnly ? shippingRevenue : shippingRevenue.times(new Decimal(1).minus(feeRate));
  const target = (decimal(values['targetMargin'])??new Decimal(targetMargin)).div(100);
  const breakEvenBase = new Decimal(1).minus(feeRate);
  const targetBase = breakEvenBase.minus(target);
  return {
    revenue: revenue.toNumber(), totalCost: totalCost.toNumber(), invested: investedCost.toNumber(),
    net: net.toNumber(), unit: net.div(quantity).toNumber(),
    damageAllowance:damageAllowance?.toNumber()??null, returnAllowance:returnAllowance?.toNumber()??null,
    marketplaceFeePerUnit:feeBase.times(marketplaceRate).div(100).plus(marketplaceFixed).toNumber(),
    advertisingPerUnit:advertisingPerUnit.toNumber(),
    landedPerUnit:landed.toNumber(), expensesPerUnit:totalCost.div(quantity).toNumber(),
    margin: revenue.isZero() ? null : net.div(revenue).times(100).toNumber(),
    roi: investedCost.isZero() ? null : net.div(investedCost).times(100).toNumber(),
    breakEven: breakEvenBase.lte(0) ? null : Decimal.max(0, fixedCosts.minus(shippingNet).div(breakEvenBase)).toDecimalPlaces(2, Decimal.ROUND_CEIL).toNumber(),
    minimumProfitPrice:breakEvenBase.lte(0)?null:Decimal.max(0,fixedCosts.minus(shippingNet).div(breakEvenBase)
      .times(100).floor().plus(1).div(100)).toNumber(),
    targetPrice: targetBase.lte(0) ? null : Decimal.max(0, fixedCosts.minus(shippingNet).plus(shippingRevenue.times(target)).div(targetBase)).toDecimalPlaces(2, Decimal.ROUND_UP).toNumber(),
    maxAcquisition:revenue.times(new Decimal(1).minus(target)).minus(totalCost).div(quantity).plus(advertisingPerUnit).toNumber(),
    estimatedRoas:advertisingPerUnit.gt(0)?revenue.div(quantity).div(advertisingPerUnit).toNumber():null,
    maxCost: revenue.times(new Decimal(1).minus(target)).minus(fees).div(quantity).minus(otherCosts).toNumber(),
  };
}

interface ScoreFactor {key:string; label:string; weight:number; target?:number; targetLabel?:string}
export const factors:ScoreFactor[]=[
  {key:'demand',label:'Demand',weight:25,target:300,targetLabel:'Monthly sales benchmark'},
  {key:'profit',label:'Net profit margin',weight:25,target:defaultTargetMargin,targetLabel:'Net margin benchmark (%)'},
  {key:'competition',label:'Competition',weight:15,target:50,targetLabel:'Active listings benchmark'},
  {key:'supplier',label:'Supplier reliability',weight:10,target:100,targetLabel:'Supplier rating benchmark'},
  {key:'shipping',label:'Shipping efficiency',weight:8,target:500,targetLabel:'Chargeable weight benchmark (g)'},
  {key:'fragility',label:'Fragility and return risk',weight:7,target:5,targetLabel:'Return rate benchmark (%)'},
  {key:'video',label:'Video advertising potential',weight:5},
  {key:'complexity',label:'Complexity, variations and seasonality',weight:5,target:3,targetLabel:'Variation count benchmark'},
];

export function currentScoreConfig(config:Values) {
  if(!Object.hasOwn(config,'delivery')&&!Object.hasOwn(config,'stability'))return config;
  if(factors.slice(4).some(factor=>Object.hasOwn(config,factor.key)))return config;
  // Retain the relative priorities of a saved scoring profile while giving new criteria their default weights.
  const baseline=[25,25,20,15];
  const priorities=factors.slice(0,4).map((factor,index)=>
    factor.weight*(decimal(config[factor.key])?.toNumber()??baseline[index])/baseline[index]);
  const total=priorities.reduce((sum,value)=>sum+value,0);
  if(total<=0)return config;
  const adapted={...config};
  let allocated=0;
  for(const [index,factor] of factors.slice(0,4).entries()){
    const weight=index===3?Number((75-allocated).toFixed(4)):Number((75*priorities[index]/total).toFixed(4));
    adapted[factor.key]=weight;
    allocated+=weight;
  }
  return adapted;
}

export function approvalBlocked(values:Values) {
  return values['compliance']==='Failed'||['High','Critical'].includes(String(values['risk']))||
    ['High','Critical'].includes(String(values['productComplianceRisk']));
}

function averageEvidence(...values:(number|null)[]){
  return values.some(value=>value===null)?null:values.reduce<number>((sum,value)=>sum+(value??0),0)/values.length;
}

export function score(values: Values, config: Values = {}, targetMargin=defaultTargetMargin, estimate=profit(values,targetMargin)) {
  config=currentScoreConfig(config);
  const numeric=(key:string,min=0,max=Infinity)=>{
    const value=decimal(values[key])?.toNumber();
    return value!==undefined&&value>=min&&value<=max?value:null;
  };
  const ascending=(value:number|null,target:number)=>value===null?null:Math.min(1,Math.max(0,value/target));
  const descending=(value:number|null,target:number)=>value===null?null:target/Math.max(target,value);
  const rank=(key:string,options:string[])=>{
    const index=options.indexOf(String(values[key]));
    return index<0?null:index/2;
  };
  const lessRisk=['High','Medium','Low'];
  const weight=numeric('productWeightG',0.01);
  const size=['productLengthCm','productWidthCm','productHeightCm'].map(key=>numeric(key,0.01));
  // Standard parcel planning estimate of 5,000 cubic centimetres per kilogram.
  const chargeableWeight=weight===null||size.some(value=>value===null)?null:
    Math.max(weight,size.reduce<number>((volume,value)=>volume*(value??0),1)/5);
  const variations=numeric('variationCount',1);
  const rate=numeric('expectedReturnRate',0,100);
  const ratios:Record<string,(target:number)=>number|null>={
    demand:target=>ascending(numeric('sales')??numeric('last30'),target),
    profit:target=>ascending(estimate?.margin??null,target),
    competition:target=>descending(numeric('activeListings'),target),
    supplier:target=>averageEvidence(ascending(numeric('supplierRating',0,100),target),
      rank('supplierStockStability',['Unstable','Variable','Stable'])),
    shipping:target=>descending(chargeableWeight,target),
    fragility:target=>averageEvidence(rank('fragilityRisk',lessRisk),descending(rate,target)),
    video:()=>rank('videoAdPotential',['Low','Medium','High']),
    complexity:target=>averageEvidence(rank('productComplexity',lessRisk),rank('seasonalDependency',lessRisk),
      descending(variations!==null&&Number.isSafeInteger(variations)?variations:null,target)),
  };
  const breakdown=factors.map(factor=>{
    const configured=decimal(config[factor.key])?.toNumber();
    const weight=configured!==undefined&&configured>=0&&configured<=100?configured:factor.weight;
    const target=decimal(config[factor.key+'Target'])?.toNumber()||
      (factor.key==='profit'?Math.max(0.01,decimal(values['targetMargin'])?.toNumber()??targetMargin):factor.target??1);
    const ratio=ratios[factor.key](target>0?target:factor.target??1);
    return {...factor,target,weight,points:ratio===null?null:ratio*weight};
  });
  const total=breakdown.reduce((sum,item)=>sum+item.weight,0);
  const assessed=breakdown.filter(item=>item.points!==null);
  const assessedWeight=assessed.reduce((sum,item)=>sum+item.weight,0);
  const partial=total-assessedWeight>1e-9;
  return {
    value:assessedWeight?Math.min(partial?99:100,Math.round(100*assessed.reduce((sum,item)=>sum+(item.points??0),0)/total)):null,
    coverage:total?Math.min(partial?99.9:100,Number((100*assessedWeight/total).toFixed(1))):0,
    breakdown,blocked:approvalBlocked(values),
  };
}
export function adMetrics(values: Values) {
  const get = (key: string) => decimal(values[key]);
  const impressions = get('impressions'), clicks = get('clicks'), spend = get('spend'), sales = get('revenue'), conversions = get('conversions');
  const ratio = (a: Decimal | null, b: Decimal | null, scale = 1) => a && b?.gt(0) ? a.div(b).times(scale).toNumber() : null;
  return {CTR:ratio(clicks, impressions, 100), CPC:ratio(spend, clicks), 'Conversion rate':ratio(conversions, clicks, 100),
    ROAS:ratio(sales, spend), CPA:ratio(spend, conversions), ACoS:ratio(spend, sales, 100)};
}
export function inventoryBalance(movements: Values[]) {
  let available = 0;
  let reserved = 0;
  for (const movement of movements) {
    const quantity = Number(movement['quantity']);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return null;
    switch (movement['type']) {
      case 'Stock in': case 'Return': case 'Adjustment in': available += quantity; break;
      case 'Stock out': case 'Adjustment out': available -= quantity; break;
      case 'Reserve': available -= quantity; reserved += quantity; break;
      case 'Release': reserved -= quantity; available += quantity; break;
      case 'Dispatch reserved': reserved -= quantity; break;
      default: return null;
    }
    if (available < 0 || reserved < 0) return null;
  }
  return {available, reserved};
}
