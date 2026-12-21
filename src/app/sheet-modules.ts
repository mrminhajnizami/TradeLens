import { currencies, markets, platforms, statuses } from './model';
import type { Values } from './model';
import type { SheetColumn } from './sheet-config';

export const sheetField=(key:string,label:string,kind:SheetColumn['kind']='text', options?:readonly string[]):SheetColumn=>({key,label,kind,options});
const f=sheetField;
const text=(key:string,label:string)=>f(key,label);
const money=(key:string,label:string)=>f(key,label,'currency');
const count=(key:string,label:string)=>f(key,label,'number');
const date=(key:string,label:string)=>f(key,label,'date');
const url=(key:string,label:string)=>f(key,label,'url');
const out=(key:string,label:string,format:SheetColumn['format']='currency'):SheetColumn=>({...f(key,label,'output'),format});
const choose=(key:string,label:string,options:readonly string[])=>f(key,label,'dropdown',options);
const relation=(key:string,label:string,collection:string):SheetColumn=>({...f(key,label,'relation'),relation:collection});
const name=(label:string):SheetColumn=>({...f('name',label),required:true,pinned:true});
const required=(column:SheetColumn):SheetColumn=>({...column,required:true});
const product=relation('product','Product','products');
const supplier=relation('supplier','Supplier','suppliers');
const client=relation('client','Store','clients');
const item=relation('item','Stock item','inventory');
const order=relation('order','Order','orders');
const currency=choose('currency','Currency',currencies), market=choose('market','Market',markets);
const notes=f('notes','Notes','notes');
const qty=count('quantity','Quantity');
const cost=money('cost','Source price per unit'), price=money('price','Selling price');
const platform=choose('platform','Sales channel',platforms);
const risk=choose('risk','Product risk',['Unknown','Low','Medium','High','Critical']);
const compliance=choose('compliance','Product compliance',['Unknown','Passed','Failed']);
const reviewed=f('costingReviewed','Costs reviewed','checkbox');
const template=(id:string,label:string,collection:string,columns:SheetColumn[],defaults?:Values)=>({id,name:label,collection,columns,defaults});
export const pakistanDefaults:Values={
  currency:'PKR',market:'Pakistan',platform:'Own Website',model:'Owned inventory',marketRate:0,acquisitionCost:300,
  courierCost:250,packaging:35,shipping:50,rtoCost:65,otherCost:25,taxRate:4,targetMargin:20,investmentBasis:'Total cost',
};
const costingInputs=[
  currency,cost,price,count('purchaseQuantity','Order quantity'),money('shipping','Inbound transport per unit'),money('inboundDuty','Customs duty per unit'),
  money('tax','Import tax per unit'),money('inboundClearance','Import clearance per unit'),money('packaging','Packaging per delivered order'),
  money('courierCost','Outbound courier charge'),money('codFee','COD service charge'),money('paymentFixed','Payment gateway fixed fee'),
  f('paymentRate','Payment gateway rate (%)','percentage'),f('marketRate','Marketplace fee (%)','percentage'),
  money('marketplaceAmount','Marketplace total fee override'),money('fixedFee','Marketplace fixed fee'),
  money('acquisitionCost','Meta ad cost per delivered order'),money('rtoCost','Return-to-origin allowance'),
  money('returns','Expected refund allowance'),money('handlingCost','Additional handling expense'),
  f('taxRate','Tax reserve (% of selling revenue)','percentage'),money('otherCost','Other operating expenses'),
  f('targetMargin','Target profit margin (%)','percentage'),reviewed,
];
const importedEstimates=[money('importedProfit','Imported profit'),f('importedRoi','Imported ROI (%)','percentage'),f('importedMargin','Imported margin (%)','percentage')]
  .map(column=>({...column,hidden:true}));
const costingOutputs=[
  out('landed','Landed cost per unit'),out('landedBatch','Total landed cost'),out('totalCost','Total cost per delivered order'),
  out('unit','Estimated profit per unit'),out('margin','Profit margin (%)','percent'),out('roi','ROI (%)','percent'),
  out('breakEven','Break-even selling price'),out('targetPrice','Target-margin selling price'),
  out('maxAcquisition','Maximum affordable acquisition cost'),out('estimatedRoas','Estimated ROAS','number'),
  out('financialStatus','Financial qualification','text'),...importedEstimates,
];
const pakistanColumns=[
  name('Product name'),out('recordId','TradeLens record ID','text'),text('category','Category'),url('image','Product image'),f('description','Product description','notes'),
  url('supplierUrl','Source link'),url('competitorUrl','Competitor listing link'),url('url','Own website product link'),supplier,text('supplierName','Supplier name'),
  text('supplierLocation','Supplier location'),count('supplierRating','Supplier rating (0–100)'),f('supplierValidated','Supplier evidence validated','checkbox'),
  count('moq','Minimum order quantity'),...costingInputs,money('competitorPrice','Competitor price'),count('sales','Monthly sales'),
  count('activeListings','Active competing listings'),url('source','Demand evidence'),choose('trend','Demand trend',['Rising','Stable','Declining','Seasonal']),
  choose('saturation','Competition level',['Low','Medium','High']),count('priceStability','Price stability (0–100)'),count('delivery','Supplier delivery days'),
  url('trendsUrl','Google Trends link'),url('metaLibraryUrl','Meta Ads Library link'),date('date','Research date'),
  choose('evidenceType','Evidence type',['Verified','Estimated','Mixed']),platform,market,client,...costingOutputs,out('inventoryCapital','Capital required for inventory'),
  risk,compliance,out('completeness','Evidence completeness','percent'),choose('status','Research status',[...statuses,'Priority validation','Conditional research','Hold / rework']),out('verdict','Recommendation','text'),notes,

  count('researchRank','Research rank'),text('workbookProductId','Product ID'),text('listedMoq','MOQ (as listed)'),
  money('importedTotalCost','Estimated total cost'),money('importedMinimumPrice','Min sale price for 20% margin'),
  money('importedMaxAd','Max ad cost for 20% margin'),text('importedFinancialStatus','Financial status'),
  f('observedDemand','Demand evidence (listing sold count, period unknown)','notes'),f('competitionNotes','Competition / risk notes','notes'),
  text('sourceLinkType','Source link type'),f('supplierQuoteStatus','Supplier quote / exact variant status','notes'),
];
const pakistanLayout=[
  ['name','Product name'],['supplierUrl','Source link'],['url','Listing link'],['cost','Source price'],['price','Sale price'],
  ['currency','Currency'],['researchRank','Research rank'],['workbookProductId','Product ID'],['market','Market'],['category','Category'],
  ['supplierName','Supplier name'],['listedMoq','MOQ (as listed)'],['shipping','Inbound transport'],['packaging','Packaging cost'],
  ['courierCost','Courier charge'],['acquisitionCost','Ad cost per delivered order'],['rtoCost','RTO allowance'],['otherCost','Other overhead'],
  ['handlingCost','Extra handling cost'],['taxRate','Tax reserve (%)'],['marketRate','Marketplace fee (%)'],
  ['importedTotalCost','Estimated total cost'],['importedProfit','Estimated profit'],['importedMargin','Profit margin (%)'],
  ['importedRoi','ROI (%)'],['importedMinimumPrice','Min sale price for 20% margin'],['importedMaxAd','Max ad cost for 20% margin'],
  ['importedFinancialStatus','Financial status'],['status','Research status'],['observedDemand','Demand evidence (listing sold count, period unknown)'],
  ['source','Demand evidence link'],['sales','Monthly sales'],['activeListings','Active listings'],['competitionNotes','Competition / risk notes'],
  ['date','Research date'],['sourceLinkType','Source link type'],['supplierQuoteStatus','Supplier quote / exact variant status'],
];
const pakistanLiveResults:Record<string,string>={totalCost:'TradeLens total cost',unit:'TradeLens estimated profit',
  margin:'TradeLens margin (%)',roi:'TradeLens ROI (%)',targetPrice:'TradeLens target price',maxAcquisition:'TradeLens ad budget ceiling'};
export const pakistanTemplate=template('pakistan','Own Website — Pakistan','products',[
  ...pakistanLayout.map(([key,label])=>({...pakistanColumns.find(column=>column.key===key)!,label,hidden:false})),
  ...pakistanColumns.filter(column=>!pakistanLayout.some(([key])=>key===column.key)).map(column=>({
    ...column,label:pakistanLiveResults[column.key]??column.label,hidden:!Object.hasOwn(pakistanLiveResults,column.key)&&
      !['targetMargin','verdict','financialStatus','completeness','breakEven','estimatedRoas','inventoryCapital'].includes(column.key),
  })),
],pakistanDefaults);
const suppliers=[
  name('Supplier name'),out('recordId','Supplier ID','text'),product,url('url','Supplier website'),text('contact','Contact person'),text('phone','Phone'),text('email','Email'),
  text('country','Country'),text('city','City'),currency,money('cost','Wholesale price per unit'),count('moq','Minimum order quantity'),notes,
  f('discounts','Bulk pricing','notes'),text('stock','Stock availability'),count('delivery','Delivery days'),money('shipping','Transport per unit'),
  text('sample','Sample availability'),date('opened','Store opening date'),out('age','Supplier age (months)','number'),count('rating','Reliability rating (0–100)'),
  f('feedback','Positive feedback (%)','percentage'),text('productRating','Product rating'),text('invoice','Invoice availability'),
  text('agreement','Agreement status'),text('returnPolicy','Return policy'),text('payment','Payment terms'),date('quoteDate','Quotation date'),text('verification','Verification status'),
];
const competitors=[
  name('Competitor name'),product,url('sellerUrl','Competitor website'),url('url','Competitor product link'),market,currency,price,money('shipping','Delivery charges'),
  out('deliveredPrice','Price with shipping'),text('productRating','Product rating'),count('reviews','Reviews'),count('sales','Observed sold count'),
  count('salesPeriod','Sales observation period (days)'),count('estimatedDemand','Estimated demand (units)'),url('adEvidence','Advertising evidence'),count('activeAds','Active ad count'),
  f('strengths','Product strengths','notes'),f('weaknesses','Product weaknesses','notes'),text('usp','Unique selling point'),f('opportunities','Opportunities','notes'),notes,
];
const costing=[name('Costing scenario'),product,supplier,...costingInputs,...costingOutputs,notes];
const approved=[
  name('Product name'),relation('originProduct','Research product','products'),supplier,date('approvedOn','Approval date'),currency,money('cost','Finalized source cost'),
  price,out('targetPrice','Target selling price'),out('unit','Expected profit'),f('targetMargin','Target margin (%)','percentage'),
  count('purchaseQuantity','Purchasing quantity'),out('inventoryCapital','Investment required'),text('sample','Sample test status'),
  date('launch','Launch date'),text('launchReadiness','Launch readiness'),notes,
];
const rejected=[
  name('Product name'),relation('originProduct','Research product','products'),date('rejectedOn','Rejection date'),f('decision','Rejection reason','notes'),
  out('margin','Calculated margin (%)','percent'),text('demandConcern','Demand concerns'),text('competitionConcern','Competition concerns'),
  text('complianceConcern','Compliance concerns'),text('supplierConcern','Supplier problems'),date('retest','Retest date'),notes,
];
const stock=[
  name('Stock item name'),product,text('sku','SKU'),supplier,currency,date('date','Purchase date'),
  money('cost','Unit landed cost'),out('openingStock','Opening stock','number'),out('receivedStock','Stock received','number'),
  out('reservedStock','Reserved stock','number'),out('dispatchedStock','Dispatched stock','number'),out('returnedStock','Returned stock','number'),
  out('damagedStock','Damaged stock','number'),out('availableStock','Available stock','number'),count('reorder','Reorder level'),
  out('stockValue','Inventory value'),text('location','Storage location'),notes,
];
const movements=[
  name('Stock movement reference'),required(item),required(choose('type','Movement type',['Stock in','Stock out','Reserve','Release','Dispatch reserved','Return','Adjustment in','Adjustment out'])),
  required(qty),date('date','Movement date'),choose('reason','Movement reason',['Opening stock','Purchase','Damage','Correction']),money('cost','Unit landed cost'),currency,notes,
];
const ads=[
  name('Campaign'),out('recordId','Observation ID','text'),product,text('campaignCode','Campaign ID'),text('adSet','Ad set'),text('adName','Ad name'),
  url('creativeUrl','Creative link'),date('date','Test date'),currency,money('budget','Budget'),money('spend','Actual spend'),
  count('impressions','Impressions'),count('reach','Reach'),count('clicks','Clicks'),count('visits','Landing page visits'),count('carts','Add-to-carts'),
  count('placed','Placed orders'),count('confirmed','Confirmed orders'),count('deliveredOrders','Delivered orders'),money('revenue','Attributed revenue'),
  money('deliveredRevenue','Delivered-order revenue'),out('ctr','CTR (%)','percent'),out('cpc','CPC'),out('cpm','CPM'),
  out('conversionRate','Placed-order conversion rate (%)','percent'),out('placedCac','Placed-order CAC'),out('deliveredCac','Delivered-order CAC'),
  out('roas','ROAS','number'),out('deliveredRoas','Delivered-order ROAS','number'),
  choose('testDecision','Test decision',['Continue Testing','Pause','Improve Creative','Scale']),client,notes,
];
export const orderStates=['Pending','Confirmed','Packed','Dispatched','Delivered','Cancelled','Returned to Origin','Refunded'] as const;
const orders=[
  name('Order reference'),out('recordId','Order ID','text'),product,item,text('sku','SKU'),client,market,date('date','Order date'),qty,currency,
  text('customerName','Customer name'),text('customerContact','Customer contact'),f('customerAddress','Customer address','notes'),
  money('orderAmount','Order amount'),money('price','Unit selling price'),money('cost','Unit landed cost'),choose('paymentMethod','Payment method',['COD','Prepaid']),
  choose('status','Order status',orderStates),text('courier','Courier company'),text('tracking','Tracking number'),date('dispatch','Dispatch date'),
  date('delivered','Delivery date'),money('courierFee','Courier fee'),money('codFee','COD service fee'),money('packagingTotal','Packaging expense'),
  money('paymentTotal','Payment gateway fee'),money('collected','Amount collected'),date('paidOn','Prepaid receipt date'),date('settlementDue','Expected settlement date'),
  money('settled','Settled amount'),date('settlementDate','Settlement date'),text('settlementReference','Settlement reference'),
  out('outstanding','Outstanding COD'),out('settlementIdentity','Settlement ID','text'),notes,
];
const returns=[
  name('Return reference'),out('recordId','Return ID','text'),required(order),product,required(date('date','Return date')),currency,
  required(choose('returnKind','Return type',['Return to Origin','Delivered-order return','Refund only'])),text('reason','Return reason'),money('courierFee','Courier charges'),
  money('returnShipping','Return shipping cost'),money('refund','Refund amount'),text('stockCondition','Stock condition'),
  count('recovered','Recovered stock quantity'),count('damaged','Damaged quantity'),required(choose('resolution','Resolution status',['Pending','Resolved'])),notes,
];
const pnl=[
  name('Reporting period'),date('start','Period start'),date('date','Period end'),currency,product,client,market,
  out('salesRevenue','Sales revenue'),out('refunds','Refunds'),out('netRevenue','Net revenue'),out('cogs','Cost of goods sold'),out('grossProfit','Gross profit'),
  out('actualAds','Actual advertising expenses'),out('courierExpenses','Courier expenses'),out('packagingExpenses','Packaging expenses'),
  out('paymentFees','Payment fees'),out('returnLosses','Return losses'),out('hostingCosts','Hosting costs'),out('employeeExpenses','Employee expenses'),
  out('otherExpenses','Other operating expenses'),out('netProfit','Net profit'),out('marginActual','Net margin (%)','percent'),out('roiActual','Operational ROI (%)','percent'),
  out('codDue','Outstanding COD'),out('cashIn','Cash received'),out('cashOut','Recorded cash outflows'),out('cashFlow','Recorded cash flow'),notes,
];

const accountType=choose('accountType','Account type',['Retail','Corporate']);
const courierIdentity=[
  text('courierCode','Courier ID'),text('courierName','Courier name'),accountType,text('originCity','Origin city'),
  text('destinationCity','Destination city'),currency,
];
const courierRates=[
  name('Quotation name'),...courierIdentity,text('deliveryZone','Delivery zone'),money('rate250','250g rate'),money('rate500','500g rate'),
  money('rate1000','1kg rate'),money('additionalWeightFee','Additional weight charge per increment'),count('weightStep','Weight increment (g)'),
  count('actualWeight','Actual weight (g)'),count('volumetricWeight','Quoted volumetric weight (g)'),count('length','Parcel length (cm)'),
  count('width','Parcel width (cm)'),count('height','Parcel height (cm)'),count('volumeDivisor','Volume divisor (cm³ per gram)'),
  choose('codChargeType','COD fee type',['Fixed','Percentage']),money('codAmount','COD amount'),money('codFixed','COD fixed charge'),
  f('codRate','COD percentage charge (%)','percentage'),money('minimumCodFee','Minimum COD fee'),
  money('rtoFee','Return-to-origin fee'),money('reverseFee','Reverse logistics fee'),
  choose('fuelType','Fuel surcharge type',['Fixed','Percentage']),count('fuelCharge','Fuel surcharge amount or rate'),
  choose('gstType','GST type',['Fixed','Percentage']),count('gstCharge','GST amount or rate'),
  money('withholding','Applicable withholding deductions'),money('pickupFee','Pickup charges'),money('insuranceFee','Insurance charges'),
  count('minimumMonthly','Minimum monthly shipments'),count('quotedDelivery','Delivery duration (days)'),count('quotedSettlement','Settlement duration (days)'),
  date('date','Quotation date'),date('expiry','Quotation expiry date'),url('url','Official source link'),out('attachment','Agreement attachment','text'),
  out('chargeableWeight','Chargeable weight (g)','number'),out('calculatedCodFee','Calculated COD fee'),out('quotedTotal','Estimated outbound quote'),notes,
];
const courierPerformance=[
  name('Observation name'),...courierIdentity,product,client,date('start','Period start'),date('date','Period end'),
  count('dispatched','Total dispatched orders'),count('deliveredOrders','Delivered orders'),count('pendingParcels','Pending orders'),
  count('rtoOrders','Returned orders'),count('lost','Lost parcels'),count('damagedParcels','Damaged parcels'),
  count('onTime','On-time deliveries'),count('late','Late deliveries'),count('averageDelivery','Average delivery days'),
  money('outboundExpense','Outbound shipping expenditure'),money('courierCodExpense','COD collection fees'),
  money('returnExpense','Return shipping expenditure'),money('serviceSurcharges','Service surcharges'),money('additionalCourierExpense','Additional courier expenses'),
  out('courierExpense','Total courier expenditure'),out('deliverySuccess','Delivery success rate (%)','percent'),out('rtoRate','RTO rate (%)','percent'),
  out('finalizedSuccess','Finalized delivery success rate (%)','percent'),out('onTimeRate','On-time delivery rate (%)','percent'),
  out('perDispatch','Average cost per dispatched order'),out('perDelivery','Effective cost per delivered order'),
  count('averageSettlement','Average settlement time (days)'),money('observedCodOutstanding','Outstanding COD per statement'),
  count('complaints','Complaint count'),count('resolvedComplaints','Resolved complaints'),out('courierRecommendation','Courier performance recommendation','text'),notes,
];
const remittances=[
  name('Statement line reference'),required(order),out('linkedTracking','Tracking number','text'),out('linkedProduct','Product ID','text'),
  text('courierName','Courier company'),currency,out('linkedDispatch','Dispatch date','text'),out('linkedDelivery','Delivery date','text'),
  money('codAmount','COD amount'),money('bookingCharge','Courier charges'),money('codServiceCharge','COD service fee'),
  money('withholding','Applicable tax deductions'),money('otherDeductions','Other deductions'),money('paidSeparately','Charges paid separately'),
  out('expectedRemittance','Expected settlement amount'),date('expectedSettlement','Expected settlement date'),money('receivedAmount','Actual received amount'),
  date('receivedOn','Actual settlement date'),text('batch','Settlement batch ID'),text('bankRef','Bank transaction reference'),money('bankAmount','Bank transfer total (optional)'),
  out('orderReceived','Total received for order'),out('remittanceOutstanding','Outstanding amount'),out('paymentDiscrepancy','Payment discrepancy'),
  out('settlementDelay','Settlement delay (days)','number'),out('remittanceStatus','Payment status','text'),notes,
];
const courierReturns=[
  name('Courier return reference'),...courierIdentity,order,relation('linkedReturn','Confirmed return','returns'),product,client,date('date','Observation date'),
  choose('returnOutcome','Courier outcome',['Returned to Origin','Delivered-order return','Lost','Damaged']),text('tracking','Tracking number'),
  text('returnReason','Reason'),money('courierReturnCharge','Courier return charge'),money('claim','Claim recovered'),notes,
];
const courierPickup=[
  name('Pickup request'),out('recordId','Pickup request ID','text'),text('courierName','Courier company'),currency,
  f('pickupAddress','Pickup address','notes'),date('date','Pickup date'),text('scheduledTime','Scheduled time'),
  count('parcelCount','Number of parcels'),count('actualWeight','Total parcel weight (g)'),f('associatedOrders','Associated order IDs','notes'),
  f('trackingNumbers','Tracking numbers','notes'),money('codAmount','Total COD amount'),
  choose('pickupStatus','Pickup status',['Requested','Scheduled','Collected','Cancelled','Failed Pickup']),
  text('actualTime','Actual pickup time'),f('handover','Handover confirmed','checkbox'),out('attachment','Booking receipt attachment','text'),notes,
];
const courierTemplate=(id:string,label:string,columns:SheetColumn[],kind:string)=>template(id,label,'courier-records',columns,{courierKind:kind,currency:'PKR'});

export const sheetModules=[
  {id:'supplier-research',title:'Supplier Research',templates:[
    template('pk-wholesale','Pakistani wholesalers','suppliers',suppliers,{country:'Pakistan',currency:'PKR'}),
    template('world-suppliers','International suppliers','suppliers',suppliers),
    template('manufacturers','Manufacturers','suppliers',[...suppliers,text('type','Supplier type')],{type:'Manufacturer'}),
  ]},
  {id:'competitor-research',title:'Competitor Research',templates:[
    template('marketplace-competitors','Marketplace competitors','competitors',competitors),
    template('web-competitors','Independent web stores','competitors',competitors),
    template('meta-competitors','Meta Ads competitors','competitors',competitors),
  ]},
  {id:'product-costing',title:'Product Costing',templates:[
    template('domestic-costing','Domestic sourcing','quotes',costing,{...pakistanDefaults,model:'Owned inventory'}),
    template('international-costing','International import','quotes',costing,{investmentBasis:'Total cost'}),
    template('dropship-costing','Dropshipping','quotes',costing,{investmentBasis:'Total cost',model:'Dropshipping'}),
  ]},
  {id:'approved-products',title:'Approved Products',templates:[template('approval-board','Approved products','products',approved)]},
  {id:'rejected-products',title:'Rejected Products',templates:[template('rejection-board','Rejected products','products',rejected)]},
  {id:'inventory-sheets',title:'Inventory Management',templates:[
    template('stock-register','Stock register','inventory',stock),
    template('stock-purchases','Inventory purchases','movements',movements,{type:'Stock in',reason:'Purchase'}),
    template('stock-movements','Stock movements','movements',movements),
  ]},
  {id:'meta-ads-testing',title:'Meta Ads Testing',templates:[
    template('meta-product','Product testing','advertising',ads,{platform:'Meta'}),
    template('meta-creative','Creative testing','advertising',ads,{platform:'Meta'}),
    template('meta-campaign','Campaign performance','advertising',ads,{platform:'Meta'}),
  ]},
  {id:'orders-cod',title:'Orders and COD Tracking',templates:[
    template('cod-orders','COD orders','orders',orders,{paymentMethod:'COD',status:'Pending'}),
    template('prepaid-orders','Prepaid orders','orders',orders,{paymentMethod:'Prepaid',status:'Pending'}),
    template('courier-settlements','Courier settlements','orders',orders,{paymentMethod:'COD'}),
  ]},
  {id:'returns-refunds',title:'Returns and Refunds',templates:[
    template('rto-returns','Return to Origin','returns',returns,{returnKind:'Return to Origin',resolution:'Pending'}),
    template('delivered-returns','Delivered-order returns','returns',returns,{returnKind:'Delivered-order return',resolution:'Pending'}),
    template('refund-register','Refund register','returns',returns,{returnKind:'Refund only',resolution:'Pending'}),
  ]},
  {id:'courier-management',title:'Courier Management & Performance',templates:[
    courierTemplate('courier-rate','Courier Rate Comparison',courierRates,'quote'),
    courierTemplate('courier-agreement','Courier Company Agreements',courierRates,'agreement'),
    courierTemplate('courier-performance','Courier Performance Tracking',courierPerformance,'performance'),
    courierTemplate('courier-remittance','COD Remittance Reconciliation',remittances,'remittance'),
    courierTemplate('courier-return','Courier Return Analysis',courierReturns,'return'),
    courierTemplate('courier-pickup','Pickup Management',courierPickup,'pickup'),
  ]},
  {id:'profit-loss',title:'Profit and Loss',templates:[
    template('daily-pnl','Daily P&L','financial-periods',pnl),template('weekly-pnl','Weekly P&L','financial-periods',pnl),
    template('monthly-pnl','Monthly P&L','financial-periods',pnl),template('product-pnl','Product-wise P&L','financial-periods',pnl),
  ]},
];

export function moduleTemplates(moduleId:string){
  const templates=sheetModules.find(module=>module.id===moduleId)?.templates??[];
  const first=templates[0];
  return first?[...templates,template(moduleId+'-blank','Blank custom sheet',first.collection,first.columns.slice(0,1))]:[];
}
