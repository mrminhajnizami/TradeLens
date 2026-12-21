import type { SheetColumn } from './sheet-config';

export const productCriteria:SheetColumn[]=[
  {key:'productWeightG',label:'Product weight (g)',kind:'number',min:0.01},
  {key:'productLengthCm',label:'Product length (cm)',kind:'number',min:0.01},
  {key:'productWidthCm',label:'Product width (cm)',kind:'number',min:0.01},
  {key:'productHeightCm',label:'Product height (cm)',kind:'number',min:0.01},
  {key:'fragilityRisk',label:'Fragility risk',kind:'dropdown',options:['Low','Medium','High','Unknown']},
  {key:'damageAllowance',label:'Estimated damage allowance per sale',kind:'currency'},
  {key:'productComplexity',label:'Product complexity',kind:'dropdown',options:['Low','Medium','High','Unknown']},
  {key:'variationCount',label:'Number of variations',kind:'number',min:1,integer:true},
  {key:'expectedReturnRate',label:'Expected return rate (%)',kind:'percentage'},
  {key:'supplierStockStability',label:'Supplier stock stability',kind:'dropdown',options:['Stable','Variable','Unstable','Unknown']},
  {key:'seasonalDependency',label:'Seasonal dependency',kind:'dropdown',options:['Low','Medium','High','Unknown']},
  {key:'videoAdPotential',label:'Video advertising potential',kind:'dropdown',options:['Low','Medium','High','Unknown']},
  {key:'productComplianceRisk',label:'Product compliance risk',kind:'dropdown',options:['Low','Medium','High','Critical','Unknown']},
];

export const productCostColumns:SheetColumn[]=[
  {key:'shipping',label:'Supplier shipping',kind:'currency',hidden:true},
  {key:'shippingRevenue',label:'Customer shipping revenue',kind:'currency',hidden:true},
  {key:'fulfillmentCost',label:'Fulfillment cost',kind:'currency',hidden:true},
  {key:'landed',label:'Total landed cost',kind:'output',format:'currency',hidden:true},
  {key:'returnLossPerUnit',label:'Net loss per return',kind:'currency',hidden:true},
  {key:'returns',label:'Manual return allowance per sale',kind:'currency',hidden:true},
  {key:'packaging',label:'Packaging cost per sale',kind:'currency',hidden:true},
  {key:'courierCost',label:'Outbound courier charge per sale',kind:'currency',hidden:true},
  {key:'acquisitionCost',label:'Meta Ads / acquisition cost per sale',kind:'currency',hidden:true},
  {key:'tax',label:'Tax and duties per sale',kind:'currency',hidden:true},
  {key:'taxRate',label:'Tax reserve (%)',kind:'percentage',hidden:true},
  {key:'otherCost',label:'Other cost per sale',kind:'currency',hidden:true},
  {key:'targetMargin',label:'Target profit margin (%)',kind:'percentage',hidden:true},
];


export const marketValidationColumns:SheetColumn[]=[
  {key:'competitorDeliveredPrice',label:'Comparable competitor delivered price',kind:'currency',hidden:true},
  {key:'exactSkuMatch',label:'Exact SKU match confirmed',kind:'checkbox',hidden:true},
  {key:'quotationConfirmed',label:'Supplier quotation confirmed',kind:'checkbox',hidden:true},
  {key:'downsideDeliveredPrice',label:'Downside delivered price',kind:'currency',hidden:true},
  {key:'maxSourceCost',label:'Maximum acceptable source cost',kind:'output',format:'currency',hidden:true},
  {key:'baseProfitMargin',label:'Base profit margin (%)',kind:'output',format:'percent',hidden:true},
  {key:'downsideProfitMargin',label:'Downside profit margin (%)',kind:'output',format:'percent',hidden:true},
  {key:'approvalReasons',label:'Decision reasons',kind:'output',format:'text',hidden:true},
];
