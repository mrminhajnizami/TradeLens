import assert from 'node:assert/strict';
import test from 'node:test';
import { competitorAssessment, productPrefill, qualityLabel, researchAssessment, storeAgeMonths, supplierAssessment } from '../src/app/decision.ts';
import { approvedEvidence } from './reliability-fixtures.ts';
import { profit } from '../src/app/finance.ts';

const costs={price:39.99,cost:12,shipping:3,currency:'USD',marketRate:13.6,fixedFee:0.4,costingReviewed:true};
const evidence={
  ...costs,...approvedEvidence,sales:120,activeListings:40,supplierRating:85,supplierValidated:true,delivery:7,priceStability:85,
  productWeightG:200,productLengthCm:20,productWidthCm:12,productHeightCm:4,fragilityRisk:'Low',
  expectedReturnRate:2,returnLossPerUnit:5,damageAllowance:0,supplierStockStability:'Stable',
  videoAdPotential:'High',productComplexity:'Low',variationCount:2,seasonalDependency:'Low',productComplianceRisk:'Low',
  risk:'Low',compliance:'Passed',source:'https://example.com/observations',date:'2026-06-01',evidenceType:'Verified',confidence:'High',
};

test('high estimated profit alone has a provisional score and no approval recommendation',()=>{
  const result=researchAssessment({price:39.99,cost:12,currency:'USD',soldListings:18});
  assert.equal(result.quality.value,null);
  assert.equal(qualityLabel(result.quality),'Not evaluated');
  assert.equal(result.sales,null);
  assert.equal(result.demandRatio,null);
  assert.equal(result.costingComplete,false);
  assert.equal(result.verdict,'Insufficient research');
});

test('complete evidence, unknown evidence, and observed zero lead to different decisions',()=>{
  const result=researchAssessment(evidence);
  assert.equal(result.complete,true);
  assert.equal(result.completeness,100);
  assert.equal(result.demandRatio,3);
  assert.equal(result.verdict,'Ready for approval');
  assert.equal(researchAssessment({...evidence,sales:0,last30:50}).quality.breakdown[0].points,0);
  assert.equal(researchAssessment({...evidence,sales:0,last30:50}).demandRatio,0);
  assert.equal(researchAssessment({...evidence,sales:0}).verdict,'Insufficient research');
  assert.equal(researchAssessment({...evidence,sales:null,last30:50}).sales,50);
  assert.equal(researchAssessment({...evidence,sales:null,soldListings:50}).quality.breakdown[0].points,null);
  assert.equal(researchAssessment({...evidence,activeListings:0}).demandRatio,null);
  assert.equal(researchAssessment({...evidence,supplierValidated:false}).verdict,'Supplier validation required');
  assert.equal(researchAssessment({...evidence,compliance:'Unknown'}).verdict,'Compliance review required');
  assert.equal(researchAssessment(evidence,{},20,true).verdict,'Compliance or risk review required');
  assert.equal(researchAssessment({...evidence,periodStart:'2026-06-02',periodEnd:'2026-06-01'}).complete,false);
});

test('financial gates distinguish review, small margins, and losses',()=>{
  assert.equal(researchAssessment({...evidence,price:20}).verdict,'Low profitability');
  assert.equal(researchAssessment({...evidence,price:5}).estimate!.unit<0,true);
  assert.equal(researchAssessment({...evidence,price:5,costingReviewed:false}).verdict,'Insufficient research');
  assert.equal(researchAssessment({...evidence,shipping:null}).costingComplete,false);
  assert.equal(researchAssessment({...evidence,shipping:0,marketRate:0}).costingComplete,true);
  assert.equal(profit({price:25,cost:12,marketRate:10,adRate:4})?.minimumProfitPrice,13.96);
  assert.equal(profit({price:12,cost:12})?.minimumProfitPrice,12.01);
  assert.equal(profit({price:12,cost:0,shippingRevenue:1})?.minimumProfitPrice,0);
});

test('stored product reuse protects user values and distinct marketplaces',()=>{
  const product={...evidence,name:'Saved pouch',market:'USA',platform:'eBay',url:'https://example.com/listing'};
  const same={name:null,price:0,market:'USA',platform:'eBay',currency:'USD'};
  assert.deepEqual(productPrefill('research',product,same),{name:'Saved pouch',cost:12,shipping:3,marketRate:13.6,url:product.url});
  assert.deepEqual(productPrefill('research',product,{...same,market:'UK',currency:'GBP'}),{name:'Saved pouch'});
  assert.equal(productPrefill('listings',product,same)['url'],undefined);
});

test('supplier and competitor observations retain zero values and unknown ages',()=>{
  assert.equal(storeAgeMonths('2022-01-20','2024-01-19'),23);
  assert.equal(storeAgeMonths('2022-01-20','2024-01-20'),24);
  assert.equal(storeAgeMonths('2024-02-30','2024-03-08'),null);
  assert.equal(storeAgeMonths('2027-01-01','2026-01-01'),null);
  assert.equal(supplierAssessment({feedback:0,delivery:0}).documented,2);
  assert.equal(supplierAssessment({moq:100,rating:100}).verification,'Not recorded');
  assert.deepEqual(competitorAssessment({price:12,shipping:0,sales:0}),{age:null,delivered:12,sales:0});
  assert.equal(competitorAssessment({price:12}).delivered,null);
});

test('market-first approval caps the listing at the comparable delivered price',()=>{
  const priced={...evidence,price:40,cost:10,shipping:2,shippingRevenue:4,fulfillmentCost:3,courierCost:7,
    marketRate:10,fixedFee:0,competitorDeliveredPrice:36,downsideDeliveredPrice:30,expectedReturnRate:0};
  const result=researchAssessment(priced);
  assert.equal(result.market.baseDelivered,36);
  assert.equal(result.market.base!.unit,17.4);
  assert.equal(result.market.base!.margin,48.333333333333336);
  assert.equal(result.market.downside!.margin,40);
  assert.equal(result.market.base!.maxCost,20.2);
  assert.equal(result.market.base!.landedPerUnit,12);
  assert.equal(result.market.base!.breakEven,12.67);
  assert.equal(result.market.base!.targetPrice,17.43);
  assert.ok(Math.abs(result.market.base!.roi!-116)<0.000001);
  assert.equal(result.canApprove,true);

  const tooExpensive=researchAssessment({...priced,status:'Approved',cost:30});
  assert.equal(tooExpensive.canApprove,false);
  assert.equal(tooExpensive.verdict,'Low profitability');
  assert.match(tooExpensive.reasons.join(' '),/below the target/);
  const notComparable=researchAssessment({...priced,status:'Approved',exactSkuMatch:false});
  assert.equal(notComparable.market.base,null);
  assert.equal(notComparable.canApprove,false);
  assert.ok(notComparable.reasons.includes('Confirmed exact SKU match'));
  assert.equal(researchAssessment({...priced,quotationConfirmed:false}).canApprove,false);
  assert.equal(researchAssessment({...priced,source:null}).canApprove,false);
  assert.equal(researchAssessment({...priced,downsideDeliveredPrice:50}).canApprove,false);
});

test('unknown shipping and fulfillment remain incomplete even when the preliminary estimate is positive',()=>{
  const candidate={...evidence,shipping:0};
  assert.equal(researchAssessment(candidate).canApprove,true);
  for(const field of ['shipping','shippingRevenue','fulfillmentCost','packaging','tax','damageAllowance','adRate','returnLossPerUnit']){
    const result=researchAssessment({...candidate,status:'Approved',[field]:null});
    assert.equal(result.costingComplete,false,field);
    assert.equal(result.canApprove,false,field);
    assert.ok(result.estimate!.unit>0,field);
    assert.equal(result.quality.breakdown.find(factor=>factor.key==='profit')!.points,null,field);
  }
  assert.equal(researchAssessment({...candidate,fulfillmentCost:null,courierCost:0}).canApprove,true);
});
