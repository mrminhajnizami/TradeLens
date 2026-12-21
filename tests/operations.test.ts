import test from 'node:test';
import assert from 'node:assert/strict';
import { advertisingMetrics, financialPeriod, outstandingCod, stockMetrics } from '../src/app/operations.ts';
import { profit } from '../src/app/finance.ts';
import type { Entry, Values } from '../src/app/model.ts';

const row=(id:string,collection:string,values:Values):Entry=>({id,collection,created:'2026-12-01T00:00:00Z',updated:'2026-12-01T00:00:00Z',values});
test('PKR costing uses revenue rates, paid acquisition override and total-cost ROI',()=>{
  const actual=profit({price:2500,cost:1000,shipping:50,packaging:35,courierCost:250,acquisitionCost:300,adRate:20,adCost:500,
    rtoCost:65,otherCost:25,taxRate:4,marketRate:0,targetMargin:20,investmentBasis:'Total cost'})!;
  assert.equal(actual.landedPerUnit,1050);
  assert.equal(actual.totalCost,1825);
  assert.equal(actual.unit,675);
  assert.equal(actual.margin,27);
  assert.equal(actual.roi,675/1825*100);
  assert.equal(actual.breakEven,1796.88);
  assert.equal(actual.targetPrice,2269.74);
  assert.equal(actual.maxAcquisition,475);
  assert.ok(Math.abs(actual.estimatedRoas!-2500/300)<1e-12);
  assert.equal(profit({price:100,cost:60,inboundDuty:5,inboundClearance:10,tax:4})?.landedPerUnit,79);
});
test('ad metrics distinguish delivered from placed orders and missing from zero',()=>{
  assert.deepEqual(advertisingMetrics({spend:200,impressions:1000,clicks:30,placed:4,deliveredOrders:2,revenue:600,deliveredRevenue:300}),{
    ctr:3,cpc:200/30,cpm:200,conversionRate:13.333333333333334,placedCac:50,deliveredCac:100,roas:3,deliveredRoas:1.5,
  });
  assert.equal(advertisingMetrics({spend:0,clicks:10}).cpc,0);
  assert.equal(advertisingMetrics({spend:20,deliveredOrders:0}).deliveredCac,null);
  assert.equal(advertisingMetrics({spend:20,deliveredOrders:2}).deliveredRoas,null);
});
test('actual P&L uses sold quantity, recovered cost, refunds and cash on separate dates',()=>{
  const order=row('o','orders',{date:'2026-12-01',delivered:'2026-12-04',earnedOn:'2026-12-04',orderAmount:5000,quantity:2,cost:1000,status:'Refunded',
    paymentMethod:'COD',collected:5000,settled:3500,settlementDate:'2026-12-06',currency:'PKR',item:'i',product:'p',courierFee:250,codFee:50});
  const inventory=row('i','inventory',{currency:'PKR',cost:1000,product:'p'});
  const purchase=row('m','movements',{item:'i',type:'Stock in',reason:'Purchase',date:'2026-12-02',quantity:20,cost:1000,currency:'PKR'});
  const returned=row('r','returns',{date:'2026-12-05',order:'o',resolution:'Resolved',refund:2500,recovered:1,returnShipping:250,currency:'PKR'});
  const refundReceipt=row('e','expenses',{order:'o',category:'Refunds',amount:2500,currency:'PKR',date:'2026-12-05'});
  const advertising=row('ad','expenses',{category:'Advertising',amount:500,currency:'PKR',date:'2026-12-04',product:'p'});
  const comparable=[order,inventory,purchase,returned,refundReceipt,advertising,{...order,id:'snapshot',values:{...order.values,sheetSnapshot:true}}];
  const month=financialPeriod({currency:'PKR',start:'2026-12-01',date:'2026-12-31',product:'p'},comparable)!;
  assert.equal(month.salesRevenue,5000);
  assert.equal(month.refunds,2500);
  assert.equal(month.cogs,1000);
  assert.equal(month.netProfit,450);
  assert.equal(month.cashIn,3500);
  assert.equal(month.codDue,1500);
  assert.equal(month.cashOut,23550);
  assert.equal(financialPeriod({currency:'PKR',start:'2026-12-04',date:'2026-12-04'},comparable)?.cashIn,0);
  assert.equal(outstandingCod({...order.values,status:'Dispatched'}),null);
  assert.equal(outstandingCod({...order.values,collected:0,settled:0}),0);
  assert.equal(stockMetrics(inventory,[purchase],{available:18,reserved:2}).stockValue,20000);
});
