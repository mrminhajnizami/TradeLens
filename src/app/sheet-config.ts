import { moduleTemplates, pakistanTemplate, sheetModules } from './sheet-modules';
import { currencies, markets, platforms, statuses, type Entry, type Value, type Values } from './model';
import { marketValidationColumns, productCostColumns, productCriteria } from './product-selection';
import { normalizedOption } from './dropdown-import';
export { normalizedOption } from './dropdown-import';

export type SheetKind='text'|'number'|'currency'|'percentage'|'url'|'date'|'dropdown'|'checkbox'|'notes'|'output'|'relation';
export interface SheetColumn {
  key:string; label:string; kind:SheetKind;
  relation?:string; format?:'currency'|'number'|'percent'|'text';
  options?:readonly string[]; hidden?:boolean; required?:boolean; pinned?:boolean; width?:number; min?:number; integer?:boolean;
  formula?:{left:string; operator:'+'|'-'|'*'|'/'; right:string};
}
export interface HuntingConfig {
  id:string; name:string; template:string; defaults:Values; columns:SheetColumn[]; archived?:boolean; shippingLayoutReviewed?:boolean;
  filters?:{key:string; operator:'contains'|'equals'|'gte'|'lte'|'empty'; value:string}[];
  filter?:{key:string; value:string}; sort?:{key:string; descending:boolean};
}
export interface SheetImportMapping {name:string; columns:Record<string,string>; feeUnit:'amount'|'percent'|'';}
export interface SheetPreset {id:string; name:string; values:Values; source:string; verified:string;}
export const customKinds:SheetKind[]=['text','number','currency','percentage','url','date','dropdown','checkbox','notes','output'];
export function currencyIn(text:string) {
  return text.match(/\b(USD|GBP|AUD|EUR|CAD|AED|PKR|PLN)\b/i)?.[1].toUpperCase()??
    (text.includes('£')?'GBP':text.includes('€')?'EUR':text.includes('US$')?'USD':text.includes('AU$')?'AUD':text.includes('CA$')?'CAD':text.includes('₨')?'PKR':null);
}
const field=(key:string,label:string,kind:SheetKind='text',options?:readonly string[]):SheetColumn=>({key,label,kind,options});
export const productColumns=[
  {...field('name','Product name'),required:true,pinned:true},field('supplierUrl','Source link','url'),field('url','eBay / listing link','url'),
  field('cost','Source price','currency'),field('price','Sale price','currency'),field('currency','Currency','dropdown',currencies),
  field('marketRate','Marketplace fee (%)','percentage'),field('marketplaceFee','Marketplace fee / unit','output'),
  field('unit','Profit / unit','output'),field('roi','ROI (%)','output'),field('adRate','Ad rate (%)','percentage'),field('notes','Notes','notes'),
  field('marketplaceAmount','Marketplace fee amount override','currency'),field('shipping','Supplier shipping','currency'),
  field('shippingRevenue','Customer shipping revenue','currency'),field('fulfillmentCost','Fulfillment cost','currency'),
  field('tax','Taxes','currency'),field('taxRate','Tax rate (%)','percentage'),field('fixedFee','Fixed marketplace fee','currency'),
  field('internationalRate','International fee (%)','percentage'),field('paymentRate','Payment processing fee (%)','percentage'),
  field('paymentFixed','Payment fixed fee','currency'),field('adCost','Fixed advertising','currency'),field('landed','Total landed cost','output'),
  field('advertisingTotal','Advertising cost / unit','output'),field('totalCost','Expenses / unit','output'),field('margin','Profit margin (%)','output'),
  field('breakEven','Break-even price','output'),field('targetMargin','Target profit margin (%)','percentage'),
  field('targetPrice','Target listing price','output'),field('minimumProfitPrice','Minimum profitable price','output'),field('costingReviewed','Costs reviewed','checkbox'),field('sales','Monthly sales','number'),field('last30','Last 30-day sales','number'),field('soldListings','Sold listings','number'),field('lifetime','Lifetime sales','number'),
  field('sellerFeedback','Seller feedback (%)','percentage'),field('supplierRating','Supplier rating (0–100)','number'),
  field('supplierStock','Supplier stock','text'),field('delivery','Delivery time (days)','number'),field('status','Research status','dropdown',statuses),
  field('verified','Research date','date'),field('platform','Marketplace','dropdown',platforms),field('market','Target country','dropdown',markets),
  field('investmentBasis','ROI investment basis','dropdown',['All fixed costs','Landed cost']),field('model','Business model'),field('supplierPlatform','Supplier platform'),field('competitorUrl','Competitor store link','url'),
  field('platformCost','Platform-related costs','currency'),field('acquisitionCost','Customer acquisition cost','currency'),
  field('codFee','COD fee','currency'),field('rtoCost','RTO allowance','currency'),field('importedProfit','Imported profit','currency'),field('importedRoi','Imported ROI (%)','percentage'),
  field('importedMargin','Imported margin (%)','percentage'),field('sourceTitle','Original product title'),
  field('deliveredCost','Supplier price with delivery','currency'),field('landedWithTax','Supplier price after tax','currency'),
];
const supplierColumns=[{...field('name','Supplier name'),required:true,pinned:true},field('url','Supplier website','url'),field('platform','Supplier platform'),
  field('country','Country'),field('cost','Quoted unit cost','currency'),field('currency','Currency','dropdown',currencies),field('shipping','Shipping','currency'),
  field('rating','Supplier rating (0–100)','number'),field('stock','Stock availability'),field('delivery','Delivery time (days)','number'),field('notes','Notes','notes')];
const competitorColumns=[{...field('name','Competitor name'),required:true,pinned:true},field('sellerUrl','Competitor store link','url'),field('url','Listing URL','url'),
  field('platform','Marketplace','dropdown',platforms),field('market','Target country','dropdown',markets),field('currency','Currency','dropdown',currencies),
  field('price','Sale price','currency'),field('sales','Recent sales','number'),field('feedback','Seller feedback (%)','percentage'),field('date','Research date','date'),field('notes','Notes','notes')];
const ebay = productColumns.slice(0,12).map(column=>column.key);
const ebayShipping=['shipping','shippingRevenue','fulfillmentCost','landed'];
const shopify=['name','supplierUrl','competitorUrl','url','currency','cost','price','shipping','paymentRate','platformCost','adCost','acquisitionCost','unit','roi','margin','notes'];
const extendedTemplates=[pakistanTemplate,...sheetModules.flatMap(module=>moduleTemplates(module.id))];
interface SheetTemplate {
  id:string; name:string; collection:string; visible?:string[]; platform?:string;
  filter?:{key:string;value:string}; columns?:SheetColumn[]; defaults?:Values;
}
export const sheetTemplates:SheetTemplate[]=[
  {id:'ebay',name:'eBay Product Hunting',collection:'products',visible:[...ebay.slice(0,5),...ebayShipping,...ebay.slice(5)],platform:'eBay',filter:{key:'platform',value:'eBay'}},
  {id:'shopify',name:'Shopify Product Hunting',collection:'products',visible:shopify,platform:'Shopify',filter:{key:'platform',value:'Shopify'}},
  {id:'amazon',name:'Amazon Product Research',collection:'products',visible:['name','supplierUrl','url','currency','cost','price','marketRate','unit','roi','last30','notes'],platform:'Amazon',filter:{key:'platform',value:'Amazon'}},
  {id:'generic',name:'Generic E-commerce Research',collection:'products',visible:ebay.filter(key=>key!=='marketplaceFee')},
  {id:'suppliers',name:'Supplier Research',collection:'suppliers',visible:supplierColumns.map(column=>column.key)},
  {id:'costing',name:'Product Costing',collection:'products',visible:['name','currency','cost','price','landed','shipping','marketplaceFee','advertisingTotal','totalCost','unit','margin','roi','breakEven','targetMargin','targetPrice','minimumProfitPrice','costingReviewed']},
  {id:'competitors',name:'Competitor Research',collection:'competitors',visible:competitorColumns.map(column=>column.key)},
  {id:'approved',name:'Approved Products',collection:'products',visible:ebay,filter:{key:'status',value:'Approved'}},
  {id:'rejected',name:'Rejected Products',collection:'products',visible:ebay,filter:{key:'status',value:'Rejected'}},
  ...extendedTemplates,
  {id:'blank',name:'Blank Custom Sheet',collection:'products',visible:['name']},
];
export function sheetTemplate(id:string) {
  return sheetTemplates.find(template=>template.id===id)??sheetTemplates[0];
}
const productAssessmentColumns:SheetColumn[]=[
  {key:'productScore',label:'Product score (0–100)',kind:'output',format:'number'},
  {key:'completeness',label:'Research completeness (%)',kind:'output',format:'percent'},
  {key:'estimatedReturnAllowance',label:'Calculated return allowance per sale',kind:'output',format:'currency',hidden:true},
];
const productEvidenceColumns:SheetColumn[]=[
  {key:'activeListings',label:'Active listings',kind:'number',integer:true,hidden:true},
  {key:'supplierRating',label:'Supplier reliability (0–100)',kind:'percentage',hidden:true},
  {key:'supplierValidated',label:'Supplier evidence validated',kind:'checkbox',hidden:true},
  {key:'compliance',label:'Compliance review',kind:'dropdown',options:['Unknown','Passed','Failed'],hidden:true},
  {key:'risk',label:'Risk level',kind:'dropdown',options:['Unknown','Low','Medium','High','Critical'],hidden:true},
  {key:'source',label:'Demand evidence link',kind:'url',hidden:true},
  {key:'evidenceType',label:'Evidence type',kind:'dropdown',options:['Verified','Estimated','Mixed'],hidden:true},
];
export function withProductHuntingColumns(columns:SheetColumn[]) {
  const merged=[...columns];
  for(const column of [...productCriteria,...productAssessmentColumns,...productCostColumns,...productEvidenceColumns,...marketValidationColumns]){
    if(merged.some(current=>current.key===column.key))continue;
    let label=column.label, suffix=2;
    const normalized=(text:string)=>text.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    while(merged.some(current=>normalized(current.label)===normalized(label)))label=column.label+' ('+suffix+++')';
    merged.push({...column,label});
  }
  return merged;
}
export function templateColumns(id:string):SheetColumn[] {
  const template=sheetTemplate(id);
  if(template.columns){
    const columns=template.columns.map(column=>({...column}));
    return template.collection==='products'?withProductHuntingColumns(columns):columns;
  }
  const visible=template.visible??[];
  const available=template.collection==='suppliers'?supplierColumns:template.collection==='competitors'?competitorColumns:productColumns;
  const ordered=[...visible,...available.map(column=>column.key).filter(key=>!visible.includes(key))];
  const columns=ordered.map(key=>{
    const column=available.find(item=>item.key===key)!;
    const label=key==='url'&&template.collection==='products'&&id!=='ebay'
      ? id==='shopify'?'Shopify product link':id==='amazon'?'Amazon product link':'Marketplace link'
      : column.label;
    return {...column,label,hidden:!visible.includes(key)};
  });
  return template.collection==='products'?withProductHuntingColumns(columns):columns;
}
export function makeSheet(templateId:string,id:string,name:string):HuntingConfig {
  const template=sheetTemplate(templateId);
  return {id,name,template:template.id,columns:templateColumns(template.id),
    ...(template.id==='ebay'?{shippingLayoutReviewed:true}:{}),
    ...(template.id==='pakistan'?{sort:{key:'researchRank',descending:false}}:{}),defaults:{
    ...(template.platform?{platform:template.platform}:{}),
    ...template.defaults,
    ...(template.filter?.key==='status'?{status:template.filter.value}:{}),
  }};
}
export const examplePreset:SheetPreset={id:'example-ebay-usa',name:'eBay USA (example)',source:'Illustrative assumptions supplied for this workspace. Verify for your category.',verified:'',
  values:{platform:'eBay',market:'USA',currency:'USD',marketRate:13.6,adRate:12,fixedFee:0.4}};
export const defaultHuntingSheet=makeSheet('ebay','main','eBay Product Hunting');
export function savedSheetColumns(sheet:HuntingConfig) {
  if(sheet.template!=='ebay'||sheet.shippingLayoutReviewed)return sheet.columns;
  const defaults=templateColumns('ebay');
  const columns=sheet.columns.map(column=>ebayShipping.includes(column.key)?{
    ...column,hidden:false,label:column.key==='shipping'&&column.label==='Shipping'?'Supplier shipping':
      column.key==='landed'&&column.label==='Landed cost'?'Total landed cost':column.label,
  }:column);
  const missing=defaults.filter(column=>ebayShipping.includes(column.key)&&!columns.some(existing=>existing.key===column.key));
  const insertAt=columns.findIndex(column=>column.key==='price')+1;
  return [...columns.slice(0,insertAt),...missing,...columns.slice(insertAt)];
}

export const membershipKey='huntingSheetId';
export const retainedSheetId='retained-without-sheet';
const builtInCollections=new Map<string,string>([
  ['main','products'],['default-stock-purchases','movements'],['default-courier-remittance','courier-records'],
  ...sheetModules.map(module=>['default-'+module.id,moduleTemplates(module.id)[0].collection] as [string,string]),
]);
export function hasSavedSheet(collection:string,id:string,sheets:HuntingConfig[]) {
  return builtInCollections.get(id)===collection||sheets.some(sheet=>sheet.id===id&&sheetTemplate(sheet.template).collection===collection);
}
export function orphanedSheet(row:Entry,sheets:HuntingConfig[]) {
  const id=sheetMembership(row);
  return !!id&&id!==retainedSheetId&&!hasSavedSheet(row.collection,id,sheets);
}

export function sheetMembership(row:Entry) {
  return String(row.values[membershipKey]??(row.collection==='products'?defaultHuntingSheet.id:''));
}
export function externalUrl(value:Value|undefined) {
  try {
    const url=new URL(String(value??''));
    return ['http:','https:'].includes(url.protocol)?url.href:null;
  } catch {return null;}
}

export function matchingOption(column:SheetColumn,value:Value) {
  return column.options?.find(option=>normalizedOption(option)===normalizedOption(value));
}

export function parseSheetValue(column:SheetColumn,raw:Value):Value {
  if(raw===null||typeof raw==='string'&&!raw.trim())return null;
  const text=String(raw).trim();
  if(column.kind==='checkbox'){
    if(['true','yes','1','x'].includes(normalizedOption(text)))return true;
    if(['false','no','0'].includes(normalizedOption(text)))return false;
    throw new Error(column.label+' must be yes or no.');
  }
  if(column.kind==='url'&&!externalUrl(text))throw new Error(column.label+' must be an HTTP or HTTPS link.');
  if(column.kind==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(text)||new Date(text).toJSON()?.slice(0,10)!==text))
    throw new Error(column.label+' must be a valid date (YYYY-MM-DD).');
  if(column.kind==='dropdown'){
    const option=matchingOption(column,text);
    if(!option)throw new Error('Choose a supported value for '+column.label+'.');
    return option;
  }
  if(['number','currency','percentage'].includes(column.kind)){
    let digits=text.replace(/(?:US\$|AU\$|CA\$|USD|GBP|EUR|AUD|CAD|AED|PKR|PLN|Rs\.?|[$£€¥₹₨])/gi,'').replace(/(?<=\d)\s+(?=\d)/g,'').replace(/%$/,'').trim();
    const comma=digits.lastIndexOf(','), point=digits.lastIndexOf('.');
    if(comma>point&&(point>=0||/^[-+]?\d+,\d{1,2}$/.test(digits)))digits=digits.replaceAll('.','').replace(',','.');
    else digits=digits.replaceAll(',','');
    const numeric=typeof raw==='number'?raw:digits?Number(digits):NaN;
    if(!Number.isFinite(numeric)||(numeric<0&&!column.key.startsWith('custom_')&&!['importedProfit','importedRoi','importedMargin','importedMaxAd'].includes(column.key))||
      column.min!==undefined&&numeric<column.min||column.integer&&!Number.isSafeInteger(numeric)||
      column.kind==='percentage'&&!['importedRoi','importedMargin'].includes(column.key)&&(numeric<0||numeric>100))throw new Error('Enter a valid number for '+column.label+'.');
    return numeric;
  }
  return text;
}
