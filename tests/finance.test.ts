import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adMetrics, inventoryBalance, profit, score } from '../src/app/finance.ts';

test('quantity, shipping revenue, percentage fees, and ROI',()=>{
  const estimate=profit({price:'39.99',cost:'12.45',quantity:3,shipping:2.5,shippingRevenue:4.5,marketRate:12,fixedFee:0.3,paymentRate:2.9});
  assert.ok(estimate);
  assert.equal(estimate.revenue,133.47);
  assert.equal(estimate.net,67.83297);
  assert.equal(estimate.breakEven,13.43);
  assert.equal(estimate.invested,45.75);
  assert.equal(estimate.roi,148.2687868852459);
});
test('missing values, losses and zero denominators',()=>{
  assert.equal(profit({price:null,cost:4}),null);
  assert.equal(profit({price:10,cost:4,quantity:1.5}),null);
  assert.equal(profit({price:0,cost:5})?.margin,null);
  assert.equal(profit({price:1,cost:5})?.net,-4);
  assert.equal(profit({price:3,cost:4,marketRate:100})?.breakEven,null);
  assert.equal(profit({price:10,cost:4,marketRate:10,feeBase:'Item price',shippingRevenue:3,targetMargin:20})?.targetPrice,2.29);
});
test('provisional scoring and compliance are independent',()=>{
  const evaluated=score({sales:150,compliance:'Failed'});
  assert.equal(evaluated.value,50);
  assert.equal(evaluated.coverage,25);
  assert.equal(evaluated.blocked,true);
  assert.equal(score({}).value,null);
  assert.equal(score({risk:'Unknown'}).blocked,false);
});
test('advertising metrics handle empty and zero denominators',()=>{
  assert.deepEqual(adMetrics({impressions:1000,clicks:25,conversions:5,spend:20,revenue:100}),
    {CTR:2.5,CPC:0.8,'Conversion rate':20,ROAS:5,CPA:4,ACoS:20});
  assert.equal(adMetrics({clicks:0,spend:0}).ROAS,null);
});
test('inventory ledger rejects overselling and invalid reservation',()=>{
  assert.deepEqual(inventoryBalance([{type:'Stock in',quantity:15},{type:'Reserve',quantity:5},{type:'Dispatch reserved',quantity:2},{type:'Return',quantity:1}]),{available:11,reserved:3});
  assert.equal(inventoryBalance([{type:'Stock out',quantity:1}]),null);
  assert.equal(inventoryBalance([{type:'Stock in',quantity:3},{type:'Reserve',quantity:4}]),null);
});

test('imported fee and acquisition cost overrides avoid double-counting',()=>{
  const result=profit({price:20,cost:8,shipping:2,tax:1,marketRate:10,fixedFee:1,marketplaceAmount:2.5,
    adRate:15,adCost:1,acquisitionCost:4,taxRate:5,investmentBasis:'Landed cost'});
  assert.ok(result);
  assert.equal(result.marketplaceFeePerUnit,2.5);
  assert.equal(result.advertisingPerUnit,4);
  assert.equal(result.landedPerUnit,11);
  assert.equal(result.unit,1.5);
  assert.equal(result.invested,11);
});
