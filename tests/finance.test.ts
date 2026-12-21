import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adMetrics, currentScoreConfig, factors, inventoryBalance, profit, score } from '../src/app/finance.ts';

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
  assert.equal(evaluated.value,13);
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

test('profit includes risk allowances and respects explicit return and ad cost overrides',()=>{
  const values={price:100,cost:30,shipping:4,packaging:2,damageAllowance:1.5,
    expectedReturnRate:10,returnLossPerUnit:20,courierCost:5,acquisitionCost:8,adRate:20,adCost:1,
    tax:2,taxRate:5,marketRate:10,rtoCost:1,otherCost:3};
  const estimate=profit(values)!;
  assert.equal(estimate.returnAllowance,2);
  assert.equal(estimate.damageAllowance,1.5);
  assert.equal(estimate.advertisingPerUnit,8);
  assert.equal(estimate.margin,26.5);
  assert.equal(profit({...values,returns:0})?.margin,28.5);
  assert.equal(profit({...values,returns:3})?.margin,25.5);
  assert.equal(profit({...values,returnLossPerUnit:null})?.returnAllowance,null);
  assert.equal(profit({...values,expectedReturnRate:101}),null);
  assert.equal(profit({price:100,cost:40})?.targetPrice,50);
});

test('selection criteria use weighted evidence without rewarding omissions or downgrading a compliance blocker',()=>{
  assert.deepEqual(factors.map(factor=>factor.weight),[25,25,15,10,8,7,5,5]);
  const base={sales:300,price:100,cost:40,activeListings:0,supplierRating:100,supplierStockStability:'Stable',
    productWeightG:400,productLengthCm:15,productWidthCm:10,productHeightCm:10,
    fragilityRisk:'Low',expectedReturnRate:0,videoAdPotential:'High',productComplexity:'Low',variationCount:1,seasonalDependency:'Low'};
  assert.equal(score(base).value,100);
  const partial=score({...base,productHeightCm:null,fragilityRisk:null,variationCount:null,supplierStockStability:null});
  assert.equal(partial.coverage,70);
  assert.equal(partial.value,70);
  for(const key of ['shipping','fragility','complexity','supplier'])assert.equal(partial.breakdown.find(factor=>factor.key===key)?.points,null);
  const bulky=score({...base,productWidthCm:50,productLengthCm:50,productHeightCm:50});
  assert.equal(bulky.breakdown.find(factor=>factor.key==='shipping')?.points,0.16);
  const blocked=score({...base,productComplianceRisk:'High'});
  assert.equal(blocked.value,100);
  assert.equal(blocked.blocked,true);
  assert.equal(score({...base,sales:0},{demand:30,profit:20}).value,70);
  const legacy=currentScoreConfig({demand:25,profit:25,competition:20,supplier:15,delivery:10,stability:5,demandTarget:400});
  assert.deepEqual([legacy.demand,legacy.profit,legacy.competition,legacy.supplier,legacy.demandTarget],[25,25,15,10,400]);
});
