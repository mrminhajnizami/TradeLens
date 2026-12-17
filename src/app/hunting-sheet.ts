import { Component, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { excel, mappedValues, parseTable } from './files';
import { profit } from './finance';
import { amount, createEntry, currencies, enumValue, number, type Entry, type Value, type Values } from './model';
import { Workspace } from './workspace';

interface SheetDraft {
  id:string;
  scope:string;
  previous?:Entry;
  values:Values;
  error?:string;
}

const columns = [
  {key:'name', label:'Product name', kind:'text', width:'wide'},
  {key:'supplierUrl', label:'Source link', kind:'url', width:'link'},
  {key:'url', label:'eBay / listing link', kind:'url', width:'link'},
  {key:'currency', label:'Currency', kind:'currency', width:'currency'},
  {key:'cost', label:'Source price', kind:'number', width:'number'},
  {key:'price', label:'Sale price', kind:'number', width:'number'},
  {key:'marketRate', label:'Marketplace fee (%)', kind:'number', width:'number', max:100},
  {key:'marketplaceFee', label:'Marketplace fee / unit', kind:'output', width:'number'},
  {key:'unit', label:'Profit / unit', kind:'output', width:'number'},
  {key:'roi', label:'ROI (%)', kind:'output', width:'number'},
  {key:'adRate', label:'Ad rate (%)', kind:'number', width:'number', max:100},
  {key:'notes', label:'Notes', kind:'notes', width:'wide'},
] as const;

const editableColumns=columns.filter(column=>column.kind!=='output');
const normalizeHeader=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]/g,'');
const spreadsheetValue=(values:Values,key:string)=>key==='currency'
  ? enumValue(values[key]??null,'USD')
  : values[key]??null;

function productSheetKey(row:Entry) {
  if(row.collection!=='products')return row.id;
  return JSON.stringify(editableColumns.map(column=>{
    const value=spreadsheetValue(row.values,column.key);
    return column.kind==='number'?number(value):enumValue(value).trim();
  }));
}
interface ImportPreview {name:string; rows:Entry[]; errors:string[]; scope:string;}
const errorText=(error:unknown)=>error instanceof Error?error.message:String(error);

@Component({selector:'tl-hunting-sheet',imports:[FormsModule,RouterLink,LucideAngularModule],templateUrl:'./hunting-sheet.html'})
export class HuntingSheet {
  readonly store=inject(Workspace);
  readonly columns=columns;
  readonly currencies=currencies;
  readonly query=signal('');
  readonly page=signal(1);
  readonly saving=signal(false);
  readonly spreadsheetBusy=signal(false);
  readonly preview=signal<ImportPreview|null>(null);
  readonly activePreview=computed(()=>this.preview()?.scope===this.scope()?this.preview():null);
  readonly exportCount=computed(()=>this.filtered().length);
  readonly draftGrid=viewChild<ElementRef<HTMLElement>>('draftGrid');
  private readonly drafts=signal<SheetDraft[]>([]);
  private readonly scope=computed(()=>JSON.stringify([this.store.mode(),this.store.demo(),this.store.identity()]));
  readonly changes=computed(()=>this.drafts().filter(row=>row.scope===this.scope()));
  private readonly filtered=computed(()=>{
    const query=this.query().trim().toLowerCase();
    return this.store.entries('products').filter(row=>row.values['status']!=='Archived' &&
      ['name','sku','supplierUrl','url','notes'].some(key=>enumValue(row.values[key]).toLowerCase().includes(query)))
      .sort((a,b)=>b.created.localeCompare(a.created));
  });
  readonly pageSize=25;
  readonly pages=computed(()=>Math.max(1,Math.ceil(this.filtered().length/this.pageSize)));
  readonly currentPage=computed(()=>Math.min(this.page(),this.pages()));
  readonly rows=computed(()=>{
    const edited=new Map(this.changes().map(row=>[row.id,row]));
    const offset=(this.currentPage()-1)*this.pageSize;
    return [...this.changes().filter(row=>!row.previous), ...this.filtered().slice(offset,offset+this.pageSize).map(row=>
      edited.get(row.id)??{id:row.id,scope:this.scope(),previous:row,values:row.values}
    )].map(row=>{
      const currency=enumValue(row.values['currency'])||'USD';
      return {...row,currency,isDirty:edited.has(row.id),result:profit({...row.values,quantity:1})};
    });
  });

  add() {
    const prefs=this.store.prefs();
    const id=crypto.randomUUID();
    const row:SheetDraft={id,scope:this.scope(),values:{currency:prefs.currency,status:'Draft',market:prefs.market,platform:prefs.platform}};
    this.drafts.update(drafts=>[row,...drafts]);
    requestAnimationFrame(()=>this.draftGrid()?.nativeElement.querySelector<HTMLInputElement>('[data-row="'+id+'"] [data-column="name"]')?.focus());
  }
  change(row:SheetDraft,key:string,value:Value) {
    const numeric=columns.some(column=>column.key===key&&column.kind==='number');
    const clean=typeof value==='string'
      ? value.trim()==='' ? null : numeric ? Number(value) : value
      : value;
    const values={...row.values,[key]:clean};
    if(row.previous && columns.every(column=>(values[column.key]??null)===(row.previous?.values[column.key]??null))){
      this.discard(row.id,row.scope);
      return;
    }
    const updated={...row,values,error:undefined};
    this.drafts.update(drafts=>drafts.some(draft=>draft.id===row.id&&draft.scope===row.scope)?
      drafts.map(draft=>draft.id===row.id&&draft.scope===row.scope?updated:draft):[...drafts,updated]);
  }
  discard(id:string,scope=this.scope()) {
    this.drafts.update(drafts=>drafts.filter(row=>row.id!==id||row.scope!==scope));
  }
  async save(rows:SheetDraft[]) {
    if(this.saving()||!rows.length)return;
    this.saving.set(true);
    let saved=0;
    try {
      for(const row of rows) {
        if(row.scope!==this.scope())break;
        try {
          this.validateProduct(row.values,row.previous);
          await this.store.save('products',row.values,row.previous);
          this.discard(row.id,row.scope);
          saved++;
        } catch(error) {
          const message=error && typeof error==='object' && 'message' in error?String(error.message):String(error);
          this.drafts.update(drafts=>drafts.map(draft=>draft.id===row.id&&draft.scope===row.scope?{...draft,error:message}:draft));
          this.store.notify(message,true);
        }
      }
      if(saved===rows.length)this.store.notify(saved===1?'Product saved.':saved+' products saved.');
    } finally {
      this.saving.set(false);
    }
  }
  async loadWorkbook(event:Event) {
    const input=event.target as HTMLInputElement;
    const file=input.files?.[0];
    input.value='';
    if(!file||this.spreadsheetBusy())return;
    this.preview.set(null);
    const scope=this.scope();
    this.spreadsheetBusy.set(true);
    try {
      if(!/\.xlsx$/i.test(file.name))throw new Error('Choose an Excel .xlsx workbook.');
      const table=await parseTable(file);
      const headers=table.headers.map(normalizeHeader);
      const mapping=Object.fromEntries(editableColumns.map(column=>{
        const matches=headers.flatMap((header,index)=>[normalizeHeader(column.label),normalizeHeader(column.key)].includes(header)?[index]:[]);
        if(matches.length>1)throw new Error('The workbook contains more than one '+column.label+' column.');
        return [column.key,matches[0]??-1];
      }));
      if(mapping['name']<0)throw new Error('Include a Product name column. Use the sample or exported workbook as your template.');
      const preferences=this.store.prefs();
      const errors:string[]=[];
      const rows=table.rows.flatMap((row,index)=>{
        if(row.every(value=>!value))return [];
        try {
          const values=mappedValues(row,mapping);
          if(Object.values(values).every(value=>!value))return [];
          values['name']=enumValue(values['name']).trim();
          values['currency']=enumValue(values['currency'],preferences.currency).toUpperCase();
          values['status']='Draft';
          values['market']=preferences.market;
          values['platform']=preferences.platform;
          for(const key of ['marketRate','adRate']) values[key]=enumValue(values[key]).replace(/%$/,'').trim();
          this.validateProduct(values);
          this.store.validate('products',values);
          return [createEntry('products',values)];
        } catch(error) {
          errors.push('Row '+(index+2)+' · '+errorText(error));
          return [];
        }
      });
      if(!rows.length&&!errors.length)throw new Error('Add at least one product row before importing.');
      this.preview.set({name:file.name,rows,errors,scope});
    } catch(error) {this.store.notify(error,true);}
    finally {this.spreadsheetBusy.set(false);}
  }
  async importWorkbook() {
    const preview=this.activePreview();
    if(!preview||preview.errors.length||!preview.rows.length||this.spreadsheetBusy()||this.saving())return;
    this.spreadsheetBusy.set(true);
    try {
      const saved=await this.store.importSpreadsheet(preview.rows,productSheetKey);
      this.store.notify(saved+' imported, '+(preview.rows.length-saved)+' duplicates skipped.');
      this.preview.set(null);
    } catch(error) {this.store.notify(error,true);}
    finally {this.spreadsheetBusy.set(false);}
  }
  async exportWorkbook() {
    if(this.spreadsheetBusy()||!this.exportCount())return;
    this.spreadsheetBusy.set(true);
    try {
      const data=this.filtered().map(({values})=>{
        const result=profit({...values,quantity:1});
        return columns.map(column=>{
          switch(column.key){
            case 'marketplaceFee':return result?.marketplaceFeePerUnit;
            case 'unit':return result?.unit;
            case 'roi':return result?.roi;
            default:return spreadsheetValue(values,column.key);
          }
        });
      });
      await excel('tradelens-hunting-sheet',columns.map(column=>column.label),data);
    } catch(error) {this.store.notify(error,true);}
    finally {this.spreadsheetBusy.set(false);}
  }
  private validateProduct(values:Values,previous?:Entry) {
    if(!currencies.includes(String(values['currency']??''))&&values['currency']!==previous?.values['currency'])
      throw new Error('Choose a supported currency.');
    if(values['platform']==='eBay'&&enumValue(values['name']).length>this.store.prefs().titleLimit)
      throw new Error('The product name exceeds the configured eBay title limit.');
  }
  money(value:number|null|undefined,currency:string) {
    return value==null?'—':amount(value,currency);
  }
  keyboard(event:KeyboardEvent,row:SheetDraft,column:string) {
    if(event.key!=='Enter'||event.isComposing)return;
    if(event.ctrlKey||event.metaKey) {
      event.preventDefault();
      const draft=this.changes().find(item=>item.id===row.id);
      if(draft)void this.save([draft]);
    } else if(event.target instanceof HTMLInputElement) {
      const cell=event.target.closest('tr');
      const neighbor=event.shiftKey?cell?.previousElementSibling:cell?.nextElementSibling;
      const control=neighbor?.querySelector<HTMLElement>('[data-column="'+column+'"]');
      if(control) {
        event.preventDefault();
        control.focus();
      }
    }
  }
  canLeave() {
    return !this.saving()&&(!this.drafts().length||confirm('Leave the Hunting Sheet and discard unsaved changes?'));
  }
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(event:BeforeUnloadEvent) {
    if(this.drafts().length||this.saving())event.preventDefault();
  }
}
