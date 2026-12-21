import type { CellObject, WorkBook } from 'xlsx';
import type { Entry, Value } from './model';
import type { SheetColumn } from './sheet-config';
import { currencyIn, externalUrl } from './sheet-config';
import { download, toCsv } from './files';

export interface IncomingCell {value:Value; link?:string; percent?:boolean; money?:boolean; currency?:string|null; formula?:string;}
export interface IncomingTab {name:string; rows:IncomingCell[][];}
export const emptyCell:IncomingCell={value:null};
export const normalizeHeader=(text:string)=>text.toLowerCase().replace(/[^a-z0-9]/g,'');
const labels:Record<string,string[]>={
  name:['reference','name','product name','item name','item','title','product title','supplier name','competitor name'],
  workbookProductId:['external product id','product identifier','product reference'],
  status:['research status','product status','selection status'],
  courierName:['courier','courier company','carrier'], batch:['batch id','settlement batch','remittance batch','batch reference'],
  bankRef:['bank reference','bank transaction','transaction id'], receivedAmount:['settled amount','paid amount','remitted amount','received'],
  receivedOn:['settlement date','payment date','remitted on'],codAmount:['cod','cash on delivery','collection amount'],
  bookingCharge:['booking charge','shipping fee','outbound charge'],withholding:['tax deducted','withholding tax','wht'],
  product:['product id','product sku','linked product'], supplier:['supplier id','supplier name'], order:['order id','linked order','order number','tracking number','consignment number','cn number'],
  supplierUrl:['source link','supplier link','supplier url','source url','sourcing link','aliexpress link','catch link','dsz link'],
  url:['ebay link','ebay url','product link','product url','listing link','listing url','marketplace url','marketplace link','shopify product link','amazon link','website','ebay seller link','ebay competitor link'],
  competitorUrl:['competitor link','competitor store link','competitor url'],
  cost:['source price','cost price','supplier cost','unit cost','source cost','purchase price','sourcing price','source price per unit','product cost','buying price','ali express price','catch price','dsz price'],
  sales:['monthly sales','monthly units sold','units sold per month'],
  last30:['30 day sales','units sold last 30 days','sales last 30 days'],
  soldListings:['sold listings','sold search results'],
  price:['selling price','sale price','selling price','sell price','listing price','listed price','own website selling price','sale'],
  adRate:['ad rate','advertising rate','ads percent','ad rate percentage'],
  notes:['note','notes','remarks','comments','student remarks','empowerers remarks'],
  marketRate:['fee percentage','marketplace fee percentage','ebay fee rate'],
  ambiguousFee:['ebay fee','marketplace fee','selling fee','platform fee','ebay fee including vat'],
  marketplaceAmount:['marketplace fee amount','ebay fee amount','total marketplace fee'],
  importedProfit:['profit','estimated profit','estimated profit per unit','profit per unit','profit / unit','net profit','gross margin','profit agansit product','profit against product'],
  importedRoi:['roi','roi percent','return on investment'],
  importedMargin:['margin percentage','margin percent','profit margin percentage','profit margin percent'],
  deliveredCost:['price with delivery'], landedWithTax:['final price after tax'],
  acquisitionCost:['ad charges','meta ads cost','meta ads cost per sale','advertising cost per delivered order','ad cost per delivered order','meta ad cost per delivered order'],
  productWeightG:['weight (g)','weight (grams)','product weight (grams)'],
  productLengthCm:['length (cm)'],productWidthCm:['width (cm)'],productHeightCm:['height (cm)'],
  damageAllowance:['estimated damage allowance','damage allowance','damage cost per sale'],
  variationCount:['variation count','number of variants','variants'],expectedReturnRate:['expected return rate','return rate (%)'],
  returnLossPerUnit:['loss per return','return loss per unit'],
  shipping:['shipping','supplier shipping','inbound transport per unit','inbound transportation','inbound freight','transportation cost per unit'],
  shippingRevenue:['buyer shipping','shipping charged to customer','customer shipping income'],
  fulfillmentCost:['fulfillment fee','fulfilment cost','outbound fulfillment cost'],
  competitorDeliveredPrice:['competitor delivered price','comparable delivered price'],
  quotationConfirmed:['supplier quote confirmed','confirmed supplier quotation'],
  exactSkuMatch:['exact sku match','matching sku confirmed'],
  courierCost:['outbound courier charge','outbound courier','courier charge','courier fee','delivery cost per order'],
  packaging:['packaging per delivered order','packaging cost','packing charges'],rtoCost:['rto allowance','rto cost','return to origin allowance'],
  taxRate:['tax reserve (% of selling revenue)','tax reserve','tax reserve percent','tax percentage'],otherCost:['overhead','other overhead','other expenses'],
  purchaseQuantity:['order quantity','purchase quantity'],targetMargin:['target margin','target profit margin'],
   tax:['amazon buying tax'],
  currency:['currency code','ccy'],
};
export function suggestColumn(header:string,columns:SheetColumn[],used:Set<string>) {
  const normalized=normalizeHeader(header);
  if(!normalized)return '';
  const usable=columns.filter(column=>!used.has(column.key)&&column.kind!=='output');
  const knownOutput=['marketplacefeeperunit','landedcost','expensesunit','breakevenprice','advertisingcostunit','profitmargin'];
  const direct=usable.find(column=>normalizeHeader(column.label)===normalized||normalizeHeader(column.key)===normalized);
  if(direct)return direct.key;
  if(knownOutput.includes(normalized))return '';
  if(!header.includes('%')&&labels['ambiguousFee'].some(label=>normalizeHeader(label)===normalized)&&usable.some(column=>column.key==='marketRate')&&!used.has('ambiguousFee'))return 'ambiguousFee';
  const alias=usable.find(column=>labels[column.key]?.some(label=>normalizeHeader(label)===normalized));
  if(alias)return alias.key;
  return usable.some(column=>column.key==='url')&&labels['supplierUrl'].some(label=>normalizeHeader(label)===normalized)?'url':'';
}

function cellValue(cell:CellObject|undefined):IncomingCell {
  if(!cell)return emptyCell;
  const format=String(cell.z??'').replace(/"[^"]*"|\\./g,'');
  const displayed=cell.w??'';
  const percent=typeof cell.v==='number'&&format.includes('%');
  const money=typeof cell.v==='number'&&/[$£€¥₹₨]|\b(?:USD|GBP|AUD|EUR|CAD|AED|PKR)\b/i.test(displayed);
  const formulaLink=cell.f?.match(/^HYPERLINK\(\s*"((?:[^"]|"")+)"/i)?.[1]?.replaceAll('""','"');
  const link=cell.l?.Target??formulaLink;
  let value:Value=null;
  if(cell.v instanceof Date)value=cell.v.toISOString().slice(0,10);
  else if(typeof cell.v==='string')value=cell.v.trim();
  else if(typeof cell.v==='number'||typeof cell.v==='boolean')value=cell.v;
  if(cell.t==='e') value=displayed||'#ERROR';
  return {value,link:link||undefined,percent,money,currency:currencyIn(displayed),formula:cell.f};
}
export async function readHuntingWorkbook(file:File):Promise<IncomingTab[]> {
  if(file.size>8_000_000)throw new Error('Choose a file smaller than 8 MB.');
  if(/\.csv$/i.test(file.name)){
    const {default:papa}=await import('papaparse');
    const parsed=papa.parse<string[]>(await file.text(),{skipEmptyLines:false});
    const error=parsed.errors.find(issue=>issue.code!=='UndetectableDelimiter');
    if(error)throw new Error(error.message);
    if(parsed.data.length>5001||parsed.data.some(row=>row.length>150))throw new Error('Use up to 5,000 records and 150 columns.');
    return [{name:'CSV',rows:parsed.data.map(row=>row.map(cell=>({value:cell.trim()||null})))}];
  }
  if(!/\.xlsx?$/i.test(file.name))throw new Error('Choose a CSV, XLS or XLSX file.');
  const {read,utils}=await import('xlsx');
  const book=read(await file.arrayBuffer(),{cellNF:true,cellDates:true,cellHTML:false,sheetRows:5002,sheetStubs:true});
  const tabs:IncomingTab[]=[];
  let totalCells=0;
  for(const name of book.SheetNames){
    const sheet=book.Sheets[name];
    if(!sheet['!ref'])continue;
    const range=utils.decode_range(sheet['!fullref']??sheet['!ref']);
    totalCells+=(range.e.r+1)*(range.e.c+1);
    if(range.e.r>=5001||range.e.c>=150||totalCells>750_000)throw new Error('Use up to 5,000 records and 150 columns per worksheet, with fewer than 750,000 cells total.');
    const rows=Array.from({length:range.e.r+1},(_,row)=>Array.from({length:range.e.c+1},(_,column)=>
      cellValue(sheet[utils.encode_cell({r:row,c:column})])));
    tabs.push({name,rows});
  }
  if(!tabs.length)throw new Error('The workbook has no readable worksheets.');
  return tabs;
}
export function columnValue(cell:IncomingCell,column:SheetColumn,preferPoints=false):Value {
  if(column.kind==='url'&&cell.link)return cell.link;
  if(column.kind==='percentage'&&cell.percent&&typeof cell.value==='number'){
    return preferPoints&&!column.key.startsWith('imported')&&Math.abs(cell.value)>=1?cell.value:Number((cell.value*100).toPrecision(12));
  }
  return cell.value;
}
export function worksheetMarket(name:string) {
  if(/\b(?:PKR|Pakistan)\b/i.test(name))return 'Pakistan';
  if(/\b(?:AU|Australia)\b/i.test(name))return 'AUS';
  if(/\b(?:UK|United Kingdom)\b/i.test(name))return 'UK';
  if(/\b(?:USA|US|United States)\b/i.test(name))return 'USA';
  return '';
}

export function workbookProductName(rows: Record<string,IncomingCell>) {
  for(const key of ['supplierUrl','url','competitorUrl']){
    const value=rows[key]?.value;
    if(typeof value==='string'&&value.trim().length>=3&&!/^(?:[a-z]+:\/\/|www\.)/i.test(value)&&!rows[key].link)return value.trim();
  }
  for(const key of ['supplierUrl','url','competitorUrl']){
    const cell=rows[key];
    const link=externalUrl(cell?.link??cell?.value);
    if(!link)continue;
    const url=new URL(link);
    const slug=url.pathname.split('/').filter(Boolean).find(part=>part.length>12&&/[-_]/.test(part)&&!/^[\d-]+$/.test(part));
    if(slug){
      try {
        const decoded=decodeURIComponent(slug).replace(/[-_]+/g,' ').replace(/\.[a-z]{2,5}$/i,'').trim();
        if(decoded)return decoded;
      } catch {}
    }
    const id=url.pathname.split('/').filter(Boolean).at(-1);
    if(id)return (/(^|\.)ebay\./i.test(url.hostname)?'eBay':url.hostname.replace(/^www\./i,''))+' item '+id;
  }
  return '';
}

export function classifyFee(cell:IncomingCell,priceColumn=-1,line=0):'amount'|'percent'|'' {
  if(cell.percent||String(cell.value??'').trim().endsWith('%'))return 'percent';
  if(cell.money||/[$£€¥₹₨]|\b(?:USD|GBP|AUD|EUR|CAD|AED|PKR|Rs)\b/i.test(String(cell.value??'')))return 'amount';
  if(typeof cell.value==='number'&&cell.formula&&priceColumn>=0&&line>0){
    let column='';
    for(let index=priceColumn+1;index>0;index=Math.floor((index-1)/26)){
      column=String.fromCharCode(65+(index-1)%26)+column;
    }
    const priceCell=new RegExp('\\b'+column+line+'\\b','g');
    const formula=cell.formula.toUpperCase().replace(/[\s$]/g,'').replace(priceCell,'PRICE');
    // A sale-price reference multiplied by a percentage yields an amount.
    // Keep asking for units if the formula refers to other cells or divides by a value.
    if(/PRICE\*\d+(?:\.\d+)?%/.test(formula)&&/^[\d.()+*%]+$/.test(formula.replaceAll('PRICE','')))
      return 'amount';
  }
  return '';
}
const workbookType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export async function exportHuntingFile(format:string,name:string,columns:SheetColumn[],data:Value[][],records:Entry[]) {
  const labels=columns.map(column=>column.label);
  if(format==='csv'){
    download(name+'.csv',toCsv(labels,data),'text/csv;charset=utf-8');
  } else if(format==='json'){
    download(name+'.json',JSON.stringify({fields:columns,rows:data,ids:records.map(row=>row.id)},null,2),'application/json');
  } else {
    const {utils,write}=await import('xlsx');
    const book:WorkBook=utils.book_new();
    const sheet=utils.aoa_to_sheet([labels,...data]);
    columns.forEach((column,index)=>{
      data.forEach((row,rowIndex)=>{
        const cell=sheet[utils.encode_cell({r:rowIndex+1,c:index})] as CellObject|undefined;
        const value=row[index];
        if(!cell)return;
        if(column.kind==='url'){
          const link=externalUrl(value);
          if(link)cell.l={Target:link,Tooltip:link};
        }
        if((column.kind==='percentage'||column.format==='percent'||['roi','margin'].includes(column.key))&&typeof value==='number'){
          cell.v=value/100; cell.z='0.00%';
        }
        if(column.kind==='currency')cell.z='#,##0.00';
      });
    });
    sheet['!cols']=columns.map(column=>({wch:Math.max(14,Math.min(38,column.label.length+3))}));
    utils.book_append_sheet(book,sheet,'Hunting Sheet');
    download(name+'.xlsx',write(book,{type:'array',bookType:'xlsx',compression:true}),workbookType);
  }
}
