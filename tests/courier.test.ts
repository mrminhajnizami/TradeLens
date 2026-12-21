import assert from 'node:assert/strict';
import test from 'node:test';
import { courierPerformance, courierQuote, expectedRemittance, remittanceMetrics, validateRemittanceLedger } from '../src/app/courier.ts';
import { financialPeriod } from '../src/app/operations.ts';
import type { Entry, Values } from '../src/app/model.ts';

const entry=(id:string,collection:string,values:Values):Entry=>({id,collection,created:'2026-12-21',updated:'2026-12-21',values});
const terms={courierKind:'remittance',currency:'PKR',order:'order-1',codAmount:2500,bookingCharge:250,codServiceCharge:40,
  paidSeparately:250,withholding:50,otherDeductions:10};
const first=entry('receipt-1','courier-records',{...terms,batch:'run-1',bankRef:'transfer-1',receivedAmount:1200,receivedOn:'2026-12-23'});
const second=entry('receipt-2','courier-records',{...terms,batch:'run-2',bankRef:'transfer-2',receivedAmount:500,receivedOn:'2026-12-24'});
const order=entry('order-1','orders',{currency:'PKR',paymentMethod:'COD',status:'Delivered',orderAmount:2500,collected:2500,quantity:1,cost:1000,earnedOn:'2026-12-21'});

test('courier rating uses volumetric weight, slab increments, COD minimum and taxable surcharge',()=>{
  const quote=courierQuote({actualWeight:1300,length:25,width:20,height:20,volumeDivisor:5,weightStep:250,rate1000:300,
    additionalWeightFee:40,codAmount:1000,codRate:2,codChargeType:'Percentage',minimumCodFee:35,fuelType:'Percentage',fuelCharge:10,
    gstType:'Percentage',gstCharge:15,withholding:100});
  assert.deepEqual(quote,{volumetricWeight:2000,chargeableWeight:2000,calculatedCodFee:35,quotedTotal:626.175});
  assert.equal(courierQuote({actualWeight:1400,rate1000:300}).quotedTotal,null);
  assert.equal(courierQuote({actualWeight:400,rate500:125,codAmount:0}).quotedTotal,125);
});
test('performance ratios use eligible observed denominators and missing costs stay unknown',()=>{
  const performance=courierPerformance({dispatched:20,deliveredOrders:12,pendingParcels:4,rtoOrders:2,lost:1,damagedParcels:1,onTime:9,
    averageDelivery:2,averageSettlement:5,outboundExpense:1400,courierCodExpense:120,returnExpense:250,additionalCourierExpense:0,serviceSurcharges:30});
  assert.equal(performance.deliverySuccess,60);
  assert.equal(performance.finalizedSuccess,75);
  assert.equal(performance.rtoRate,10);
  assert.equal(performance.onTimeRate,75);
  assert.equal(performance.perDelivery,150);
  assert.equal(courierPerformance({dispatched:0}).deliverySuccess,null);
  assert.equal(courierPerformance({dispatched:5,deliveredOrders:6}).deliverySuccess,null);
});
test('installments reconcile at order level and separately paid charges are deducted only once',()=>{
  assert.equal(expectedRemittance(terms),2400);
  const report=remittanceMetrics({...second.values,expectedSettlement:'2026-12-23'},[first,second],second.id);
  assert.equal(report.remittanceOutstanding,700);
  assert.equal(report.orderReceived,1700);
  assert.equal(report.remittanceStatus,'Partial');
  assert.equal(report.settlementDelay,1);
  const other=entry('order-2','orders',order.values);
  assert.doesNotThrow(()=>validateRemittanceLedger([order,other,first,second,entry('receipt-3','courier-records',{...first.values,order:'order-2'})]));
  assert.throws(()=>validateRemittanceLedger([order,first,entry('duplicate','courier-records',first.values)]),/already has a receipt/);
  assert.throws(()=>validateRemittanceLedger([{...order,values:{...order.values,settled:300}},first]),/consolidated settlement/);
});
test('actual finance includes remittances on receipt dates, service charges once, and excludes withholding from expenses',()=>{
  const rows=[order,first,second];
  const month=financialPeriod({currency:'PKR'},rows)!;
  assert.equal(month.salesRevenue,2500);
  assert.equal(month.cashIn,1700);
  assert.equal(month.codDue,700);
  assert.equal(month.courierExpenses,250);
  assert.equal(month.paymentFees,40);
  assert.equal(month.netProfit,1210);
  assert.equal(financialPeriod({currency:'PKR',start:'2026-12-24',date:'2026-12-24'},rows)?.cashIn,500);
});
