export const approvedEvidence={
  shippingRevenue:0,fulfillmentCost:0,packaging:0,tax:0,adRate:0,quotationConfirmed:true,exactSkuMatch:true,
  competitorDeliveredPrice:40,downsideDeliveredPrice:18,
};

export const validatedProduct={
  ...approvedEvidence,price:40,cost:10,shipping:0,currency:'USD',marketRate:10,costingReviewed:true,targetMargin:20,
  sales:120,activeListings:40,supplierRating:85,supplierValidated:true,
  productWeightG:200,productLengthCm:20,productWidthCm:12,productHeightCm:4,fragilityRisk:'Low',
  expectedReturnRate:0,damageAllowance:0,supplierStockStability:'Stable',videoAdPotential:'High',
  productComplexity:'Low',variationCount:2,seasonalDependency:'Low',productComplianceRisk:'Low',
  risk:'Low',compliance:'Passed',source:'https://example.com/observations',date:'2026-01-01',evidenceType:'Verified',
};
