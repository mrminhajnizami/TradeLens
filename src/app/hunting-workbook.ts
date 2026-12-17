import type { CellObject, WorkBook } from 'xlsx';
import type { Entry, Value } from './model';
import type { SheetColumn } from './sheet-config';
import { currencyIn, externalUrl } from './sheet-config';
import { download, toCsv } from './files';

export interface IncomingCell {value:Value; link?:string; percent?:boolean; money?:boolean; currency?:string|null;}
export interface IncomingTab {name:string; rows:IncomingCell[][];}
export const emptyCell:IncomingCell={value:null};
export const normalizeHeader=(text:string)=>text.toLowerCase().replace(/[^a-z0-9]/g,'');
const labels:Record<string,string[]>={
  name:['name','product name','item name','item','title','product title','supplier name','competitor name'],
  supplierUrl:['source link','supplier link','supplier url','source url','sourcing link','aliexpress link'],
  url:['ebay link','ebay url','product link','product url','listing link','listing url','marketplace url','marketplace link','shopify product link','amazon link','website'],
  competitorUrl:['competitor link','competitor store link','competitor url'],
  cost:['source price','cost price','supplier cost','unit cost','source cost','purchase price'],
  price:['sale price','selling price','sell price','listing price','sale'],
  adRate:['ad rate','advertising rate','ads percent','ad rate percentage'],
  notes:['note','notes','remarks','comments'],
  marketRate:['fee percentage','marketplace fee percentage','ebay fee rate'],
  ambiguousFee:['ebay fee','marketplace fee','selling fee','platform fee'],
  marketplaceAmount:['marketplace fee amount','ebay fee amount','total marketplace fee'],
  importedProfit:['profit','estimated profit','profit per unit','profit / unit','net profit'],
  importedRoi:['roi','roi percent','return on investment'],
  currency:['currency code','ccy'],
};
export function suggestColumn(header:string,columns:SheetColumn[],used:Set<string>) {
  const normalized=normalizeHeader(header);
  if(!normalized)return '';
  const usable=columns.filter(column=>!used.has(column.key)&&column.kind!=='output');
  const knownOutput=['marketplacefeeperunit','landedcost','expensesunit','breakevenprice','advertisingcostunit','profitmargin','profitmarginpercent'];
  if(knownOutput.includes(normalized))return '';
  if(!header.includes('%')&&labels['ambiguousFee'].some(label=>normalizeHeader(label)===normalized)&&usable.some(column=>column.key==='marketRate')&&!used.has('ambiguousFee'))return 'ambiguousFee';
  const direct=usable.find(column=>normalizeHeader(column.label)===normalized||normalizeHeader(column.key)===normalized);
  if(direct)return direct.key;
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
  return {value,link:link||undefined,percent,money,currency:currencyIn(displayed)};
}
export async function readHuntingWorkbook(file:File):Promise<IncomingTab[]> {
  if(file.size>8_000_000)throw new Error('Choose a file smaller than 8 MB.');
  if(/\.csv$/i.test(file.name)){
    const {default:papa}=await import('papaparse');
    const parsed=papa.parse<string[]>(await file.text(),{skipEmptyLines:false});
    if(parsed.errors.length)throw new Error(parsed.errors[0].message);
    if(parsed.data.length>5001||parsed.data.some(row=>row.length>150))throw new Error('Use up to 5,000 records and 150 columns.');
    return [{name:'CSV',rows:parsed.data.map(row=>row.map(cell=>({value:cell.trim()||null})))}];
  }
  if(!/\.xlsx?$/i.test(file.name))throw new Error('Choose a CSV, XLS or XLSX file.');
  const {read,utils}=await import('xlsx');
  const book=read(await file.arrayBuffer(),{cellNF:true,cellDates:true,cellHTML:false,sheetRows:5002});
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
export function columnValue(cell:IncomingCell,column:SheetColumn):Value {
  if(column.kind==='url'&&cell.link)return cell.link;
  if(column.kind==='percentage'&&cell.percent&&typeof cell.value==='number')return Number((cell.value*100).toPrecision(12));
  return cell.value;
}
export function classifyFee(cell:IncomingCell):'amount'|'percent'|'' {
  if(cell.percent||String(cell.value??'').trim().endsWith('%'))return 'percent';
  if(cell.money||/[$£€¥₹₨]|\b(?:USD|GBP|AUD|EUR|CAD|AED|PKR|Rs)\b/i.test(String(cell.value??'')))return 'amount';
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
        if((column.kind==='percentage'||['roi','margin'].includes(column.key))&&typeof value==='number'){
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
