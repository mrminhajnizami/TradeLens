import { Decimal } from 'decimal.js';
import { enumValue, number, type Entry, type Values } from './model.ts';

import { activeRemittances, expectedRemittance } from './courier.ts';

const sum=(amounts:number[])=>amounts.reduce((total,amount)=>total.plus(amount),new Decimal(0)).toNumber();
const multiply=(first:number,second:number)=>new Decimal(first).times(second).toNumber();
const ratio=(a:number|null,b:number|null,scale=1)=>a!==null&&b!==null&&b>0?new Decimal(a).div(b).times(scale).toNumber():null;
const snapshot=(row:Entry)=>row.values['sheetSnapshot']===true;
const earned=(values:Values)=>values['status']==='Delivered'||!!values['earnedOn']||
  !!values['delivered']&&['Refunded','Returned'].includes(String(values['status']));

export function advertisingMetrics(values:Values) {
  const read=(key:string)=>number(values[key]);
  const spend=read('spend'), clicks=read('clicks'), placed=read('placed'), impressions=read('impressions');
  return {
    ctr:ratio(clicks,impressions,100),cpc:ratio(spend,clicks),cpm:ratio(spend,impressions,1000),
    conversionRate:ratio(placed,clicks,100),placedCac:ratio(spend,placed),deliveredCac:ratio(spend,read('deliveredOrders')),
    roas:ratio(read('revenue'),spend),deliveredRoas:ratio(read('deliveredRevenue'),spend),
  };
}
export function orderAmount(values:Values) {
  const amount=number(values['orderAmount']), price=number(values['price']), quantity=number(values['quantity']);
  return amount??(price!==null&&quantity!==null&&quantity>0?multiply(price,quantity):null);
}
export function outstandingCod(values:Values,ledger:Entry[]=[]) {
  const payments=activeRemittances(ledger);
  if(payments.length){
    const expected=expectedRemittance(payments[0].values);
    return expected===null?null:Math.max(0,sum([expected,...payments.map(payment=>-(number(payment.values['receivedAmount'])??0))]));
  }
  if(values['paymentMethod']!=='COD' || !['Delivered','Refunded','Returned'].includes(String(values['status'])))return null;
  const collected=number(values['collected']);
  return collected===null?null:Math.max(0,sum([collected,-(number(values['settled'])??0)]));
}
export function stockMetrics(stock:Entry,movements:Entry[],balance:{available:number;reserved:number}|null) {
  const rows=movements.filter(row=>row.values['item']===stock.id&&!snapshot(row));
  const units=(types:string[],reason?:string)=>sum(rows.filter(row=>types.includes(String(row.values['type']))&&(!reason||row.values['reason']===reason))
    .map(row=>number(row.values['quantity'])??0));
  const cost=number(stock.values['cost']);
  return {
    availableStock:balance?.available??null,reservedStock:balance?.reserved??null,
    openingStock:units(['Stock in','Adjustment in'],'Opening stock'),receivedStock:units(['Stock in']),
    dispatchedStock:units(['Stock out','Dispatch reserved']),returnedStock:units(['Return']),
    damagedStock:units(['Adjustment out'],'Damage'),
    stockValue:balance&&cost!==null?multiply(balance.available+balance.reserved,cost):null,
  };
}

export function financialPeriod(scope:Values, rows:Entry[]) {
  const currency=scope['currency'];
  if(!currency)return null;
  const clients=new Map(rows.filter(row=>row.collection==='clients').map(row=>[row.id,row.values]));
  const orders=new Map(rows.filter(row=>row.collection==='orders'&&!snapshot(row)).map(row=>[row.id,row.values]));
  const inventory=new Map(rows.filter(row=>row.collection==='inventory'&&!snapshot(row)).map(row=>[row.id,row.values]));
  const inPeriod=(date:string)=>!scope['start']&&!scope['date']||!!date&&
    (!scope['start']||date>=String(scope['start']))&&(!scope['date']||date<=String(scope['date']));
  const related=(row:Entry)=>{
    const linked=orders.get(String(row.values['order']))??inventory.get(String(row.values['item']));
    const product=row.values['product']??linked?.['product'], client=row.values['client']??linked?.['client'];
    const market=row.values['market']??linked?.['market']??clients.get(String(client))?.['market'];
    return !snapshot(row)&&(row.values['currency']??linked?.['currency'])===currency&&
      (!scope['market']||market===scope['market'])&&(!scope['client']||client===scope['client'])&&
      (!scope['product']||product===scope['product']);
  };
  const businessRows=rows.filter(related);
  const at=(row:Entry,key='date')=>enumValue(row.values[key],row.created.slice(0,10));
  const orderRows=businessRows.filter(row=>row.collection==='orders');
  const earnedOrders=orderRows.filter(row=>{
    const values=row.values;
    return earned(values)&&inPeriod(enumValue(values['earnedOn']??values['delivered'],at(row)));
  });
  const resolved=businessRows.filter(row=>row.collection==='returns'&&row.values['resolution']==='Resolved');
  const returnRows=resolved.filter(row=>inPeriod(at(row)));
  const resolvedOrders=new Set(resolved.map(row=>row.values['order']));
  const expenseRows=businessRows.filter(row=>row.collection==='expenses'&&!row.values['included']&&inPeriod(at(row))&&
    !['Product purchase','Customs'].includes(String(row.values['category']))&&
    !(['Refunds','Returns'].includes(String(row.values['category']))&&resolvedOrders.has(row.values['order'])));
  const remittances=activeRemittances(businessRows);
  const payments=new Map<Values[string],Entry[]>();
  for(const payment of remittances){
    const id=payment.values['order'];
    payments.set(id,[...(payments.get(id)??[]),payment]);
  }
  const expense=(...categories:string[])=>sum(expenseRows.filter(row=>categories.includes(String(row.values['category']))).map(row=>number(row.values['amount'])??0));
  const orderExpenses=(key:string,receiptKey?:string)=>sum(earnedOrders.map(row=>
    number(row.values[key])??(receiptKey?number(payments.get(row.id)?.[0]?.values[receiptKey]):null)??0));

  const revenueParts=earnedOrders.map(row=>orderAmount(row.values));
  const salesRevenue=revenueParts.some(value=>value===null)?null:sum(revenueParts as number[]);
  const refunds=sum([expense('Refunds'),...returnRows.map(row=>number(row.values['refund'])??0)]);
  const restoredValue=sum(returnRows.map(row=>{
    const linked=orders.get(String(row.values['order']));
    return linked&&earned(linked)?multiply(number(linked?.['cost'])??0,number(row.values['recovered'])??0):0;
  }));
  const goods=earnedOrders.map(row=>{
    const quantity=number(row.values['quantity']), cost=number(row.values['cost']);
    return cost!==null&&quantity!==null&&quantity>0?multiply(cost,quantity):null;
  });
  const cogs=goods.some(value=>value===null)?null:sum([...(goods as number[]),-restoredValue]);
  const netRevenue=salesRevenue===null?null:sum([salesRevenue,-refunds]);
  const grossProfit=netRevenue===null||cogs===null?null:sum([netRevenue,-cogs]);
  const actualAds=expense('Advertising');
  const courierExpenses=sum([expense('Shipping'),orderExpenses('courierFee','bookingCharge')]);
  const packagingExpenses=sum([expense('Packaging'),orderExpenses('packagingTotal')]);
  const paymentFees=sum([expense('Marketplace fees','Payment fees'),orderExpenses('codFee','codServiceCharge'),orderExpenses('paymentTotal')]);
  const returnLosses=sum([expense('Returns'),...returnRows.map(row=>sum([number(row.values['courierFee'])??0,number(row.values['returnShipping'])??0]))]);
  const hostingCosts=expense('Hosting','Software'), employeeExpenses=expense('Employees');
  const otherExpenses=expense('Storage','Taxes','Miscellaneous');
  const operating=sum([actualAds,courierExpenses,packagingExpenses,paymentFees,returnLosses,hostingCosts,employeeExpenses,otherExpenses]);
  const netProfit=grossProfit===null?null:sum([grossProfit,-operating]);
  const due=earnedOrders.filter(row=>row.values['paymentMethod']==='COD').map(row=>outstandingCod(row.values,payments.get(row.id)));
  const codDue=due.some(value=>value===null)?null:sum(due as number[]);
  const courierCash=remittances.filter(row=>!!row.values['receivedOn']&&inPeriod(String(row.values['receivedOn'])))
    .map(row=>number(row.values['receivedAmount'])??0);
  const cashIn=sum([...courierCash,...orderRows.map(row=>{
    const values=row.values;
    if(payments.has(row.id))return 0;
    const paidOn=values['paymentMethod']==='COD'?values['settlementDate']:values['paidOn'];
    return paidOn&&inPeriod(String(paidOn))?(number(values[values['paymentMethod']==='COD'?'settled':'collected'])??0):0;
  })]);
  const purchases=businessRows.filter(row=>row.collection==='movements'&&row.values['type']==='Stock in'&&row.values['reason']==='Purchase'&&inPeriod(at(row)));
  const purchaseCash=sum(purchases.map(row=>multiply(number(row.values['quantity'])??0,number(row.values['cost'])??0)));
  const cashOut=sum([operating,refunds,purchaseCash]);
  const unknownCost=earnedOrders.some(row=>number(row.values['cost'])===null);
  const dispatched=orderRows.filter(row=>['Dispatched','In transit','Delivered','Returned','Returned to Origin','Refunded','Delayed'].includes(String(row.values['status']))&&
    inPeriod(enumValue(row.values['dispatch'],at(row))));
  const rto=dispatched.filter(row=>row.values['status']==='Returned to Origin').length;
  return {salesRevenue,refunds,netRevenue,cogs,grossProfit,actualAds,courierExpenses,packagingExpenses,paymentFees,
    returnLosses,hostingCosts,employeeExpenses,otherExpenses,netProfit,marginActual:ratio(netProfit,netRevenue,100),
    roiActual:ratio(netProfit,cogs===null||unknownCost?null:sum([cogs,operating]),100),codDue,cashIn,cashOut,cashFlow:sum([cashIn,-cashOut]),
    deliveredOrders:earnedOrders.length,rtoRate:ratio(rto,dispatched.length,100)};
}
