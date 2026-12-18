import { Component, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { number, amount, createEntry, currencies, currencyFor, enumValue, type Entry, type Value, type Values } from './model';
import { costsReviewed } from './decision';
import { profit } from './finance';
import { download, toCsv } from './files';
import { classifyFee, columnValue, emptyCell, exportHuntingFile, normalizeHeader, readHuntingWorkbook, suggestColumn, workbookProductName, worksheetMarket, type IncomingTab } from './hunting-workbook';
import { currencyIn, customKinds, defaultHuntingSheet, examplePreset, makeSheet, parseSheetValue, sheetTemplate, sheetTemplates, templateColumns,
  type HuntingConfig, type SheetColumn, type SheetKind, type SheetPreset } from './sheet-config';
import { UrlInput } from './url-input';
import { Workspace } from './workspace';

interface SheetDraft {id:string; scope:string; previous?:Entry; values:Values; error?:string;}
type FeeUnit=''|'amount'|'percent';
interface ImportGridRow {line:number; values:Values; error?:string; fee?:Value;}
interface ImportState {name:string; tabs:IncomingTab[]; tab:number; header:number; mapping:string[]; scope:string;}
const errorText=(error:unknown)=>error && typeof error==='object'&&'message' in error?String(error.message):String(error);
const hasValue=(value:Value|undefined)=>value!==null&&value!==undefined&&value!=='';
const membershipKey='huntingSheetId';
const membership=(row:Entry)=>String(row.values[membershipKey]??(row.collection==='products'?'main':''));
const defaultsKey=(sheet:string,key:string)=>'sheetDefault_'+sheet+'_'+key;
const fieldsForImport=(columns:SheetColumn[])=>columns.filter(column=>column.kind!=='output');

@Component({selector:'tl-hunting-sheet',imports:[FormsModule,RouterLink,LucideAngularModule,UrlInput],templateUrl:'./hunting-sheet.html'})
export class HuntingSheet {
  readonly store=inject(Workspace);
  readonly templates=sheetTemplates;
  readonly types=customKinds;
  readonly symbols=['+','-','*','/'] as const;
  readonly query=signal('');
  readonly page=signal(1);
  readonly saving=signal(false);
  readonly spreadsheetBusy=signal(false);
  readonly panel=signal<'sheets'|'columns'|'defaults'|'filters'|'bulk'|'export'|''>('');
  readonly selected=signal<string[]>([]);
  readonly editing=signal<HuntingConfig|null>(null);
  readonly templateChoice=signal('ebay');
  readonly sheetName=signal('');
  readonly showArchived=signal(false);
  readonly selectedDefaultMode=signal('future');
  readonly defaultKey=signal('');
  readonly defaultValue=signal<Value>(null);
  readonly bulkKey=signal('');
  readonly destination=signal('');
  readonly destinations=computed(()=>this.sheetList().filter(sheet=>!sheet.archived&&sheet.id!==this.sheet().id&&
    sheetTemplate(sheet.template).collection===this.collection()));
  readonly bulkValue=signal<Value>(null);
  readonly bulkColumn=computed(()=>this.editableColumns().find(column=>column.key===this.bulkKey()));
  readonly filterKey=signal('name');
  readonly filterValue=signal('');
  readonly presetName=signal('');
  readonly presetChoice=signal('');
  readonly presets=computed(()=>[examplePreset,...this.store.prefs().huntingPresets]);
  readonly presetDetail=computed(()=>this.presets().find(item=>item.id===this.presetChoice()));
  readonly presetSource=signal('');
  readonly presetVerified=signal('');
  readonly mappingName=signal('');
  readonly rawImport=signal<ImportState|null>(null);
  readonly feeUnit=signal<FeeUnit>('');
  readonly nameFromLinks=signal(false);
  readonly temporaryNames=signal(false);
  readonly batchTabs=signal<number[]>([]);
  readonly batchPreview=computed(()=>{
    const state=this.activeImport();
    if(!state)return [];
    return this.batchTabs().flatMap(index=>{
      const tab=state.tabs[index];
      if(!tab)return [];
      const sheet=makeSheet(this.sheet().template,'batch-'+index,tab.name);
      if(this.applyImportDefaults())sheet.defaults={...this.sheet().defaults};
      const {header}=this.bestHeading(tab);
      const mapping=this.detectMapping(tab,header);
      const preview=this.previewRows({...state,tab:index,header,mapping},sheet,false);
      const unique=[...new Map(preview.valid.map(row=>[JSON.stringify(row.values),row])).values()];
      return [{index,sheet,preview,unique,mapping}];
    });
  });
  readonly importCurrency=signal('');
  readonly currencies=currencies;
  readonly applyImportDefaults=signal(false);
  readonly fixes=signal<Record<string,Value>>({});
  readonly exportFormat=signal('xlsx');
  readonly exportScope=signal('filtered');
  readonly exportFields=signal('visible');
  readonly draftGrid=viewChild<ElementRef<HTMLElement>>('draftGrid');

  readonly sheetList=computed(()=>{
    const saved=this.store.prefs().huntingSheets;
    return saved.some(sheet=>sheet.id==='main')?saved:[defaultHuntingSheet,...saved];
  });
  readonly sheet=computed(()=>this.sheetList().find(item=>item.id===this.store.prefs().huntingActive&&!item.archived)??this.sheetList()[0]);
  readonly collection=computed(()=>sheetTemplate(this.sheet().template).collection);
  readonly allColumns=computed(()=>{
    const columns=this.sheet().columns;
    return [...columns,...templateColumns(this.sheet().template).filter(column=>
      ['targetMargin','targetPrice','minimumProfitPrice','costingReviewed','sales','last30','soldListings'].includes(column.key)&&!columns.some(current=>current.key===column.key)
    ).map(column=>({...column,hidden:true}))];
  });
  readonly columns=computed(()=>[
    ...this.allColumns().filter(column=>!column.hidden&&column.pinned),
    ...this.allColumns().filter(column=>!column.hidden&&!column.pinned),
  ]);
  readonly defaultColumn=computed(()=>this.editableColumns().find(column=>column.key===this.defaultKey()));
  readonly editableColumns=computed(()=>fieldsForImport(this.allColumns()));
  readonly scope=computed(()=>JSON.stringify([this.store.mode(),this.store.demo(),this.store.identity(),this.sheet().id]));
  readonly draftItems=signal<SheetDraft[]>([]);
  readonly changes=computed(()=>this.draftItems().filter(row=>row.scope===this.scope()));
  readonly previousDrafts=signal<SheetDraft[]|null>(null);
  readonly source=computed(()=>{
    const id=this.sheet().id;
    return this.store.entries(this.collection()).filter(row=>membership(row)===id&&row.values['status']!=='Archived');
  });
  readonly filtered=computed(()=>{
    const query=this.query().trim().toLowerCase(), {filter,sort}=this.sheet(), columns=this.allColumns();
    const includes=(value:unknown,needle:string)=>String(value??'').toLowerCase().includes(needle.toLowerCase());
    const entries=this.source().filter(row=>
      (!query||columns.some(column=>includes(row.values[column.key],query)))&&(!filter?.value||includes(row.values[filter.key],filter.value)));
    if(!sort)return entries.sort((a,b)=>b.created.localeCompare(a.created));
    return entries.sort((a,b)=>{
      const left=a.values[sort.key], right=b.values[sort.key];
      const order=typeof left==='number'&&typeof right==='number'?left-right:String(left??'').localeCompare(String(right??''),undefined,{numeric:true});
      return sort.descending?-order:order;
    });
  });
  readonly exportCount=computed(()=>this.filtered().length);
  readonly pages=computed(()=>Math.max(1,Math.ceil((this.activeImport()?this.importPreview().grid.length:this.filtered().length)/25)));
  readonly currentPage=computed(()=>Math.min(this.page(),this.pages()));
  readonly rows=computed(()=>{
    const edited=new Map(this.changes().map(row=>[row.id,row]));
    const offset=(this.currentPage()-1)*25;
    return [...this.changes().filter(row=>!row.previous),...this.filtered().slice(offset,offset+25).map(row=>
      edited.get(row.id)??{id:row.id,scope:this.scope(),previous:row,values:row.values}
    )].map(row=>({...row,currency:enumValue(row.values['currency'],'USD'),isDirty:edited.has(row.id),result:profit({...row.values,quantity:1})}));
  });
  readonly activeImport=computed(()=>this.rawImport()?.scope===this.scope()?this.rawImport():null);
  readonly headers=computed(()=>this.activeImport()?.tabs[this.activeImport()!.tab]?.rows[this.activeImport()!.header]??[]);
  readonly importGrid=computed(()=>this.importPreview().grid.slice((this.currentPage()-1)*25,this.currentPage()*25));
  readonly importPreview=computed(()=>this.previewRows(this.activeImport(),this.sheet(),true));
  private previewRows(state:ImportState|null,sheet:HuntingConfig,manual:boolean){
    if(!state)return {valid:[],errors:[],warnings:[],grid:[],inferredFee:false};
    const fixes=manual?this.fixes():{};
    const derive=manual?this.nameFromLinks():state.mapping.some(key=>['supplierUrl','url','competitorUrl'].includes(key));
    const columns=this.editableColumns(), missing=columns.filter(column=>column.required&&!state.mapping.includes(column.key)&&!(column.key==='name'&&(derive||this.temporaryNames()))&&
      !(this.applyImportDefaults()&&hasValue(sheet.defaults[column.key])));
    const grid:ImportGridRow[]=[];
    let inferredFee=false;
    const valid:Entry[]=[], errors:{line:number; message:string; name:string}[]=[], warnings:string[]=[];
    if(missing.length)return {valid,errors:[{line:0,message:'Map '+missing.map(column=>column.label).join(', ')+' before importing.',name:''}],warnings,grid,inferredFee};
    const tab=state.tabs[state.tab];
    const priceColumn=state.mapping.indexOf('price');
    const productFields=['name','supplierUrl','url','competitorUrl','cost','price'];
    const hasProductFields=state.mapping.some(key=>productFields.includes(key));
    tab.rows.slice(state.header+1).forEach((row,index)=>{
      const mapped=Object.fromEntries(state.mapping.flatMap((key,position)=>key&&row[position]?[[key,row[position]]]:[]));
      const fields=hasProductFields?productFields:Object.keys(mapped);
      if(!fields.some(key=>{const cell=mapped[key];return cell&&(cell.link||!cell.formula&&hasValue(cell.value));}))return;
      const line=index+state.header+2;
      const values=this.newValues(this.applyImportDefaults(),sheet);
      const gridRow:ImportGridRow={line,values};
      grid.push(gridRow);
      const detectedCurrencies=new Set<string>();
      const deriveName=derive&&!hasValue(mapped['name']?.value);
      try {
        const market=worksheetMarket(tab.name);
        if(market&&!mapped['market']?.value)values['market']=market;
        const currency=manual?this.importCurrency():currencyFor[market];
        if(currency){
          values['currency']=currency;
          delete values[defaultsKey(sheet.id,'currency')];
        }
        if(deriveName){
          const title=workbookProductName(mapped);
          if(title){
            const limit=values['platform']==='eBay'?this.store.prefs().titleLimit:title.length;
            values['name']=title.slice(0,limit).trim();
            if(title.length>limit)values['sourceTitle']=title;
          }
        }
        for(const [position,target] of state.mapping.entries()){
          if(!target)continue;
          const cell=row[position]??emptyCell;
          const replacement=fixes[line+':'+target];
          if(!hasValue(replacement)&&!hasValue(cell.value)&&!cell.link)continue;
          let key=target;
          if(target==='ambiguousFee'){
            const unit=this.feeUnit()||classifyFee(cell,priceColumn,line);
            if(!unit){
              gridRow.fee=cell.value;
              continue;
            }
            if(!this.feeUnit()&&!classifyFee(cell)&&unit==='amount')inferredFee=true;
            key=unit==='percent'?'marketRate':'marketplaceAmount';
          }
          const column=columns.find(item=>item.key===key);
          if(!column)continue;
          if(column.kind==='currency'&&!['importedProfit'].includes(key)){
            const detected=hasValue(replacement)?currencyIn(String(replacement)):cell.currency??currencyIn(String(cell.value??''));
            if(detected)detectedCurrencies.add(detected);
          }
          if(hasValue(replacement)||cell.value!==null||cell.link){
            const raw=replacement??columnValue(cell,column);
            // Some worksheets use a link column for either a URL or the product title.
            if(deriveName&&values['name']&&key==='supplierUrl'&&!hasValue(replacement)&&!cell.link&&
              typeof raw==='string'&&!/^(?:[a-z]+:\/\/|www\.)/i.test(raw))continue;
            values[key]=parseSheetValue(column,raw);
            delete values[defaultsKey(sheet.id,key)];
          }
        }
        for(const column of columns.filter(item=>fixes[line+':'+item.key]!==undefined)){
          values[column.key]=parseSheetValue(column,fixes[line+':'+column.key]);
          delete values[defaultsKey(sheet.id,column.key)];
        }
        const explicitCurrency=state.mapping.some((key,position)=>key==='currency'&&hasValue(row[position]?.value))||hasValue(fixes[line+':currency']);
        if(detectedCurrencies.size>1||explicitCurrency&&detectedCurrencies.size&&!detectedCurrencies.has(String(values['currency'])))
          throw new Error('Currency symbols or codes conflict. Use the same currency for every amount in this row.');
        if(!explicitCurrency&&detectedCurrencies.size){
          values['currency']=[...detectedCurrencies][0];
          delete values[defaultsKey(sheet.id,'currency')];
        }
        const cost=number(values['cost']);
        const delivered=number(values['deliveredCost']);
        const afterTax=number(values['landedWithTax']);
        if(cost!==null&&delivered!==null&&delivered>=cost){
          if(!hasValue(mapped['shipping']?.value))values['shipping']=delivered-cost;
          if(afterTax!==null&&afterTax>=delivered&&!hasValue(mapped['tax']?.value))values['tax']=afterTax-delivered;
        }
        if(gridRow.fee!==undefined)throw new Error('Choose whether Marketplace fee is a percentage or a currency amount.');
        if(!hasValue(values['name'])&&this.temporaryNames()){
          values['name']='Unidentified item · '+tab.name+' · row '+line;
          values['status']='Draft';
        }
        this.validate(values);
        const result=profit({...values,quantity:1});
        if(result){
          const notes:string[]=[];
          const currency=String(values['currency']??'USD');
          const importedProfit=values['importedProfit'], importedRoi=values['importedRoi'];
          if(typeof importedProfit==='number'&&Math.abs(importedProfit-result.unit)>.015)
            notes.push('Profit '+amount(importedProfit,currency)+' in the workbook, '+amount(result.unit,currency)+' in TradeLens.');
          if(typeof importedRoi==='number'&&result.roi!==null&&Math.abs(importedRoi-result.roi)>.015)
            notes.push('ROI '+importedRoi.toFixed(2)+'% in the workbook, '+result.roi.toFixed(2)+'% in TradeLens.');
          const importedMargin=values['importedMargin'];
          if(typeof importedMargin==='number'&&result.margin!==null&&Math.abs(importedMargin-result.margin)>.015)
            notes.push('Margin '+importedMargin.toFixed(2)+'% in the workbook, '+result.margin.toFixed(2)+'% in TradeLens.');
          if(notes.length)warnings.push('Row '+line+' · '+values['name']+' has a different profit or ROI estimate. '+notes.join(' '));
        }
        valid.push(createEntry(this.collection(),values));
      } catch(error) {
        gridRow.error=errorText(error);
        errors.push({line,message:gridRow.error,name:enumValue(values['name'])});
      }
    });
    return {valid,errors,warnings,grid,inferredFee};
  }

  columnWidth(column:SheetColumn) {
    return Math.min(500,Math.max(80,column.width??(column.kind==='url'||column.key==='name'||column.kind==='notes'?160:105)));
  }
  tableWidth() {return 146+this.columns().reduce((width,column)=>width+this.columnWidth(column),0);}
  pinOffset(index:number){return this.columns().slice(0,index).filter(column=>column.pinned).reduce((width,column)=>width+this.columnWidth(column),0);}
  inputType(column:SheetColumn){
    return ['number','percentage','currency'].includes(column.kind)?'number':column.kind==='date'?'date':'text';
  }
  setOptions(index:number,raw:string){this.editColumn(index,'options',raw.split(',').map(option=>option.trim()).filter(Boolean));}
  mappingLabel(key:string){return key==='ambiguousFee'?'Marketplace fee':this.allColumns().find(column=>column.key===key)?.label??key;}
  importedMetric(column:SheetColumn,row:ImportGridRow) {
    if(column.key==='marketplaceFee'&&row.fee!==undefined)return row.fee+' (choose unit)';
    return this.displayMetric(column,row.values,row.error?null:profit({...row.values,quantity:1}),enumValue(row.values['currency'],'USD'));
  }
  importedValue(column:SheetColumn,row:ImportGridRow) {
    const value=row.values[column.key];
    if(value===null||value===undefined||value==='')return '—';
    if(column.kind==='currency'&&typeof value==='number')return amount(value,enumValue(row.values['currency'],'USD'));
    if(column.kind==='percentage'&&typeof value==='number')return value+'%';
    if(typeof value==='boolean')return value?'Yes':'No';
    return String(value);
  }
  cancelImport() {
    this.rawImport.set(null);
    this.batchTabs.set([]);
    this.temporaryNames.set(false);
    this.page.set(1);
  }
  sourceValue(line:number,key:string){
    const state=this.activeImport();
    return state?.tabs[state.tab].rows[line-1]?.[state.mapping.indexOf(key)]?.value??'';
  }
  async persistSheet(sheet:HuntingConfig,activate=false){
    try {
      await this.store.settings(current=>({
        huntingSheets:[...current.huntingSheets.filter(item=>item.id!==sheet.id),sheet],
        ...(activate?{huntingActive:sheet.id}:{}),
      }));
    } catch(error){this.store.notify(error,true);throw error;}
  }
  async selectSheet(id:string) {
    if(this.saving()||this.spreadsheetBusy())return;
    await this.store.settings({huntingActive:id}).catch(error=>this.store.notify(error,true));
    this.page.set(1);this.query.set('');this.selected.set([]);this.editing.set(null);this.panel.set('');
  }
  async createSheet(duplicate=false,includeRecords=false) {
    const name=this.sheetName().trim();
    if(!name){this.store.notify('Enter a sheet name.',true);return;}
    const id=crypto.randomUUID();
    const sheet=duplicate?{...structuredClone(this.sheet()),id,name}:makeSheet(this.templateChoice(),id,name);
    const records=includeRecords?this.source().map(row=>this.transferRecord(row,id,true)):[];
    const operation=await this.updateSheets(current=>({
      huntingSheets:[...current.huntingSheets,{...sheet,archived:false}],huntingActive:id,
    }),records);
    if(operation){this.sheetName.set('');await this.selectSheet(id);}
  }
  private transferRecord(row:Entry,sheetId:string,copy:boolean) {
    const previousPrefix='sheetDefault_'+membership(row)+'_';
    const values:Values={...row.values,[membershipKey]:sheetId};
    for(const key of Object.keys(values).filter(key=>key.startsWith(previousPrefix))){
      // Transferred values become explicit so another sheet cannot silently change them.
      delete values[key];
    }
    return copy?createEntry(row.collection,values):{...row,values};
  }
  async transferRows(copy:boolean) {
    const target=this.destinations().find(sheet=>sheet.id===this.destination());
    if(!target||!this.selected().length||this.changes().length)return;
    const rows=this.source().filter(row=>this.selected().includes(row.id)).map(row=>this.transferRecord(row,target.id,copy));
    if(rows.length&&await this.updateSheets(undefined,rows)){
      this.selected.set([]);
      this.store.notify(rows.length+(copy?' copied to ':' moved to ')+target.name+'.');
    }
  }
  async deleteSheet() {
    const sheet=this.sheet();
    if(sheet.id==='main'||this.changes().length||!confirm('Delete '+sheet.name+'? Its records will be kept in the Product Database or their original record module.'))return;
    if(await this.updateSheets(current=>({huntingSheets:current.huntingSheets.filter(item=>item.id!==sheet.id),huntingActive:'main'})))await this.selectSheet('main');
  }
  private async updateSheets(settings:Parameters<Workspace['settings']>[0]|undefined,rows:Entry[]=[]){
    if(this.saving())return false;
    this.saving.set(true);
    try {await this.store.updateHuntingSheet(settings,rows);return true;}
    catch(error){this.store.notify(error,true);return false;}
    finally{this.saving.set(false);}

  }
  async renameSheet(){
    const name=this.sheetName().trim();
    if(!name)return;
    try {await this.persistSheet({...this.sheet(),name});this.sheetName.set('');}catch{}
  }
  async archiveSheet(sheet:HuntingConfig) {
    if(sheet.id==='main')return;
    try {
      await this.persistSheet({...sheet,archived:!sheet.archived});
      if(sheet.id===this.store.prefs().huntingActive)await this.selectSheet('main');
    } catch {}
  }
  togglePanel(panel:ReturnType<typeof this.panel>) {
    if(this.panel()===panel){this.panel.set('');return;}
    if(panel==='columns')this.editing.set(structuredClone({...this.sheet(),columns:this.allColumns()}));
    if(panel==='filters'){this.filterKey.set(this.sheet().filter?.key??'name');this.filterValue.set(this.sheet().filter?.value??'');}
    this.panel.set(panel);
  }
  editColumn(index:number,key:keyof SheetColumn,value:unknown) {
    this.editing.update(state=>state&&{...state,columns:state.columns.map((column,i)=>i===index?{...column,[key]:value}:column)});
  }
  editFormula(index:number,key:'left'|'right'|'operator',value:string) {
    const column=this.editing()?.columns[index];
    if(column?.formula)this.editColumn(index,'formula',{...column.formula,[key]:value});
  }
  moveColumn(index:number,direction:number) {
    this.editing.update(state=>{
      if(!state||!state.columns[index+direction])return state;
      const columns=[...state.columns];
      [columns[index],columns[index+direction]]=[columns[index+direction],columns[index]];
      return {...state,columns};
    });
  }
  addCustom(label:string,kind:SheetKind) {
    if(!label.trim())return;
    const column:SheetColumn={key:'custom_'+crypto.randomUUID(),label:label.trim(),kind,
      ...(kind==='output'?{formula:{left:'price',operator:'-',right:'cost'} as const}:{})};
    this.editing.update(sheet=>sheet&&{...sheet,columns:[...sheet.columns,column]});
    return column;
  }
  async saveColumns(restore=false) {
    const edited=this.editing();
    if(!edited)return;
    const original=templateColumns(edited.template);
    const columns=restore?[...original,...edited.columns.filter(column=>column.key.startsWith('custom_')).map(column=>({...column,hidden:true}))]:edited.columns;
    const labels=columns.map(column=>normalizeHeader(column.label));
    if(labels.some(label=>!label)||new Set(labels).size!==labels.length){this.store.notify('Use a distinct, non-empty label for each column.',true);return;}
    try {await this.persistSheet({...edited,columns});this.panel.set('');}catch{}
  }
  chooseDefault(key:string) {
    this.defaultKey.set(key);
    this.defaultValue.set(this.sheet().defaults[key]??null);
    this.selectedDefaultMode.set(['marketRate','adRate'].includes(key)?'matching':'future');
  }
  newValues(includeDefaults=true,sheet=this.sheet()):Values {
    const prefs=this.store.prefs(), template=sheetTemplate(sheet.template);
    const values:Values={[membershipKey]:sheet.id,currency:prefs.currency,market:prefs.market,platform:template.platform??prefs.platform,targetMargin:prefs.targetMargin,status:template.filter?.key==='status'?template.filter.value:'Draft'};
    if(includeDefaults)for(const [key,value] of Object.entries(sheet.defaults)){
      if(!hasValue(value))continue;
      values[key]=value;
      values[defaultsKey(sheet.id,key)]=JSON.stringify(value);
    }
    return values;
  }
  async saveDefault() {
    const sheet=this.sheet(), key=this.defaultKey(), column=this.editableColumns().find(item=>item.key===key);
    if(!column)return;
    try {
      const value=parseSheetValue(column,this.defaultValue());
      const previous=sheet.defaults[key];
      const mode=this.selectedDefaultMode();
      const marker=defaultsKey(sheet.id,key);
      const targets=this.source().filter(row=>mode==='all'||(mode==='selected'&&this.selected().includes(row.id))||
        (mode==='matching'&&(row.values[marker]===JSON.stringify(row.values[key])&&
          (!hasValue(previous)||row.values[key]===previous)||!hasValue(previous)&&!hasValue(row.values[key]))));
      if(targets.length&&mode!=='matching'&&!confirm('Apply this default to '+targets.length+' saved records?'))return;
      const rows=targets.map(entry=>({...entry,values:{...entry.values,[key]:value,[marker]:JSON.stringify(value)}}));
      if(await this.updateSheets(current=>({
        huntingSheets:[...current.huntingSheets.filter(item=>item.id!==sheet.id),{...sheet,defaults:{...sheet.defaults,[key]:value}}],
      }),rows)){
        const ids=new Set(rows.map(row=>row.id));
        this.draftItems.update(drafts=>drafts.map(draft=>{
          if(draft.scope!==this.scope())return draft;
          const inherited=!draft.previous||ids.has(draft.id);
          if(!inherited||hasValue(draft.values[key])&&draft.values[marker]!==JSON.stringify(draft.values[key]))return draft;
          const previous=draft.previous&&this.source().find(row=>row.id===draft.id);
          return {...draft,previous,values:{...draft.values,[key]:value,[marker]:JSON.stringify(value)}};
        }));
        this.store.notify(targets.length?'Default saved and applied to matching records.':'Default saved for future entries.');
      }
    } catch(error){this.store.notify(error,true);}
  }
  async savePreset() {
    if(!this.presetName().trim())return;
    const preset:SheetPreset={id:crypto.randomUUID(),name:this.presetName().trim(),values:{...this.sheet().defaults},
      source:this.presetSource().trim(),verified:this.presetVerified()};
    await this.store.settings(current=>({huntingPresets:[...current.huntingPresets.filter(item=>item.name!==preset.name),preset]})).then(()=>this.store.notify('Preset saved.')).catch(error=>this.store.notify(error,true));
  }
  async usePreset(id:string) {
    const preset=this.presets().find(item=>item.id===id);
    if(!preset)return;
    try{
      const values=Object.fromEntries(Object.entries(preset.values).filter(([key])=>this.editableColumns().some(column=>column.key===key)));
      await this.persistSheet({...this.sheet(),defaults:{...this.sheet().defaults,...values}});
      this.chooseDefault(this.defaultKey());
      this.store.notify('Preset applied to future entries.');
    }catch{}
  }
  async filterRows() {
    try{await this.persistSheet({...this.sheet(),filter:{key:this.filterKey(),value:this.filterValue().trim()}});this.page.set(1);}catch{}
  }
  async sortBy(key:string) {
    const sort=this.sheet().sort;
    try{await this.persistSheet({...this.sheet(),sort:{key,descending:sort?.key===key?!sort.descending:false}});this.page.set(1);}catch{}
  }
  toggleSelection(id:string,checked:boolean) {
    this.selected.update(ids=>checked?[...new Set([...ids,id])]:ids.filter(item=>item!==id));
  }
  selectPage(checked:boolean) {
    const pageIds=this.rows().filter(row=>row.previous).map(row=>row.id);
    this.selected.update(ids=>checked?[...new Set([...ids,...pageIds])]:ids.filter(id=>!pageIds.includes(id)));
  }
  asDraft(row:Entry):SheetDraft {
    return this.changes().find(item=>item.id===row.id)??{id:row.id,scope:this.scope(),previous:row,values:row.values};
  }
  add(values=this.newValues()) {
    const id=crypto.randomUUID();
    this.draftItems.update(drafts=>[{id,scope:this.scope(),values},...drafts]);
    requestAnimationFrame(()=>this.draftGrid()?.nativeElement.querySelector<HTMLElement>('[data-row="'+id+'"] [data-column="name"]')?.focus());
  }
  duplicate(row:SheetDraft) {
    const values=Object.fromEntries(Object.entries(row.values).filter(([key])=>!key.startsWith('sheetDefault_')));
    this.add({...values,name:enumValue(values['name'])+' (copy)'});
  }
  updateDraft(row:SheetDraft) {
    this.draftItems.update(drafts=>drafts.some(item=>item.id===row.id)?drafts.map(item=>item.id===row.id?row:item):[...drafts,row]);
  }
  change(row:SheetDraft,key:string,raw:Value) {
    const column=this.allColumns().find(item=>item.key===key);
    if(!column)return;
    let value=raw;
    if(!hasValue(raw))value=null;
    else if(['number','currency','percentage'].includes(column.kind))value=typeof raw==='string'?Number(raw):raw;
    const values={...row.values,[key]:value};
    delete values[defaultsKey(this.sheet().id,key)];
    const matches=row.previous&&Object.keys({...values,...row.previous.values}).every(key=>(values[key]??null)===(row.previous?.values[key]??null));
    if(matches)this.discard(row.id);
    else this.updateDraft({...row,values,error:undefined});
  }
  resetSelectedDefaults() {
    const key=this.defaultKey();
    const value=this.sheet().defaults[key];
    if(!hasValue(value))return;
    const marker=defaultsKey(this.sheet().id,key);
    for(const entry of this.source().filter(row=>this.selected().includes(row.id))){
      const draft=this.asDraft(entry);
      this.updateDraft({...draft,values:{...draft.values,[key]:value,[marker]:JSON.stringify(value)},error:undefined});
    }
    this.store.notify('Defaults restored in selected rows. Select Save changes to keep them.');
  }
  firstEnteredRate() {
    const key=this.defaultKey();
    if(!['marketRate','adRate'].includes(key)||hasValue(this.sheet().defaults[key]))return null;
    return this.rows().map(row=>row.values[key]).find(hasValue)??null;
  }
  defaultState(row:SheetDraft,key:string) {
    if(!['marketRate','adRate'].includes(key)||!hasValue(this.sheet().defaults[key]))return '';
    return row.values[defaultsKey(this.sheet().id,key)]===JSON.stringify(row.values[key])?'Sheet default':'Individual value';
  }
  discard(id:string) {this.draftItems.update(drafts=>drafts.filter(row=>row.id!==id));}
  bulkEdit() {
    const column=this.editableColumns().find(item=>item.key===this.bulkKey());
    if(!column)return;
    try {
      const value=parseSheetValue(column,this.bulkValue());
      this.previousDrafts.set(this.draftItems());
      for(const entry of this.source().filter(row=>this.selected().includes(row.id)))this.change(this.asDraft(entry),column.key,value);
      this.store.notify('Bulk changes are ready to review. Select Save changes to commit them.');
    }catch(error){this.store.notify(error,true);}
  }
  undo() {
    const previous=this.previousDrafts();
    if(previous)this.draftItems.set(previous);
    this.previousDrafts.set(null);
  }
  paste(event:ClipboardEvent,row:SheetDraft,key:string) {
    const text=event.clipboardData?.getData('text/plain');
    if(!text||!/[\t\n]/.test(text.trimEnd()))return;
    const columns=this.columns().filter(column=>column.kind!=='output');
    const start=columns.findIndex(column=>column.key===key);
    const visible=this.rows(), offset=visible.findIndex(item=>item.id===row.id);
    try {
      const patches=text.trimEnd().split(/\r?\n/).map(line=>line.split('\t').slice(0,columns.length-start).map((value,index)=>
        [columns[start+index].key,parseSheetValue(columns[start+index],value)] as const));
      event.preventDefault();
      this.previousDrafts.set(this.draftItems());
      patches.forEach((patch,index)=>{
        const prior=visible[offset+index];
        const values={...(prior?.values??this.newValues()),...Object.fromEntries(patch)};
        patch.forEach(([field])=>delete values[defaultsKey(this.sheet().id,field)]);
        this.updateDraft({id:prior?.id??crypto.randomUUID(),scope:this.scope(),previous:prior?.previous,values});
      });
    } catch(error){event.preventDefault();this.store.notify(error,true);}
  }
  validate(values:Values) {
    for(const column of this.editableColumns()){
      if(column.required&&!hasValue(values[column.key]))throw new Error('Enter '+column.label+'.');
      if(hasValue(values[column.key]))values[column.key]=parseSheetValue(column,values[column.key]);
    }
    if(values['platform']==='eBay'&&this.collection()==='products'&&enumValue(values['name']).length>this.store.prefs().titleLimit)
      throw new Error('The product name exceeds the configured eBay title limit.');
    this.store.validate(this.collection(),values);
  }
  async save(rows:SheetDraft[]) {
    if(this.saving()||!rows.length)return;
    this.saving.set(true);
    let saved=0;
    try {
      for(const row of rows){
        if(row.scope!==this.scope())break;
        try {
          const values={...row.values,[membershipKey]:this.sheet().id};
          this.validate(values);
          await this.store.save(this.collection(),values,row.previous);
          this.discard(row.id);saved++;
        } catch(error) {
          this.updateDraft({...row,error:errorText(error)});
          this.store.notify(error,true);
        }
      }
      if(saved){this.previousDrafts.set(null);if(saved===rows.length)this.store.notify(saved===1?'Product saved.':saved+' records saved.');}
    } finally {this.saving.set(false);}
  }

  async loadWorkbook(event:Event) {
    const input=event.target as HTMLInputElement, file=input.files?.[0];
    input.value='';
    if(!file||this.spreadsheetBusy())return;
    this.cancelImport();
    this.spreadsheetBusy.set(true);
    const scope=this.scope();
    try {
      const tabs=await readHuntingWorkbook(file);
      if(scope!==this.scope())return;
      this.rawImport.set({name:file.name,tabs,tab:0,header:0,mapping:[],scope});
      const best=tabs.map(tab=>this.bestHeading(tab).score);
      this.selectImportTab(best.indexOf(best.reduce((max,score)=>Math.max(max,score),-1)));
    }catch(error){this.store.notify(error,true);}
    finally{this.spreadsheetBusy.set(false);}
  }
  private bestHeading(tab:IncomingTab){
    const columns=this.editableColumns();
    let header=0,score=-1;
    tab.rows.slice(0,20).forEach((cells,index)=>{
      const targets=cells.map(cell=>suggestColumn(enumValue(cell.value),columns,new Set()));
      const points=new Set(targets.filter(Boolean)).size+(targets.includes('name')?10:0);
      if(points>score){header=index;score=points;}
    });
    return {header,score};
  }
  selectImportTab(tab:number) {
    const state=this.activeImport();
    if(!state?.tabs[tab])return;
    const {header}=this.bestHeading(state.tabs[tab]);
    this.rawImport.set({...state,tab});
    this.setHeader(header);
  }
  setHeader(header:number) {
    const state=this.activeImport();
    if(!state||!Number.isInteger(header)||header<0||header>=state.tabs[state.tab].rows.length)return;
    const mapping=this.detectMapping(state.tabs[state.tab],header);
    this.rawImport.set({...state,header,mapping});
    this.page.set(1);
    this.nameFromLinks.set(this.collection()==='products'&&!mapping.includes('name')&&mapping.some(key=>['supplierUrl','url','competitorUrl'].includes(key)));
    this.importCurrency.set(currencyFor[worksheetMarket(state.tabs[state.tab].name)]??'');
    this.fixes.set({});this.feeUnit.set('');
  }
  private detectMapping(tab:IncomingTab,header:number) {
    const used=new Set<string>();
    const headerCells=tab.rows[header]??[];
    const mapping=headerCells.map(cell=>{
      const key=suggestColumn(enumValue(cell.value),this.editableColumns(),used);
      if(['importedProfit','importedRoi'].includes(key)&&normalizeHeader(enumValue(cell.value))!==normalizeHeader(this.mappingLabel(key))&&
        headerCells.some(candidate=>normalizeHeader(enumValue(candidate.value))===normalizeHeader(this.mappingLabel(key))))return '';
      if(key)used.add(key);
      return key;
    });
    if(!mapping.includes('price')){
      const ebayPrice=headerCells.findIndex(cell=>normalizeHeader(enumValue(cell.value))==='ebayprice');
      if(ebayPrice>=0)mapping[ebayPrice]='price';
    }
    return mapping;
  }
  mapImport(index:number,key:string) {
    this.rawImport.update(state=>state&&{...state,mapping:state.mapping.map((old,i)=>i===index?key:old===key?'':old)});
  }
  async customFromImport(index:number) {
    const label=enumValue(this.headers()[index]?.value);
    if(!label)return;
    this.editing.set(structuredClone(this.sheet()));
    const column=this.addCustom(label,'text');
    try {
      await this.persistSheet(this.editing()!);
      if(column)this.mapImport(index,column.key);
    }catch{}
    this.editing.set(null);
  }
  fixCell(line:number,key:string,value:Value) {
    this.fixes.update(fixes=>({...fixes,[line+':'+key]:value}));
  }
  async saveMapping() {
    const state=this.activeImport(),name=this.mappingName().trim();
    if(!state||!name)return;
    const columns=Object.fromEntries(this.headers().flatMap((cell,index)=>{
      const header=normalizeHeader(enumValue(cell.value));
      return header?[[header,state.mapping[index]??'']]:[];
    }));
    await this.store.settings(current=>({huntingMappings:[...current.huntingMappings.filter(item=>item.name!==name),{name,columns,feeUnit:this.feeUnit()}]}))
      .then(()=>this.store.notify('Import mapping saved.')).catch(error=>this.store.notify(error,true));
  }
  useMapping(name:string) {
    const template=this.store.prefs().huntingMappings.find(item=>item.name===name);
    if(!template)return;
    const mapping=this.headers().map(cell=>template.columns[normalizeHeader(enumValue(cell.value))]??'');
    const allowed=new Set([...this.editableColumns().map(column=>column.key),'ambiguousFee','']);
    this.rawImport.update(state=>state&&{...state,mapping:mapping.map(key=>allowed.has(key)?key:'')});
    this.feeUnit.set(template.feeUnit);
  }
  downloadErrors() {
    download('tradelens-import-errors.csv',toCsv(['Row','Name','Error'],this.importPreview().errors.map(row=>[row.line,row.name,row.message])),'text/csv;charset=utf-8');
  }
  selectWorkbookTabs(){this.batchTabs.set(this.activeImport()?.tabs.map((_,index)=>index)??[]);}
  batchColumns(mapping:string[]){return mapping.filter(Boolean).map(key=>this.mappingLabel(key)).join(', ')||'—';}
  previewCurrencies(rows:Entry[]){return [...new Set(rows.map(row=>row.values['currency']).filter(Boolean))].join(', ')||'—';}
  toggleBatchTab(index:number,selected:boolean) {
    this.batchTabs.update(tabs=>selected?[...tabs,index]:tabs.filter(tab=>tab!==index));
  }
  async importBatch() {
    const plan=this.batchPreview();
    if(!plan.length||this.spreadsheetBusy()||this.saving()||this.changes().length)return;
    const sheets=plan.map(item=>({...item.sheet,id:crypto.randomUUID(),columns:structuredClone(this.sheet().columns)}));
    const rows=plan.flatMap((item,index)=>item.unique.map(row=>{
      const values:Values={...row.values,[membershipKey]:sheets[index].id};
      for(const field of Object.keys(values).filter(key=>key.startsWith('sheetDefault_'+item.sheet.id+'_'))){
        const key=field.slice(('sheetDefault_'+item.sheet.id+'_').length);
        values[defaultsKey(sheets[index].id,key)]=values[field];
        delete values[field];
      }
      return {...row,values};
    }));
    const errors=plan.reduce((count,item)=>count+item.preview.errors.length,0);
    const duplicates=plan.reduce((count,item)=>count+item.preview.valid.length-item.unique.length,0);
    if(await this.updateSheets(current=>({
      huntingSheets:[...current.huntingSheets,...sheets],huntingActive:sheets[0].id,
    }),rows)){
      this.cancelImport();
      await this.selectSheet(sheets[0].id);
      this.store.notify(rows.length+' imported into '+sheets.length+' sheets, '+duplicates+' duplicates skipped, '+errors+' errors skipped.');
    }
  }
  async importWorkbook() {
    const preview=this.importPreview();
    if(!this.activeImport()||!preview.valid.length||this.spreadsheetBusy()||this.saving())return;
    this.spreadsheetBusy.set(true);
    try {
      const columns=this.editableColumns().filter(column=>!['market','platform','status','importedProfit','importedRoi','importedMargin'].includes(column.key));
      const collection=this.collection();
      const key=(row:Entry)=>row.collection===collection?JSON.stringify([membership(row),row.values['platform']??this.newValues(false)['platform'],row.values['market']??this.newValues(false)['market'],...columns.map(column=>{
        const value=row.values[column.key];
        return hasValue(value)?typeof value==='string'?value.trim():value:null;
      })]):row.id;
      const saved=await this.store.importSpreadsheet(preview.valid,key);
      this.store.notify((saved?saved+' imported, ':'No records added. ')+(preview.valid.length-saved)+' duplicates skipped.'+(preview.errors.length?' '+preview.errors.length+' invalid rows skipped.':''));
      this.cancelImport();
    }catch(error){this.store.notify(error,true);}
    finally{this.spreadsheetBusy.set(false);}
  }
  metricHint(key:string){
    return ({
      marketplaceFee:'Fee base × marketplace fee rate + fixed marketplace fee, or the entered amount override.',
      advertisingTotal:'Fee base × advertising rate + fixed advertising, or the acquisition cost override.',
      landed:'Source price plus supplier shipping and taxes.',
      totalCost:'All estimated fixed and percentage costs per unit.',
      unit:'Revenue per unit minus all estimated expenses per unit.',
      margin:'Profit divided by revenue, expressed as a percentage.',
      roi:'Profit divided by the selected invested cost, expressed as a percentage.',
      breakEven:'Minimum listing price required to cover the estimated costs.',
      targetPrice:'Listing price required to reach the target profit margin.',
      minimumProfitPrice:'Lowest price in increments of 0.01 with positive estimated profit.',
    } as Record<string,string>)[key]??'';
  }
  costingHint(column:SheetColumn,values:Values,result:ReturnType<typeof profit>) {
    const hint=this.metricHint(column.key);
    return result&&!column.formula?hint+' '+(costsReviewed(values,result)?'Costs reviewed.':'Preliminary estimate. Review applicable costs.') : hint;
  }
  metric(column:SheetColumn,values:Values,result:ReturnType<typeof profit>):number|null {
    if(column.formula){
      const a=number(values[column.formula.left]),b=number(values[column.formula.right]);
      if(a===null||b===null)return null;
      switch(column.formula.operator){
        case '+':return a+b;case '-':return a-b;case '*':return a*b;case '/':return b===0?null:a/b;
      }
    }
    if(!result)return null;
    switch(column.key){
      case 'marketplaceFee':return result.marketplaceFeePerUnit;
      case 'advertisingTotal':return result.advertisingPerUnit;
      case 'landed':return result.landedPerUnit;
      case 'totalCost':return result.expensesPerUnit;
      case 'unit':return result.unit;
      case 'margin':return result.margin;
      case 'roi':return result.roi;
      case 'breakEven':return result.breakEven;
      case 'targetPrice':return result.targetPrice;
      case 'minimumProfitPrice':return result.minimumProfitPrice;
      default:return null;
    }
  }
  displayMetric(column:SheetColumn,values:Values,result:ReturnType<typeof profit>,currency:string) {
    const value=this.metric(column,values,result);
    if(value===null)return '—';
    if(['roi','margin'].includes(column.key))return value.toFixed(2)+'%';
    return column.formula?value.toLocaleString(undefined,{maximumFractionDigits:4}):amount(value,currency);
  }
  async exportWorkbook(blank=false) {
    if(this.spreadsheetBusy())return;
    const source=blank?[]:this.exportScope()==='selected'?this.source().filter(row=>this.selected().includes(row.id)):
      this.exportScope()==='all'?this.source():this.filtered();
    if(!blank&&!source.length)return;
    const columns=this.exportFields()==='all'&&!blank?this.allColumns():this.columns();
    this.spreadsheetBusy.set(true);
    try {
      const data=source.map(({values})=>{
        const result=profit({...values,quantity:1});
        return columns.map(column=>column.kind==='output'?this.metric(column,values,result):values[column.key]??null);
      });
      await exportHuntingFile(blank?'xlsx':this.exportFormat(),blank?'tradelens-hunting-template':'tradelens-hunting-sheet',columns,data,source);
    }catch(error){this.store.notify(error,true);}
    finally{this.spreadsheetBusy.set(false);}
  }
  keyboard(event:KeyboardEvent,row:SheetDraft,column:string) {
    if(event.key!=='Enter'||event.isComposing||!(event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement))return;
    if(event.ctrlKey||event.metaKey){
      event.preventDefault();
      const draft=this.changes().find(item=>item.id===row.id);
      if(draft)void this.save([draft]);
    }else if(event.target instanceof HTMLInputElement){
      let neighbor=event.target.closest('tr');
      do {neighbor=(event.shiftKey?neighbor?.previousElementSibling:neighbor?.nextElementSibling) as HTMLTableRowElement|null;}while(neighbor&&!neighbor.hasAttribute('data-row'));
      const control=neighbor?.querySelector<HTMLElement>('[data-column="'+column+'"]');
      if(control){event.preventDefault();control.focus();}
    }
  }
  canLeave(){return !this.saving()&&(!this.draftItems().length||confirm('Leave the Hunting Sheet and discard unsaved changes?'));}
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(event:BeforeUnloadEvent){if(this.draftItems().length||this.saving())event.preventDefault();}
}
