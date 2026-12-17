import type { Entry, Values } from './model';
export interface FileTable {headers:string[]; rows:string[][];}
export function download(name:string, contents:BlobPart,mime:string) {
  const blob = new Blob([contents],{type:mime});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href=url; link.download=name; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
const protect = (value:unknown) => {
  const text = String(value ?? '');
  return /^[\t\r\n]/.test(text) || /^\s*[=+@-]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? "'"+text : text;
};
export function toCsv(headers:string[], rows:unknown[][]) {
  return [headers,...rows].map(row=>row.map(value=>'"'+protect(value).replaceAll('"','""')+'"').join(',')).join('\r\n');
}
export function recordsTable(rows:Entry[],columns:string[]):unknown[][] {
  return rows.map(row=>columns.map(key=>key==='created'?row.created:key==='updated'?row.updated:row.values[key]));
}
export async function parseTable(file:File):Promise<FileTable> {
  if (file.size>8_000_000) throw new Error('Choose a file smaller than 8 MB.');
  let result:string[][];
  if (/\.xlsx$/i.test(file.name)) {
    const {readSheet} = await import('read-excel-file/universal-single-thread');
    const sheet = await readSheet(file,1);
    if (sheet.length>5001 || sheet.some(row=>row.length>150)) throw new Error('Choose a spreadsheet with up to 5,000 rows and 150 columns.');
    result = sheet.map(row=>row.map(cell=>cell instanceof Date ? cell.toISOString().slice(0,10) : String(cell??'').trim()));
  } else {
    const {default:papa} = await import('papaparse');
    const parsed = papa.parse<string[]>(await file.text(),{skipEmptyLines:'greedy'});
    if (parsed.errors.length) throw new Error(parsed.errors[0].message);
    result = parsed.data;
  }
  const [headers,...rows] = result;
  if (!headers?.length || !rows.length || rows.length>5000 || headers.length>150) throw new Error('Include a header and 1–5,000 data rows with up to 150 columns.');
  return {headers: headers.map(header=>header.trim()),rows};
}
export async function excel(name:string,headers:string[],rows:unknown[][],metadata:string[] = []) {
  const {default:writeXlsx} = await import('write-excel-file/universal-single-thread');
  const data = [headers.map(value=>({value,fontWeight:'bold' as const})), ...rows.map(row=>row.map(value=>
    typeof value==='number'||typeof value==='boolean'?value:String(value??'')))];
  const sheets = [{sheet:'Records',data},...(metadata.length?[{sheet:'Report details',data:metadata.map(text=>[text])}]:[])];
  download(name+'.xlsx',await writeXlsx(sheets).toArrayBuffer(),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

}
export async function pdf(name:string,headers:string[],rows:unknown[][],metadata:string[]) {
  const [{jsPDF},{autoTable}] = await Promise.all([import('jspdf'),import('jspdf-autotable')]);
  const doc = new jsPDF({orientation:'landscape'});
  doc.setFontSize(17);
  doc.text(name,14,16);
  doc.setFontSize(9);
  const description = doc.splitTextToSize(metadata.join(' · '),265);
  doc.text(description,14,23);
  autoTable(doc,{head:[headers],body:rows.map(row=>row.map(value=>String(value ?? ''))),startY:25+description.length*5,
    styles:{fontSize:8,overflow:'linebreak'},headStyles:{fillColor:[15,118,110]}});
  doc.save(name+'.pdf');
}
export function mappedValues(row:string[],mapping:Record<string,number>):Values {
  return Object.fromEntries(Object.entries(mapping).filter(([,index])=>index>=0).map(([key,index])=>[key,row[index]?.trim() ?? '']));
}
