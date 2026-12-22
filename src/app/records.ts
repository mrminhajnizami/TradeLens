import { NgTemplateOutlet } from '@angular/common';
import { UrlInput } from './url-input';
import { normalizeHeader } from './hunting-workbook';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule } from 'lucide-angular';
import { Workspace } from './workspace';
import { Plot, type Series } from './chart';
import { amount, createEntry, dateOnly, enumValue, number, statuses, type Entry, type Value } from './model';
import { allFields, schemas } from './schema';
import { profit } from './finance';
import { defaultHuntingSheet, retainedSheetId, sheetMembership, sheetTemplate } from './sheet-config';
import { productCriteria } from './product-selection';
import { priceSeries } from './price-history';
import { importSamples } from './import-samples';
import { download, excel, mappedValues, parseTable, pdf, recordsTable, toCsv, type FileTable } from './files';

const filters = [
  ['huntingSheetId','Hunting sheet'],['market','Market'],['platform','Marketplace'],['category','Category'],['status','Status'],['client','Client or store'],['tags','Tag'],
  ['minSales','Minimum monthly sales'],['minMargin','Minimum margin (%)'],['maxDelivery','Maximum delivery days'],['minPrice','Minimum price'],
  ['maxPrice','Maximum price'],['minCost','Minimum cost'],['maxCost','Maximum cost'],['minProfit','Minimum profit'],['maxProfit','Maximum profit'],['minRoi','Minimum ROI'],
  ['minScore','Minimum score'],['maxListings','Maximum active listings'],['maxSellers','Maximum sellers'],['minFeedback','Minimum feedback'],['minWatchers','Minimum watchers'],
  ['trend','Demand trend'],['minSupplierRating','Minimum supplier rating'],['maxMoq','Maximum MOQ'],['minPriceStability','Minimum price stability'],
  ['agreement','Agreement status'],['ownership','Inventory ownership'],['model','Business model'],['risk','Risk level'],['dateFrom','Research date from'],['missing','Missing field'],
] as const;
const numericFilters:Record<string,[string,'min'|'max']> = {
  minSales:['sales','min'],minMargin:['margin','min'],maxDelivery:['delivery','max'],minPrice:['price','min'],maxPrice:['price','max'],
  minCost:['cost','min'],maxCost:['cost','max'],minProfit:['unit','min'],maxProfit:['unit','max'],minRoi:['roi','min'],
  minScore:['score','min'],maxListings:['activeListings','max'],maxSellers:['sellers','max'],minFeedback:['feedback','min'],minWatchers:['watchers','min'],
  minSupplierRating:['supplierRating','min'],maxMoq:['moq','max'],minPriceStability:['priceStability','min'],
  minCompleteness:['completeness','min'],
};
const selectionFilters=productCriteria.map(column=>{
  if(column.options)return [column.key,column.label] as const;
  const key='max_'+column.key;
  numericFilters[key]=[column.key,'max'];
  return [key,'Maximum '+column.label.toLowerCase()] as const;
});
const selectionOptions=new Map(productCriteria.flatMap(column=>column.options?[[column.key,column.options] as const]:[]));
@Component({selector:'tl-records',imports:[NgTemplateOutlet,FormsModule,RouterLink,LucideAngularModule,Plot,UrlInput],templateUrl:'./records.html'})
export class Records {
  readonly collection = input.required<string>();
  readonly store = inject(Workspace);
  readonly schema = computed(()=>schemas[this.collection()]);
  readonly advanced = signal(false);
  readonly query = signal('');
  readonly filterValues = signal<Record<string,string>>({});
  readonly presetName = signal('');
  readonly selection = signal<string[]>([]);
  readonly sort = signal({key:'updated',asc:false});
  readonly page = signal(0);
  readonly statuses = statuses;
  readonly text = enumValue;
  readonly allFields = allFields;
  readonly table = signal<FileTable|null>(null);
  readonly fileName = signal('');
  readonly importing = signal(false);
  readonly sample = computed(()=>importSamples.find(sample=>sample.collection===this.collection()));
  readonly mapping = signal<Record<string,number>>({});
  readonly importErrors = signal<string[]>([]);
  readonly columns = computed(()=>this.store.prefs().columns[this.collection()] ?? this.schema().columns);
  readonly presets = computed(()=>Object.keys(this.store.prefs().presets).filter(key=>key.startsWith(this.collection()+':')));
  readonly availableFilters = computed(()=>['products','research'].includes(this.collection()) ?
    [...filters.filter(([key])=>key!=='huntingSheetId'||this.collection()==='products'),...selectionFilters,['minCompleteness','Minimum research completeness (%)'] as const] :
    filters.filter(([key])=>['market','platform','category','status','client','tags'].includes(key) && this.fields().some(field=>field.key===key)));

  readonly productSheets=computed(()=>{
    const sheets=this.store.prefs().huntingSheets;
    const main=sheets.find(sheet=>sheet.id===defaultHuntingSheet.id)??defaultHuntingSheet;
    return [main,...sheets.filter(sheet=>sheet.id!==main.id&&sheetTemplate(sheet.template).collection==='products')];
  });
  readonly retainedSheetId=retainedSheetId;
  isUrlField(key:string){return this.fields().some(field=>field.key===key&&field.kind==='url');}
  readonly fields = computed(()=>[...new Map(allFields(this.collection()).map(field=>[field.key,field])).values()]);
  readonly source = computed(()=>{
    if(this.collection()!=='products')return this.store.entries(this.collection());
    if(this.filterValues()['huntingSheetId']===retainedSheetId)
      return this.store.entries('products').filter(row=>sheetMembership(row)===retainedSheetId);
    return this.store.productsInSheets();
  });
  readonly filtered = computed(()=>{
    const {key,asc} = this.sort();
    const query = this.query().trim().toLowerCase();
    return this.source().filter(row=>{
      if (row.values['status']==='Archived' && this.filterValues()['status']!=='Archived') return false;
      if (query && ![...Object.values(row.values),...this.columns().map(key=>this.display(row,key))].some(value=>String(value ?? '').toLowerCase().includes(query))) return false;
      return Object.entries(this.filterValues()).every(([field,value])=>!value || this.matches(row,field,value));
    }).slice().sort((a,b)=>{
      const first=this.raw(a,key),second=this.raw(b,key);
      if (first==null) return second==null?0:1;
      if (second==null) return -1;
      const result=typeof first==='number' && typeof second==='number'?first-second:String(first).localeCompare(String(second));
      return asc?result:-result;
    });
  });
  readonly pages = computed(()=>Math.max(1,Math.ceil(this.filtered().length/15)));
  readonly paged = computed(()=>this.filtered().slice(this.page()*15,this.page()*15+15));
  readonly summary = computed(()=>{
    const rows = this.filtered();
    const collection = this.collection();
    if (collection==='competitors') {
      const currency = new Set(rows.map(row=>enumValue(row.values['currency'])).filter(Boolean));
      const prices = currency.size===1 ? rows.flatMap(row=>{
        const price=number(row.values['price']);
        return row.values['currency'] && price!=null?[price+(number(row.values['shipping'])??0)]:[];
      }).sort((a,b)=>a-b) : [];
      const sellers = new Map<string,number>();
      for (const row of rows) {
        const sales=number(row.values['sales']);
        if (sales!=null) {
          const key=enumValue(row.values['sellerUrl'],enumValue(row.values['name'])).trim().toLowerCase().replace(/\/$/,'');
          sellers.set(key,(sellers.get(key)??0)+sales);
        }
      }
      const total=[...sellers.values()].reduce((sum,value)=>sum+value,0);
      const half=Math.floor(prices.length/2);
      const median=prices.length?(prices.length%2?prices[half]:(prices[half-1]+prices[half])/2):null;
      const currencyCode=[...currency][0];
      return [['Sampled sellers',String(sellers.size)],['Average delivered price',amount(prices.length?prices.reduce((a,b)=>a+b,0)/prices.length:null,currencyCode)],
        ['Median delivered price',amount(median,currencyCode)],['Delivered price range',prices.length?amount(prices[0],currencyCode)+' – '+amount(prices.at(-1)!,currencyCode):'Not evaluated'],
        ['Largest sampled sales share',total?(Math.max(...sellers.values())/total*100).toFixed(1)+'%':'Not evaluated']];
    }
    if (collection==='price-history') {
      const complete=[...priceSeries(rows,'cost').values()].filter(group=>group.length>1);
      if(complete.length!==1) return [];
      const group=complete[0], currency=group[0].row.values['currency'];
      const values=group.map(item=>item.current);
      const first=values[0];
      const change=first>0?(values.at(-1)!-first)/first*100:null;
      return [
        ['Supplier price range',amount(Math.min(...values),currency)+' – '+amount(Math.max(...values),currency)],
        ['Average supplier price',amount(values.reduce((sum,value)=>sum+value,0)/values.length,currency)],
        ['First-to-latest change',change===null?'Not evaluated':(change>0?'+':'')+change.toFixed(1)+'%'],
      ];
    }
    if (collection==='orders') {
      const waiting = new Set(['Pending','Processing','Awaiting dispatch']);
      const active = rows.filter(row=>waiting.has(enumValue(row.values['status'])));
      const due = dateOnly();
      const overdue = active.filter(row=>row.values['due'] && String(row.values['due']) < due).length;
      return [['Open orders',String(active.length)],['Past dispatch deadline',String(overdue)],
        ['Delivered',String(rows.filter(row=>row.values['status']==='Delivered').length)]];
    }
    if (collection==='inventory') {
      const units=rows.reduce((acc,row)=>acc+(this.store.stock(row.id)?.available??0),0);
      const low=rows.filter(row=>(this.store.stock(row.id)?.available??0)<=(number(row.values['reorder'])??0)).length;
      return [['Available units',String(units)],['At or below reorder level',String(low)]];
    }
    if (collection==='tasks') {
      return [['Due today',String(rows.filter(row=>row.values['due']===dateOnly()&&row.values['status']!=='Completed').length)],
        ['Overdue',String(rows.filter(row=>row.values['due'] && String(row.values['due'])<dateOnly() && row.values['status']!=='Completed').length)],
        ['Completed',String(rows.filter(row=>row.values['status']==='Completed').length)]];
    }
    return [];
  });
  readonly chart = computed(()=>{
    const collection = this.collection();
    const rows = this.filtered().filter(row=> row.values['date'] || collection==='competitors').slice(0,20);
    const series:Series[] = [];
    const labels:string[] = [];
    if (!rows.length || !['price-history','competitors','account-health','advertising','expenses'].includes(collection)) return null;
    if(collection==='price-history' && new Set(rows.map(row=>JSON.stringify([row.values['product'],row.values['supplier'],row.values['market']]))).size!==1) return null;
    const ordered = collection==='competitors'?rows:rows.slice().sort((a,b)=>String(a.values['date']).localeCompare(String(b.values['date'])));
    const monetary = ['price-history','expenses'].includes(collection);
    const currency = new Set(ordered.map(row=>row.values['currency']));
    if (monetary && (currency.size!==1 || !ordered[0].values['currency'])) return null;
    const keys = collection==='price-history' ? [['price','Selling price','#0d9488'],['cost','Supplier price','#8097c0']] :
      collection==='account-health' ? [['feedback','Positive feedback (%)','#0d9488'],['defect','Defect rate (%)','#dc664f']] :
      collection==='advertising' ? [['clicks','Clicks','#0d9488'],['conversions','Conversions','#8097c0']] :
      collection==='expenses' ? [['amount','Expenses','#0d9488']] : [['sales','Recent sampled sales','#0d9488']];
    const complete = ordered.filter(row=>keys.every(([key])=>number(row.values[key])!=null));
    if(!complete.length) return null;
    labels.push(...complete.map(row=>collection==='competitors'?enumValue(row.values['name']):enumValue(row.values['date'])));
    for (const [key,label,color] of keys) series.push({label,data:complete.map(row=>number(row.values[key])!),color});
    return {labels,series,title:keys.map(key=>key[1]).join(' and '),kind:collection==='competitors'||collection==='expenses'?'bar' as const:'line' as const,
      summary:series.map(item=>item.label+': '+item.data.map((value,index)=>labels[index]+' '+value).join(', ')).join('. ')};
  });
  private active = '';

  constructor() {
    effect(()=>{
      const collection = this.collection();
      if (collection===this.active) return;
      this.active=collection;
      this.reset();
      this.selection.set([]);this.table.set(null);this.advanced.set(false);this.importErrors.set([]);
    });
    effect(()=>{
      if(this.collection()!=='products')return;
      const selectedSheet=this.filterValues()['huntingSheetId'];
      if(this.store.ready()&&selectedSheet&&selectedSheet!==retainedSheetId&&
        !this.productSheets().some(sheet=>sheet.id===selectedSheet))this.update('huntingSheetId','');
      const available=new Set(this.source().map(row=>row.id));
      const selected=this.selection();
      const remaining=selected.filter(id=>available.has(id));
      if(remaining.length!==selected.length)this.selection.set(remaining);
      if(this.page()>=this.pages())this.page.set(this.pages()-1);
    });
  }
  private matches(row:Entry,key:string,value:string) {
    if (key in numericFilters) {
      const [field,range]=numericFilters[key];
      const actual=number(this.raw(row,field));
      return actual!=null && (range==='min'?actual>=Number(value):actual<=Number(value));
    }
    if(key==='huntingSheetId') return sheetMembership(row)===value;
    if(key==='product' || key==='supplier') return row.values[key]===value;
    if(selectionOptions.has(key))return row.values[key]===value;
    if(key==='missing') return row.values[value]==null || row.values[value]==='';
    if(key==='dateFrom') return enumValue(row.values['date'],row.created.slice(0,10))>=value;
    return enumValue(this.raw(row,key),key==='status'?'Draft':'').toLowerCase().includes(value.toLowerCase()) ||
      this.display(row,key).toLowerCase().includes(value.toLowerCase());
  }
  private raw(row:Entry,key:string):Value|undefined {
    if(key==='status'&&['products','research'].includes(row.collection))return this.store.effectiveStatus(row);
    if (key==='created'||key==='updated') return row[key];
    if (key==='available'||key==='reserved') return this.store.stock(row.id)?.[key];
    if (key==='score'){
      const result=this.store.assessResearch(row.values,row.id).quality;
      return result.coverage>=100?result.value:null;
    }
    if(key==='completeness')return this.store.assessResearch(row.values,row.id).completeness;
    if (key==='unit'||key==='margin'||key==='roi') return profit(row.values)?.[key];
    return row.values[key];
  }
  display(row:Entry,key:string) {
    const value=this.raw(row,key);
    const field=this.fields().find(item=>item.key===key);
    if (field?.relation && value) return enumValue(this.store.entries(field.relation).find(item=>item.id===value)?.values['name'],'Unavailable record');
    if (['cost','price','amount','spend','revenue','unit','investment'].includes(key)) return amount(number(value),row.values['currency']);
    if (key==='created'||key==='updated') return String(value).slice(0,10);
    if (value===true) return 'Yes';
    if (value===false) return 'No';
    return enumValue(value,'Not provided');
  }
  label(key:string) {return this.fields().find(field=>field.key===key)?.label ?? key[0].toUpperCase()+key.slice(1);}
  filterLabel(key:string) {return filters.find(([name])=>name===key)?.[1] ?? key;}
  isNumeric(key:string) {return key in numericFilters;}
  filterOptions(key:string) {return selectionOptions.get(key);}
  update(key:string,value:string) {this.filterValues.update(filters=>({...filters,[key]:value}));this.page.set(0);}
  reset() {this.query.set('');this.filterValues.set({});this.page.set(0);this.sort.set({key:'updated',asc:false});}
  step(direction:number) {this.page.update(page=>page+direction);}
  setSort(key:string) {this.sort.update(sort=>({key,asc:sort.key===key?!sort.asc:true}));this.page.set(0);}
  toggle(id:string) {this.selection.update(ids=>ids.includes(id)?ids.filter(item=>item!==id):[...ids,id]);}
  allSelected() {return this.paged().length>0 && this.paged().every(row=>this.selection().includes(row.id));}
  togglePage() {
    const ids=this.paged().map(row=>row.id);
    this.selection.update(selected=>this.allSelected()?selected.filter(id=>!ids.includes(id)):[...new Set([...selected,...ids])]);
  }
  async favorite(row:Entry) {
    try {await this.store.save(row.collection,{...row.values,favorite:!row.values['favorite']},row);}
    catch(error) {this.store.notify(error,true);}
  }
  async bulk(status:string) {
    if (!status) return;
    let changed=0;
    const failures:string[]=[];
    for (const row of this.source().filter(row=>this.selection().includes(row.id))) {
      try {await this.store.save(row.collection,{...row.values,status,beforeArchive:status==='Archived'?row.values['status']:row.values['beforeArchive']??null},row);changed++;}
      catch(error) {failures.push(String(error));}
    }
    this.store.notify(changed+' updated.'+(failures.length?' '+failures.length+' failed. '+failures[0]:''),!!failures.length);
    this.selection.set([]);
  }
  async toggleColumn(key:string) {
    const columns = this.columns().includes(key)?this.columns().filter(item=>item!==key):[...this.columns(),key];
    await this.store.settings({columns:{...this.store.prefs().columns,[this.collection()]:columns}}).catch(error=>this.store.notify(error,true));
  }
  async savePreset() {
    const name=this.presetName().trim();
    if (!name) return;
    await this.store.settings({presets:{...this.store.prefs().presets,[this.collection()+':'+name]:{...this.filterValues(),_query:this.query()}}})
      .then(()=>{this.store.notify('Filter preset saved.');this.presetName.set('');}).catch(error=>this.store.notify(error,true));
  }
  usePreset(key:string) {
    if(!key)return;
    const {_query,...values}=this.store.prefs().presets[key] ?? {};
    this.query.set(_query??'');this.filterValues.set(values);this.page.set(0);
  }
  async export(format:'csv'|'excel'|'pdf') {
    const rows=this.selection().length?this.source().filter(row=>this.selection().includes(row.id)):this.filtered();
    const columns=this.columns();
    const headers=columns.map(key=>this.label(key));
    const data=rows.map(row=>columns.map(key=>this.display(row,key)));
    try {
      if(format==='csv') download(this.collection()+'.csv',toCsv(headers,data),'text/csv;charset=utf-8');
      if(format==='excel') await excel(this.collection(),headers,data,[(this.store.demo()?'Demo data · ': '')+new Date().toISOString()]);
      if(format==='pdf') await pdf(this.schema().title,headers,data,[(this.store.demo()?'Demo data · ': '')+new Date().toISOString(),JSON.stringify(this.filterValues())]);
    } catch(error){this.store.notify(error,true);}
  }
  template() {
    const cols=this.fields().map(field=>field.key);
    download(this.collection()+'-template.csv',toCsv(cols,[]),'text/csv;charset=utf-8');
  }
  async loadFile(event:Event) {
    const input=event.target as HTMLInputElement;
    const file=input.files?.[0];
    if(!file)return;
    try {
      const table=await parseTable(file);
      this.mapping.set(Object.fromEntries(this.fields().map(field=>[field.key,table.headers.findIndex(header=>[normalizeHeader(field.key),normalizeHeader(field.label),...(field.key==='name'?['productname','itemname','producttitle','suppliername','competitorname']:[])].includes(normalizeHeader(header)))])));
      this.fileName.set(file.name);
      this.table.set(table);this.importErrors.set([]);
    } catch(error){this.store.notify(error,true);}
    finally {input.value='';}
  }
  map(key:string,index:string) {this.mapping.update(current=>({...current,[key]:Number(index)}));}
  async importData() {
    const table=this.table();
    if(!table || this.importing())return;
    if((this.mapping()['name']??-1)<0){this.importErrors.set(['Map the Name column to continue.']);return;}
    const errors:string[]=[];
    const rows=table.rows.flatMap((entry,index)=>{
      try {
        const values=mappedValues(entry,this.mapping());
        for(const field of this.fields()) {
          if (field.relation && values[field.key]) {
            const linked = this.store.entries(field.relation).filter(row=>row.id===values[field.key] || enumValue(row.values['name']).toLowerCase()===enumValue(values[field.key]).toLowerCase());
            if(linked.length!==1) throw new Error('Cannot uniquely match '+field.label+'.');
            values[field.key]=linked[0].id;
          }
          if(field.kind==='check' && values[field.key]) values[field.key]=['yes','true','1'].includes(String(values[field.key]).toLowerCase());
        }
        this.store.validate(this.collection(),values);
        return [createEntry(this.collection(),values)];
      } catch(error) {errors.push('Row '+(index+2)+': '+String(error));return [];}
    });
    this.importErrors.set(errors);
    if(errors.length) return;
    this.importing.set(true);
    try {
      const total=await this.store.importSpreadsheet(rows);
      this.store.notify(total+' imported, '+(rows.length-total)+' duplicates skipped.');
      this.table.set(null);
    } catch(error){this.store.notify(error,true);}
    finally { this.importing.set(false); }
  }
  numberText(value:number) {return value.toFixed(2);}
}
