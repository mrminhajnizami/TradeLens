import { orderStates, pakistanTemplate, sheetModules } from './sheet-modules';
import type { SheetColumn } from './sheet-config';
import { currencies, markets, platforms, statuses } from './model';
import { productCriteria, marketValidationColumns } from './product-selection';
export interface Field {key:string; label:string; kind?:'number'|'integer'|'date'|'url'|'text'|'long'|'check'; options?:readonly string[]; relation?:string; max?:number; min?:number;}
export interface Section {title:string; fields:Field[];}
export interface Schema {title:string; singular:string; description:string; columns:string[]; sections:Section[];}
const f = (key:string,label:string,kind:Field['kind']='text',max?:number):Field => ({key,label,kind,max});
const n = (key:string,label:string) => f(key,label,'number');
const p = (key:string,label:string) => f(key,label,'number',100);
const i = (key:string,label:string) => f(key,label,'integer');
const date = (key:string,label:string) => f(key,label,'date');
const url = (key:string,label:string) => f(key,label,'url');
const long = (key:string,label:string) => f(key,label,'long');
const select = (key:string,label:string, options:readonly string[]):Field => ({key,label,options});
const link = (key:string,label:string,relation:string):Field => ({key,label,relation});
const section = (title:string,...fields:Field[]):Section => ({title,fields});
const schema = (title:string,singular:string,description:string,columns:string[],...sections:Section[]):Schema => ({
  title,singular,description,columns,sections,
});
const name = f('name','Name'), notes = long('notes','Notes'), currency = select('currency','Currency',currencies);
const market = select('market','Target market',markets), platform = select('platform','Marketplace',platforms);
const product = link('product','Product','products'), supplier = link('supplier','Supplier','suppliers'), client = link('client','Client or store','clients');
const status = select('status','Research status',statuses);
const risk = select('risk','Risk level',['Unknown','Low','Medium','High','Critical']);
const cost = n('cost','Supplier cost'), price = n('price','Selling price'), shipping = n('shipping','Supplier shipping');
const sales = i('sales','Monthly sales');
const compliance = select('compliance','Compliance',['Unknown','Passed','Failed']);
export const financialFields = [
  price, cost, i('quantity','Quantity'), shipping, n('shippingRevenue','Customer shipping revenue'), p('marketRate','Marketplace fee (%)'),
  n('fixedFee','Marketplace fixed fee'), p('paymentRate','Payment fee (%)'), n('paymentFixed','Payment fixed fee'),
  p('adRate','Advertising (%)'), n('adCost','Fixed advertising'), n('packaging','Packaging'), n('tax','Taxes and duties'),
  n('conversion','Currency conversion costs'), n('returns','Return allowance'), n('otherCost','Other cost'),
  n('damageAllowance','Estimated damage allowance per sale'),p('expectedReturnRate','Expected return rate (%)'),
  n('returnLossPerUnit','Net loss per return'),
  select('feeBase','Percentage fee base',['Total revenue','Item price']), p('targetMargin','Target margin (%)'),
  n('marketplaceAmount','Marketplace total fee override per unit'),p('internationalRate','International fee (%)'),p('taxRate','Tax rate (%)'),
  n('platformCost','Platform-related costs per unit'),n('acquisitionCost','Meta Ads / acquisition cost override per unit'),
  n('codFee','Cash on delivery charge'),n('rtoCost','Return-to-origin allowance'),
  n('inboundDuty','Customs duty per unit'),n('inboundClearance','Clearance cost per unit'),n('courierCost','Outbound courier charge'),n('fulfillmentCost','Fulfillment cost'),
  n('handlingCost','Handling cost per unit'),i('purchaseQuantity','Purchasing quantity'),
  select('investmentBasis','ROI investment basis',['All fixed costs','Landed cost','Total cost']),
];
export const riskCategories = ['Demand','Competition','Supplier','Delivery','Price volatility','Inventory','Product quality','Intellectual property','Counterfeit','Marketplace policy','Regulatory','Financial','Return','Currency'];
export const researchSections = [
  section('Demand research', i('lifetime','Lifetime sold'), ...[7,15,30,60,90].map(days => i('last'+days,'Sales in last '+days+' days')),
    long('monthlyHistory','Monthly sales history'), i('watchers','Watchers'), select('trend','Demand trend',['Rising','Stable','Declining','Seasonal']),
    f('seasonality','Seasonality'), p('demandScore','External demand score'), url('source','Research source'),date('date','Research date'),
    select('confidence','Research confidence',['Low','Medium','High']),
    date('periodStart','Observation period start'),date('periodEnd','Observation period end'),select('evidenceType','Evidence type',['Verified','Estimated','Mixed'])),
  section('Competition research', i('activeListings','Active listings'), i('sellers','Unique sellers'), i('soldListings','Sold listings'),
    n('competitorPrice','Typical competitor price'), i('competitorSales','Competitor recent sales'), i('feedbackCount','Seller feedback count'),
    p('feedback','Positive feedback (%)'), i('age','Seller account age (months)'), long('smallSeller','Small seller performance'),
    p('concentration','Sample concentration (%)'),select('saturation','Market saturation',['Low','Medium','High'])),
  section('Supplier research',supplier,f('supplierPlatform','Supplier platform'),i('moq','MOQ'),long('discounts','Bulk discounts'),
    p('supplierRating','Supplier reliability (0–100)'),p('supplierFeedback','Supplier feedback (%)'),i('supplierSales','Supplier sales'),
    i('handling','Handling days'),f('availability','Stock availability'),p('priceStability','Price stability (0–100)'),
    f('agreement','Agreement status'),long('returnPolicy','Return policy'),f('sample','Sample verification'),f('quality','Product quality')),
  section('Market validation',...marketValidationColumns.filter(column=>column.kind!=='output').map(fieldFromColumn)),
  section('Product selection criteria',...productCriteria.map(fieldFromColumn)),
  section('Financial research', ...financialFields.filter(field => !['price','cost','shipping','marketRate','quantity','damageAllowance','expectedReturnRate'].includes(field.key)),
    f('costingReviewed','I reviewed all applicable costs','check')),
  section('Risk and decision',status,risk,compliance,f('supplierValidated','Supplier evidence validated','check'),f('authorization','Supplier authorization'),f('ownership','Inventory ownership'),
    f('authenticity','Product authenticity'),f('ip','Intellectual property risk'),f('restricted','Restricted category risk'),
    f('dependency','Supplier dependency'),f('regulation','Regulatory requirements'),f('ethical','Ethical sourcing assessment'),
    long('decision','Decision rationale'),url('evidence','Evidence link'),date('verified','Verification date')),
];
export const schemas: Record<string,Schema> = {
  products:schema('Product Database','product','Manage your product catalog and research records.',['name','market','price','cost','sales','status'],
    section('Quick Entry',name,market,price,cost,sales,url('url','Product link'),url('supplierUrl','Supplier link'),shipping,p('marketRate','Marketplace fee (%)'),
      i('delivery','Delivery days'),url('image','Product image URL'),notes,f('category','Category'),currency),
    section('Product information',f('sku','SKU'),f('subcategory','Subcategory'),f('brand','Brand'),f('condition','Condition'),url('competitorUrl','Competitor store link'),f('supplierPlatform','Supplier platform'),long('description','Description'),
      long('specifications','Specifications'),platform,f('model','Business model'),f('tags','Tags'),client,f('favorite','Favorite','check'),f('shortlist','Shortlisted','check')),
    ...researchSections),
  research:schema('Product Research','research record','Research the same product across different marketplaces.',['name','product','platform','market','sales','status'],
    section('Basic information',name,product,platform,market,currency,price,cost,shipping,p('marketRate','Marketplace fee (%)'),sales,i('delivery','Delivery days'),
      f('model','Business model'),url('url','Listing URL'),client,notes),...researchSections),
  suppliers:schema('Suppliers','supplier','Manage sourcing partners, quotations, and follow-ups.',['name','type','country','rating','delivery','verification'],
    section('Supplier details',name,f('company','Company'),select('type','Supplier type',['Manufacturer','Wholesaler','Distributor','Retail supplier','Authorized dropshipping supplier','Local supplier','Unknown/unverified']),
      url('url','Website or store link'),url('productUrl','Supplier product link'),date('opened','Store opening date'),f('platform','Platform'),f('country','Country'),f('city','City'),f('contact','Contact person'),f('email','Email'),f('phone','Phone'),f('category','Categories'),client),
    section('Sourcing terms',p('rating','Reliability rating (0–100)'),p('feedback','Positive feedback (%)'),f('productRating','Product rating and scale'),
      i('reviews','Review count'),i('orders','Order count'),i('moq','MOQ'),n('cost','Quoted unit cost'),currency,
      n('shipping','Shipping per unit'),i('handling','Handling days'),i('delivery','Delivery days'),long('discounts','Bulk pricing'),f('shippingOptions','Shipping options'),
      f('payment','Payment terms'),long('returnPolicy','Return policy'),f('stock','Stock availability'),f('agreement','Agreement status'),
      f('verification','Verification status'),f('sample','Sample order status'),
      select('tracking','Tracking available',['Yes','No','Unknown']),select('dropshipping','Dropshipping support',['Yes','No','Unknown']),
      select('invoice','Commercial invoice available',['Yes','No','Unknown']),f('response','Response status'),f('quality','Quality assessment'),p('stability','Price stability (0–100)'),
      date('contacted','Last contacted'),date('followup','Follow-up date'),f('favorite','Favorite','check'),notes)),
  quotes:schema('Supplier Quotations','quotation','Record supplier offers and link multiple suppliers to a product.',['name','product','supplier','cost','moq','date'],
    section('Quotation',name,product,supplier,cost,shipping,currency,i('moq','MOQ'),long('discounts','Bulk tiers'),date('date','Quotation date'),date('expiry','Valid until'),f('preferred','Preferred','check'),notes)),
  competitors:schema('Competitor Analysis','competitor','Track manually observed listings and compare sampled sellers.',['name','product','market','price','sales','feedback'],
    section('Listing observation',name,product,market,platform,url('sellerUrl','Seller store URL'),url('url','Competitor listing URL'),price,n('shipping','Customer shipping cost'),currency,i('feedbackCount','Feedback count'),
      p('feedback','Positive feedback (%)'),i('sales','Recent sales'),i('lifetime','Lifetime sold'),i('watchers','Watchers'),date('listed','Listing date'),date('opened','Seller account registration date'),i('activeListings','Active listings'),i('delivery','Delivery days'),
      f('returnPolicy','Return policy'),long('specifications','Product specifications'),f('quality','Listing quality'),i('images','Number of images'),date('date','Research date'),url('source','Source'),notes)),
  'price-history':schema('Price History','price observation','Record and compare manual price observations.',['name','product','supplier','price','cost','date'],
    section('Price observation',name,product,supplier,market,price,cost,shipping,currency,date('date','Observation date'),url('source','Source'),notes)),
  'business-models':schema('Business Models','business model','Compare operational and financial trade-offs.',['name','product','investment','inventory','margin','risk'],
    section('Business model',name,product,select('model','Model',['Wholesale dropshipping','Owned inventory with outsourced fulfillment','Traditional inventory','Retail arbitrage',
      'Online arbitrage','Direct manufacturer sourcing','Private label','Local sourcing and international selling']),n('investment','Initial investment'),currency,
      f('inventory','Inventory ownership'),f('fulfillment','Fulfillment responsibility'),f('agreement','Supplier agreement'),i('moq','MOQ'),n('storage','Storage cost'),
      shipping,p('margin','Expected margin (%)'),f('complexity','Operational complexity'),risk,compliance,long('requirements','Compliance requirements'),notes)),
  risks:schema('Risk Assessments','risk assessment','Record evidence, risk levels, and mitigations.',['name','product','category','risk','verified'],
    section('Risk assessment',name,product,select('category','Risk category',riskCategories),risk,compliance,url('evidence','Evidence link'),date('verified','Verified on'),long('mitigation','Mitigation'),notes)),
  inventory:schema('Inventory','stock item','Track available and reserved stock through a movement ledger.',['name','product','location','available','reserved','reorder'],
    section('Stock item',name,product,supplier,f('sku','SKU'),f('location','Storage or fulfillment location'),i('reorder','Reorder level'),n('cost','Unit landed cost'),
      currency,date('date','Purchase date'),f('ownership','Stock ownership'),notes)),
  movements:schema('Stock Movements','stock movement','Record stock receipts, dispatches, reservations, and adjustments.',['name','item','type','quantity','created'],
    section('Stock movement',name,link('item','Stock item','inventory'),select('type','Movement type',['Stock in','Stock out','Reserve','Release','Dispatch reserved','Return','Adjustment in','Adjustment out']),
      i('quantity','Units'),link('order','Linked order','orders'),notes)),
  orders:schema('Orders','order','Manage manual orders, dispatch dates, and recorded costs.',['name','product','market','date','quantity','status'],
    section('Order details',f('name','Order reference'),client,platform,market,product,supplier,i('quantity','Quantity'),date('date','Order date'),price,cost,shipping,
      n('fixedFee','Other fees per unit'),n('actual','Actual profit (order total)'),currency,
      select('status','Order status',[...orderStates,'Processing','Awaiting dispatch','In transit','Delayed','Returned']),
      f('payment','Payment status'),f('return','Return status'),link('item','Inventory item','inventory'),date('due','Dispatch deadline'),date('expected','Expected delivery'),
      date('paidOn','Prepaid receipt date'),date('dispatch','Actual dispatch'),date('delivered','Actual delivery'),f('tracking','Tracking number'),f('courier','Courier'),notes)),
  listings:schema('Listings','listing','Prepare and track listing drafts for your marketplaces.',['name','product','platform','price','quantity','status'],
    section('Listing draft',f('name','Listing title'),product,platform,client,long('description','Description'),f('category','Category'),long('specifics','Item specifics'),
      url('image','Main image URL'),price,currency,i('quantity','Available quantity'),f('shippingPolicy','Shipping policy'),f('returnPolicy','Return policy'),
      i('handling','Handling days'),url('url','Listing URL'),select('status','Status',['Draft','Ready','Listed','Ended']),notes)),
  expenses:schema('Expenses','expense','Record operating costs and associate expenses with orders.',['name','category','amount','currency','date','client'],
    section('Expense details',name,select('category','Category',['Product purchase','Shipping','Packaging','Advertising','Marketplace fees','Payment fees','Software','Storage',
      'Customs','Taxes','Refunds','Returns','Hosting','Employees','Miscellaneous']),n('amount','Amount'),currency,date('date','Expense date'),client,product,link('order','Order','orders'),
      f('included','Already included in order costs','check'),f('recurring','Recurring','check'),url('receipt','Receipt URL'),notes)),
  advertising:schema('Advertising Analytics','campaign observation','Analyze manually recorded campaign results.',['name','platform','spend','revenue','clicks','date'],
    section('Campaign observation',name,platform,client,date('start','Period start'),date('date','Period end'),currency,i('impressions','Impressions'),i('clicks','Clicks'),
      i('conversions','Conversions'),n('spend','Spend'),n('revenue','Attributed revenue'),notes)),
  'account-health':schema('Account Health','account snapshot','Track account health and selling capacity from manual snapshots.',['name','client','level','feedback','defect','date'],
    section('Account snapshot',name,client,f('level','Seller level'),p('feedback','Positive feedback (%)'),i('feedbackCount','Feedback count'),p('defect','Defect rate (%)'),
      p('late','Late shipment (%)'),i('cases','Unresolved cases'),p('cancellations','Cancellation rate (%)'),i('limit','Listing limit'),i('listings','Current listings'),
      f('restrictions','Restrictions'),date('date','Snapshot date'),date('due','Next evaluation'),long('warnings','Policy warnings'),notes)),
  documents:schema('Agreements and Documents','document','Track sourcing documents and verification dates.',['name','type','supplier','expiry','status'],
    section('Document details',name,select('type','Type',['Agreement','Authorization','Invoice','Quotation','Purchase order','Inventory evidence','Sample','Shipping','Certificate','Returns','Other']),
      supplier,product,date('date','Issue date'),date('expiry','Expiry date'),select('status','Verification',['Unverified','Verified']),url('url','Document URL'),notes)),
  clients:schema('Clients and Stores','client or store','Organize records by client, store, and market.',['name','business','platform','market','currency'],
    section('Client and store',name,f('business','Business name'),f('store','Store name'),f('contact','Contact name'),f('email','Email'),f('phone','Phone'),platform,market,currency,notes)),
  tasks:schema('Tasks and Reminders','task','Manage due dates, follow-ups, and research work.',['name','due','priority','status','client'],
    section('Task details',name,date('due','Due date'),select('priority','Priority',['Low','Normal','High','Urgent']),select('status','Status',['Open','In progress','Completed']),
      product,supplier,client,notes)),
  notes:schema('Research Notes','note','Save findings, sources, and lessons from your research.',['name','type','product','tags','updated'],
    section('Research note',name,select('type','Note type',['General','Product','Supplier','Market','Competitor','Learning','Checklist']),
      long('notes','Note'),product,supplier,client,f('tags','Tags'),url('source','Source link'),f('favorite','Favorite','check'))),
  'exchange-rates':schema('Exchange Rates','exchange rate','Record manual exchange rates and their effective dates.',['name','currency','target','rate','date'],
    section('Manual exchange rate',name,currency,select('target','Target currency',currencies),n('rate','Target units per source unit'),date('date','Effective date'),notes)),
};
function fieldFromColumn(column:SheetColumn):Field {
  const kinds:Partial<Record<SheetColumn['kind'],Field['kind']>>={currency:'number',percentage:'number',number:'number',notes:'long',checkbox:'check',
    url:'url',date:'date',text:'text'};
  const kind=column.integer?'integer':kinds[column.kind];
  return {key:column.key,label:column.label,kind,options:column.options,relation:column.relation,min:column.min,
    max:column.kind==='percentage'&&!['importedRoi','importedMargin'].includes(column.key)?100:undefined};
}
for(const [key,title,singular,description,columns] of [
  ['courier-records','Courier Records','courier record','Capture negotiated rates, delivery outcomes, pickups and payments.',['name','courierName','date','destinationCity','currency']],
  ['returns','Return Records','return','Track resolution, actual refunds and recovered stock.',['name','order','date','refund','resolution']],
  ['financial-periods','Financial Periods','reporting period','Save filters for actual profit and cash flow.',['name','start','date','currency']],
] satisfies [string,string,string,string,string[]][]){
  schemas[key]=schema(title,singular,description,columns);
}
schemas['courier-records'].sections.push(section('Record type',select('courierKind','Courier record type',['quote','agreement','performance','remittance','return','pickup'])));
for(const template of [pakistanTemplate,...sheetModules.flatMap(module=>module.templates)]){
  const collection=schemas[template.collection];
  const known=new Set(collection.sections.flatMap(group=>group.fields.map(field=>field.key)));
  const fields=template.columns.filter(column=>column.kind!=='output'&&!known.has(column.key)).map(fieldFromColumn);
  if(!fields.length)continue;
  const group=collection.sections.find(group=>group.title==='Business records');
  if(group)group.fields.push(...fields);
  else collection.sections.push(section('Business records',...fields));
}

export function allFields(collection:string) {
  return schemas[collection]?.sections.flatMap(group => group.fields) ?? [];
}
