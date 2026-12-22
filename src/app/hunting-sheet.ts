import { Component, ElementRef, HostListener, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { number, amount, createEntry, dateOnly, currencies, currencyFor, markets, platforms, statuses, enumValue, type Entry, type Value, type Values } from './model';
import { competitorAssessment, costsReviewed, storeAgeMonths } from './decision';
import { profit } from './finance';
import { download, toCsv } from './files';
import { classifyFee, columnValue, emptyCell, exportHuntingFile, normalizeHeader, readHuntingWorkbook, suggestColumn, workbookProductName, worksheetMarket, type IncomingTab } from './hunting-workbook';
import { currencyIn, customKinds, defaultHuntingSheet, examplePreset, hasSavedSheet, makeSheet, matchingOption, membershipKey, normalizedOption, parseSheetValue, savedSheetColumns, sheetMembership as membership, sheetTemplate, sheetTemplates, templateColumns, withProductHuntingColumns,
  type HuntingConfig, type SheetColumn, type SheetKind, type SheetPreset } from './sheet-config';
import { UrlInput } from './url-input';
import { Workspace } from './workspace';
import { advertisingMetrics, financialPeriod, outstandingCod, stockMetrics } from './operations';
import { courierPerformance, courierQuote, remittanceMetrics } from './courier';
import { CourierDashboard } from './courier-dashboard';
import { moduleTemplates, sheetModules } from './sheet-modules';
import { planSheetImport, type DuplicateAction, type ImportCandidate, type ImportMode } from './hunting-import';
import { suggestDropdownOption } from './dropdown-import';
const moduleTemplateIds=new Set(sheetModules.flatMap(module=>moduleTemplates(module.id).map(template=>template.id)));
const effectCollections=['orders','movements','returns','advertising','courier-records'];

interface SheetDraft {id:string; scope:string; previous?:Entry; values:Values; error?:string;}
type FeeUnit=''|'amount'|'percent';
interface ImportGridRow {line:number; values:Values; error?:string; fee?:Value;}
interface ImportFile {name:string; tabs:IncomingTab[];}
interface ImportState extends ImportFile {tab:number; header:number; mapping:string[]; scope:string;}
interface ReviewedImport {file:string; candidates:ImportCandidate[]; columns:SheetColumn[]; errors:number; warnings:number; total:number;
  corrections:{key:string; field:string; source:string; resolution:string; count:number}[];}
interface DropdownIssue {key:string; column:SheetColumn; label:string; count:number; defaultValue?:string; suggestion?:string;}
type DropdownAction={kind:'value';value:string}|{kind:'skip'|'default'|'preserve'};
const importFieldTypes:SheetKind[]=['text','number','percentage','currency','date','checkbox','url'];
const errorText=(error:unknown)=>error && typeof error==='object'&&'message' in error?String(error.message):String(error);
const hasValue=(value:Value|undefined)=>value!==null&&value!==undefined&&value!=='';
const defaultsKey=(sheet:string,key:string)=>'sheetDefault_'+sheet+'_'+key;
const fieldsForImport=(columns:SheetColumn[])=>columns.filter(column=>column.kind!=='output');

@Component({selector:'tl-hunting-sheet',imports:[FormsModule,RouterLink,LucideAngularModule,UrlInput,CourierDashboard],templateUrl:'./hunting-sheet.html'})
export class HuntingSheet {
  readonly store=inject(Workspace);
  readonly moduleId=input('hunting-sheet');
  readonly route=inject(ActivatedRoute);
  readonly module=computed(()=>sheetModules.find(module=>module.id===this.moduleId()));
  readonly title=computed(()=>this.module()?.title??'Hunting Sheet');
  readonly templates=computed(()=>this.module()?moduleTemplates(this.moduleId()):sheetTemplates.filter(template=>!moduleTemplateIds.has(template.id)));
  readonly savedTemplates=computed(()=>this.store.prefs().huntingTemplates.filter(item=>this.templates().some(template=>template.id===item.template)));
  readonly templateName=signal('');
  readonly baseSheet=computed(()=>this.module()?makeSheet(this.templates()[0].id,'default-'+this.moduleId(),this.templates()[0].name):defaultHuntingSheet);
  readonly linkedProduct=computed(()=>this.store.entries('products').find(row=>row.id===this.route.snapshot.queryParamMap.get('product')));
  readonly linkedOrder=computed(()=>this.store.entries('orders').find(row=>row.id===this.route.snapshot.queryParamMap.get('order')));
  readonly linkedCourierQuote=computed(()=>this.store.entries('courier-records').find(row=>row.id===this.route.snapshot.queryParamMap.get('courierQuote')));
  readonly operatingCourierRows=computed(()=>this.store.entries('courier-records'));
  readonly operationalRows=computed(()=>['orders','returns','expenses','movements','inventory','clients','courier-records'].flatMap(collection=>this.store.entries(collection)));
  readonly importMode=signal<ImportMode>('append');
  readonly duplicateAction=signal<DuplicateAction>('skip');
  readonly identifier=signal('');
  readonly importFiles=signal<ImportFile[]>([]);
  readonly fileIndex=signal(0);
  readonly reviewedImports=signal<ReviewedImport[]>([]);
  readonly stagedColumns=computed(()=>new Map(this.reviewedImports().flatMap(file=>file.columns.map(column=>[column.key,column] as const))));
  readonly hasNextFile=computed(()=>this.fileIndex()+1<this.importFiles().length);
  readonly retainedImportColumns=signal<SheetColumn[]>([]);
  readonly importDestinationId=signal('');
  readonly importOriginId=signal('');
  readonly newSheetDraft=signal<HuntingConfig|null>(null);
  readonly dropdownActions=signal<Record<string,DropdownAction>>({});
  readonly customImportTypes=importFieldTypes;
  readonly targetMarkets=markets;
  readonly targetPlatforms=platforms;
  readonly importTargetOptions=computed(()=>this.sheetList().filter(sheet=>!sheet.archived&&
    sheetTemplate(sheet.template).collection===this.destinationCollection()));
  readonly importTargetTemplates=computed(()=>this.templates().filter(template=>template.collection===this.destinationCollection()));
  readonly newSheetNameConflict=computed(()=>{
    const name=this.stagedSheet()?.name;
    return !!name&&this.sheetList().some(sheet=>normalizedOption(sheet.name)===normalizedOption(name));
  });
  private destinationCollection(){
    const origin=this.sheetList().find(sheet=>sheet.id===this.importOriginId());
    return sheetTemplate((origin??this.baseSheet()).template).collection;
  }
  readonly filterOperator=signal<'contains'|'equals'|'gte'|'lte'|'empty'>('contains');
  readonly businessSummary=computed(()=>{
    const rows=this.filtered().filter(row=>row.values['sheetSnapshot']!==true);
    const currencies=[...new Set(rows.map(row=>enumValue(row.values['currency'])).filter(Boolean))];
    return currencies.flatMap(currency=>{
      const matching=rows.filter(row=>row.values['currency']===currency);
      const values=matching.map(row=>this.collection()==='advertising'?number(row.values['spend']):
        this.collection()==='orders'?outstandingCod(row.values):this.collection()==='inventory'?this.domainMetrics(row.values,row.id)['stockValue'] as number|null:null);
      const valid=values.filter((value):value is number=>value!==null);
      return valid.length?[{currency,amount:valid.reduce((a,b)=>a+b,0),partial:valid.length!==matching.length}]:[];
    });
  });
  readonly summaryLabel=computed(()=>({advertising:'Recorded spend',orders:'Recorded outstanding COD',inventory:'Recorded stock value'} as Record<string,string>)[this.collection()]??'');
  readonly offlineDraftsReady=signal('');
  readonly draftError=signal('');
  private draftBaseline='';
  private draftWrite=Promise.resolve();
  constructor(){
    effect(()=>{
      if(this.moduleId()==='courier-management'&&this.route.snapshot.queryParamMap.has('order'))
        this.linkedSheet.set('default-courier-remittance');
    });
    effect(()=>{
      if(!this.store.ready())return;
      const scope=this.scope();
      const key='tradelens-sheet-drafts:'+scope;
      this.offlineDraftsReady.set('');
      void this.store.sheetDrafts<SheetDraft>(key).then(rows=>{
        if(this.scope()!==scope)return;
        this.draftBaseline=JSON.stringify(rows);
        this.draftItems.update(current=>{
          const staged=rows.filter(row=>row.scope===scope);
          const active=current.filter(row=>row.scope===scope);
          return active.length?current:[...current,...staged];
        });
        this.offlineDraftsReady.set(scope);
      }).catch(error=>{this.draftError.set(errorText(error));this.offlineDraftsReady.set(scope);});
    });
    effect(()=>{
      const scope=this.scope(), ready=this.offlineDraftsReady(), rows=this.changes();
      if(ready!==scope)return;
      const serialized=JSON.stringify(rows);
      if(serialized===this.draftBaseline)return;
      this.draftBaseline=serialized;
      this.draftWrite=this.store.saveSheetDrafts('tradelens-sheet-drafts:'+scope,rows)
        .then(()=>this.draftError.set('')).catch(error=>{this.draftError.set(errorText(error));this.store.notify(error,true);});
    });
    effect(()=>{
      const first=this.templates()[0];
      this.templateChoice.set(first?.id??'ebay');
    });
  }
  readonly types=customKinds;
  readonly symbols=['+','-','*','/'] as const;
  readonly query=signal('');
  readonly page=signal(1);
  readonly saving=signal(false);
  readonly spreadsheetBusy=signal(false);
  readonly panel=signal<'sheets'|'columns'|'defaults'|'filters'|'bulk'|'export'|'delete'|'orphans'|''>('');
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
  readonly bulkBatch=signal('');
  readonly bulkBankRef=signal('');
  readonly bulkReceivedOn=signal('');
  readonly bulkBankAmount=signal<number|null>(null);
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
  readonly stagedSheet=signal<HuntingConfig|null>(null);
  readonly rawImport=signal<ImportState|null>(null);
  readonly feeUnit=signal<FeeUnit>('');
  readonly nameFromLinks=signal(false);
  readonly temporaryNames=signal(false);
  readonly batchTabs=signal<number[]>([]);
  readonly batchNames=signal<Record<number,string>>({});
  readonly batchPreview=computed(()=>{
    const state=this.activeImport();
    if(!state)return [];
    return this.batchTabs().flatMap(index=>{
      const tab=state.tabs[index];
      if(!tab)return [];
      const sheet=makeSheet(this.sheet().template,'batch-'+index,(this.batchNames()[index]??tab.name).trim());
      if(this.applyImportDefaults())sheet.defaults={...this.sheet().defaults};
      const selected=index===state.tab;
      const header=selected?state.header:this.bestHeading(tab).header;
      const mapping=selected?[...state.mapping]:this.detectMapping(tab,header);
      const extra=selected?[]:this.unmatchedColumns(tab,header,mapping);
      sheet.columns=[...this.allColumns().filter(column=>!this.retainedImportColumns().some(item=>item.key===column.key)||mapping.includes(column.key)),...extra];
      const preview=this.previewRows({...state,tab:index,header,mapping},sheet,false);
      sheet.columns=[...sheet.columns,...preview.extraColumns];
      const unique=[...new Map(preview.valid.map(row=>[JSON.stringify(row.values),row])).values()];
      return [{index,sheet,preview,unique,mapping}];
    });
  });
  readonly batchNameConflict=computed(()=>{
    const names=this.batchPreview().map(item=>normalizedOption(item.sheet.name));
    const saved=new Set(this.sheetList().map(sheet=>normalizedOption(sheet.name)));
    return names.some(name=>!name||saved.has(name))||new Set(names).size!==names.length;
  });
  readonly canImportBatch=computed(()=>this.batchPreview().length>0&&!this.batchNameConflict()&&
    this.batchPreview().every(item=>item.unique.length>0&&item.preview.errors.length===0));
  readonly importCurrency=signal('');
  readonly currencies=currencies;
  readonly numeric=number;
  readonly rowActions=signal('');
  readonly applyImportDefaults=signal(true);
  readonly fixes=signal<Record<string,Value>>({});
  readonly exportFormat=signal('xlsx');
  readonly exportScope=signal('filtered');
  readonly exportFields=signal('visible');
  readonly draftGrid=viewChild<ElementRef<HTMLElement>>('draftGrid');

  readonly sheetList=computed(()=>{
    const saved=this.store.prefs().huntingSheets.filter(sheet=>this.templates().some(template=>template.id===sheet.template));
    const base=this.baseSheet();
    const addition=this.moduleId()==='inventory-sheets'?makeSheet('stock-purchases','default-stock-purchases','Inventory purchases'):
      this.moduleId()==='courier-management'?makeSheet('courier-remittance','default-courier-remittance','COD Remittance Reconciliation'):null;
    const builtIns=addition?[base,addition]:[base];
    return [...builtIns.map(sheet=>saved.find(item=>item.id===sheet.id)??sheet),...saved.filter(sheet=>!builtIns.some(item=>item.id===sheet.id))];
  });
  readonly linkedSheet=signal('');
  readonly activeSheetId=computed(()=>this.linkedSheet()||(this.module()?this.store.prefs().huntingModuleActive[this.moduleId()]:this.store.prefs().huntingActive));
  readonly sheet=computed(()=>this.stagedSheet()??this.sheetList().find(item=>item.id===(this.importDestinationId()||this.activeSheetId())&&!item.archived)??this.sheetList()[0]);
  private activeChange(current:ReturnType<Workspace['prefs']>,id:string){
    return this.module()?{huntingModuleActive:{...current.huntingModuleActive,[this.moduleId()]:id}}:{huntingActive:id};
  }
  readonly collection=computed(()=>sheetTemplate(this.sheet().template).collection);
  @HostListener('window:pagehide')
  flushDraftOnExit() {
    if(this.offlineDraftsReady()===this.scope()&&JSON.stringify(this.changes())!==this.draftBaseline)
      void this.store.saveSheetDrafts('tradelens-sheet-drafts:'+this.scope(),this.changes()).catch(()=>{});
  }
  readonly allColumns=computed(()=>{
    const sheet=this.sheet();
    const configured=savedSheetColumns(sheet);
    const layout=sheet.template==='pakistan'?[...configured,...templateColumns(sheet.template).filter(column=>!configured.some(existing=>existing.key===column.key||
      existing.label.toLowerCase()===column.label.toLowerCase()))]:configured;
    const columns=this.collection()==='products'?withProductHuntingColumns(layout):layout;
    const imported=[...this.stagedColumns().values(),...this.retainedImportColumns()].filter(column=>!columns.some(item=>item.key===column.key));
    if(this.collection()==='products'){
      for(const column of [{key:'sku',label:'SKU',kind:'text'},{key:'workbookProductId',label:'Product ID',kind:'text'},
        {key:'status',label:'Research status',kind:'dropdown',options:statuses}] satisfies SheetColumn[]){
        if(![...columns,...imported].some(item=>item.key===column.key||
          column.key!=='status'&&normalizeHeader(item.label)===normalizeHeader(column.label)))imported.push({...column,hidden:true});
      }
    }
    return [...columns,...imported,...templateColumns(this.sheet().template).filter(column=>
      ['targetMargin','targetPrice','minimumProfitPrice','costingReviewed','sales','last30','soldListings'].includes(column.key)&&!columns.some(current=>current.key===column.key)
    ).map(column=>({...column,hidden:true}))];
  });
  readonly columns=computed(()=>[
    ...this.allColumns().filter(column=>!column.hidden&&column.pinned),
    ...this.allColumns().filter(column=>!column.hidden&&!column.pinned),
  ]);
  readonly defaultColumn=computed(()=>this.editableColumns().find(column=>column.key===this.defaultKey()));
  readonly editableColumns=computed(()=>fieldsForImport(this.allColumns()));
  readonly filterColumns=computed(()=>this.allColumns().filter(column=>column.kind!=='output'||['productScore','completeness','maxSourceCost','baseProfitMargin','downsideProfitMargin','landed'].includes(column.key)));
  readonly scope=computed(()=>JSON.stringify([this.store.mode(),this.store.demo(),this.store.identity(),this.sheet().id]));
  readonly draftItems=signal<SheetDraft[]>([]);
  readonly changes=computed(()=>this.draftItems().filter(row=>row.scope===this.scope()));
  readonly canDeleteSheet=computed(()=>this.sheet().id!==this.baseSheet().id&&!this.stagedSheet()&&
    this.offlineDraftsReady()===this.scope()&&!this.changes().length&&!this.saving()&&!this.spreadsheetBusy()&&
    (this.store.mode()!=='cloud'||this.store.online()));
  readonly previousDrafts=signal<SheetDraft[]|null>(null);
  readonly source=computed(()=>{
    const id=this.sheet().id;
    return this.store.sheetEntries(this.collection()).filter(row=>membership(row)===id&&row.values['status']!=='Archived'&&
      (this.sheet().template!=='approved'||this.store.effectiveStatus(row)==='Approved'));
  });
  readonly filtered=computed(()=>{
    const query=this.query().trim().toLowerCase(), {filter,filters,sort}=this.sheet(), columns=this.allColumns();
    const includes=(value:unknown,needle:string)=>String(value??'').toLowerCase().includes(needle.toLowerCase());
    const entries=this.source().filter(row=>
      (!query||columns.some(column=>includes(row.values[column.key],query)))&&(!filter?.value||includes(this.filterField(row,filter.key),filter.value))&&(filters??[]).every(rule=>{
        const value=this.filterField(row,rule.key);
        if(rule.operator==='empty')return !hasValue(value);
        if(rule.operator==='equals')return String(value??'').toLowerCase()===rule.value.toLowerCase();
        if(rule.operator==='contains')return includes(value,rule.value);
        const actual=number(value), expected=number(rule.value);
        return actual!==null&&expected!==null&&(rule.operator==='gte'?actual>=expected:actual<=expected);
      }));
    if(!sort)return entries.sort((a,b)=>{
      const first=number(a.values['sheetImportPosition']), second=number(b.values['sheetImportPosition']);
      return first===null&&second===null?b.created.localeCompare(a.created):(first??-1)-(second??-1);
    });
    return entries.sort((a,b)=>{
      const left=this.filterField(a,sort.key), right=this.filterField(b,sort.key);
      const order=typeof left==='number'&&typeof right==='number'?left-right:String(left??'').localeCompare(String(right??''),undefined,{numeric:true});
      return sort.descending?-order:order;
    });
  });
  private filterField(row:Entry,key:string):Value|undefined {
    if(key==='productScore'||key==='completeness'){
      const assessment=this.store.assessResearch(row.values,row.id);
      return key==='productScore'?assessment.quality.value:assessment.completeness;
    }
    if(key==='status')return this.store.effectiveStatus(row);
    const column=this.allColumns().find(item=>item.key===key);
    return column?.kind==='output'?this.metric(column,row.values,this.sheetProfit(row.values),this.domainMetrics(row.values,row.id),row.id):row.values[key];
  }
  readonly exportCount=computed(()=>this.filtered().length);
  readonly pages=computed(()=>Math.max(1,Math.ceil((this.activeImport()?this.importPreview().grid.length:this.filtered().length)/25)));
  readonly currentPage=computed(()=>Math.min(this.page(),this.pages()));
  readonly rows=computed(()=>{
    const edited=new Map(this.changes().map(row=>[row.id,row]));
    const offset=(this.currentPage()-1)*25;
    return [...this.changes().filter(row=>!row.previous),...this.filtered().slice(offset,offset+25).map(row=>
      edited.get(row.id)??{id:row.id,scope:this.scope(),previous:row,values:row.values}
    )].map(row=>({...row,currency:enumValue(row.values['currency'],'USD'),isDirty:edited.has(row.id),result:this.sheetProfit(row.values),metrics:this.domainMetrics(row.values,row.id)}));
  });
  readonly activeImport=computed(()=>this.rawImport()?.scope===this.scope()?this.rawImport():null);
  readonly headers=computed(()=>this.activeImport()?.tabs[this.activeImport()!.tab]?.rows[this.activeImport()!.header]??[]);
  readonly importGrid=computed(()=>this.importPreview().grid.slice((this.currentPage()-1)*25,this.currentPage()*25));
  readonly importPreview=computed(()=>this.previewRows(this.activeImport(),this.sheet(),true));
  readonly dropdownIssues=computed(()=>{
    const current=this.importPreview().issues;
    const issues=new Map<string,DropdownIssue>();
    for(const item of [...current,...this.batchPreview().filter(batch=>batch.index!==this.activeImport()?.tab).flatMap(batch=>batch.preview.issues)]){
      const previous=issues.get(item.key);
      issues.set(item.key,{...item,label:previous?.label??item.label,count:item.count+(previous?.count??0)});
    }
    return [...issues.values()];
  });
  readonly pendingDropdownSuggestions=computed(()=>this.dropdownIssues().filter(issue=>issue.suggestion&&!this.dropdownActions()[issue.key]));
  readonly dropdownCorrectionCount=computed(()=>this.dropdownIssues().reduce((total,issue)=>
    total+(this.dropdownActions()[issue.key]?issue.count:0),0));
  readonly remappableDropdownColumns=computed(()=>{
    const mapped=this.activeImport()?.mapping??[];
    return [...new Map(this.importPreview().issues.filter(issue=>mapped.includes(issue.column.key))
      .map(issue=>[issue.column.key,issue.column] as const)).values()];
  });
  readonly reviewedCounts=computed(()=>this.reviewedImports().reduce((sum,item)=>({
    rows:sum.rows+item.total,valid:sum.valid+item.candidates.length,warnings:sum.warnings+item.warnings,
  }),{rows:0,valid:0,warnings:0}));
  readonly importIdentifier=computed(()=>this.identifier()||(this.importMode()==='merge'?'name':''));
  readonly identifierColumns=computed(()=>this.editableColumns().filter(column=>
    ['text','number','url','relation'].includes(column.kind)));
  readonly importErrors=computed(()=>this.importPreview().errors.length+this.reviewedImports().reduce((total,file)=>total+file.errors,0));
  readonly invalidImportRows=computed(()=>this.importPreview().grid.filter(row=>!!row.error).length+
    this.reviewedImports().reduce((total,file)=>total+file.total-file.candidates.length,0));
  readonly replaceProtected=computed(()=>this.source().length>0&&['movements','returns','orders'].includes(this.collection()));
  readonly importPlan=computed(()=>{
    const preview=this.importPreview(), sheet=this.sheet(), mode=this.importMode(), identifier=this.importIdentifier();
    const candidates=[...this.reviewedImports().flatMap(file=>file.candidates),...preview.candidates];
    const existing=this.source(), columns=this.editableColumns();
    const defaults=this.newValues(false);
    const fingerprintColumns=columns.filter(column=>
      !['market','platform','status','custom_import_value_status','importedProfit','importedRoi','importedMargin'].includes(column.key)&&
      !column.key.startsWith('custom_import_formula_'));
    const fingerprint=(row:Entry)=>JSON.stringify([row.values['platform']??defaults['platform'],
      row.values['market']??defaults['market'],...fingerprintColumns.map(column=>{
          const value=row.values[column.key];
          return hasValue(value)?typeof value==='string'?value.trim():value:null;
        })]);
    const identity=identifier?(row:Entry)=>String(row.values[identifier]??'').trim().toLowerCase():fingerprint;
    try {
      return {plan:planSheetImport(existing,candidates,mode,this.duplicateAction(),identity,identifier,
        defaultsKey(sheet.id,''),values=>this.validate(values,columns)),error:''};
    }catch(error){return {plan:null,error:errorText(error)};}
  });
  setImportMode(mode:ImportMode){
    this.importMode.set(mode);
    this.duplicateAction.set(mode==='merge'?'update':'skip');
  }
  private previewRows(state:ImportState|null,sheet:HuntingConfig,manual:boolean){
    const issues=new Map<string,DropdownIssue>(), extraColumns=new Map<string,SheetColumn>();
    if(!state)return {valid:[],candidates:[],errors:[],warnings:[],grid:[],inferredFee:false,issues:[],extraColumns:[],total:0};
    const selected=state.tab===this.activeImport()?.tab;
    const fixes=manual||selected?this.fixes():{};
    const actions=this.dropdownActions();
    const template=sheetTemplate(sheet.template);
    const preserve=(column:SheetColumn,kind:'value'|'formula',value:Value,values:Values,explicit:Set<string>)=>{
      const original=this.originalImportColumn(column,kind,[...sheet.columns,...extraColumns.values()]);
      if(!sheet.columns.some(item=>item.key===original.key))extraColumns.set(original.key,original);
      values[original.key]=value;
      explicit.add(original.key);
    };
    const partial=manual&&this.importMode()!=='replace'&&this.duplicateAction()==='update'&&!!this.importIdentifier();
    const ledger=sheet.template==='courier-remittance'&&state.mapping.includes('order');
    const derive=manual||selected?this.nameFromLinks():state.mapping.some(key=>['supplierUrl','url','competitorUrl'].includes(key));
    const columns=manual?this.editableColumns():fieldsForImport(sheet.columns), missing=columns.filter(column=>column.required&&!state.mapping.includes(column.key)&&!(column.key==='name'&&(derive||this.temporaryNames()||ledger))&&
      !(this.applyImportDefaults()&&hasValue(sheet.defaults[column.key])));
    const grid:ImportGridRow[]=[];
    const fieldPositions=new Map(state.mapping.map((key,index)=>[key,index]));
    const dropdownColumns=columns.filter(column=>column.kind==='dropdown');
    let inferredFee=false;
    const valid:Entry[]=[], candidates:ImportCandidate[]=[], errors:{line:number; message:string; name:string}[]=[], warnings:string[]=[];
    const tab=state.tabs[state.tab];
    if(missing.length&&!partial)errors.push({line:0,message:'Map '+missing.map(column=>column.label).join(', ')+' before importing.',name:''});
    const priceColumn=state.mapping.indexOf('price');
    const productFields=['name','sku','workbookProductId','supplierUrl','url','competitorUrl','cost','price'];
    const hasProductFields=template.collection==='products'&&state.mapping.some(key=>productFields.includes(key));
    tab.rows.slice(state.header+1).forEach((row,index)=>{
      const mapped=Object.fromEntries(state.mapping.flatMap((key,position)=>key&&row[position]?[[key,row[position]]]:[]));
      const fields=hasProductFields&&!partial?productFields:Object.keys(mapped);
      if(!fields.some(key=>{
        const cell=mapped[key];return cell&&(cell.link||!cell.formula&&hasValue(cell.value));
      }))return;
      const line=index+state.header+2;
      const values=this.newValues(this.applyImportDefaults(),sheet);
      if(this.stagedSheet())for(const key of ['platform','market','currency']){
        if(hasValue(sheet.defaults[key]))values[key]=sheet.defaults[key];
      }
      if(template.collection==='products'&&values['status']==='Approved'){
        values['status']='Draft';
        delete values[defaultsKey(sheet.id,'status')];
      }
      const explicit=new Set<string>(), unresolved:string[]=[];
      const readValue=(column:SheetColumn,raw:Value)=>{
        if(column.kind!=='dropdown'||!hasValue(raw)||matchingOption(column,raw))return raw;
        const label=String(raw);
        const key=column.key+':'+normalizedOption(raw);
        const previous=issues.get(key);
        const inherited=sheet.defaults[column.key];
        const safeDefault=column.key==='status'&&template.collection==='products'?'Draft':null;
        const defaultValue=inherited!=='Approved'?matchingOption(column,inherited)??(safeDefault??undefined):safeDefault??undefined;
        const suggestion=previous?previous.suggestion:suggestDropdownOption(raw,column.options??[],
          /risk|fragility|complexity|saturation|seasonal dependency/i.test(column.label));
        issues.set(key,{key,column,label:previous?.label??label,count:(previous?.count??0)+1,defaultValue,suggestion});
        const action=actions[key];
        if(action?.kind==='value'&&matchingOption(column,action.value)){
          preserve(column,'value',raw,values,explicit);
          warnings.push('Row '+line+' · '+column.label+' was mapped to '+action.value+'. Original value retained.');
          return action.value;
        }
        if(action?.kind==='default'&&defaultValue){
          preserve(column,'value',raw,values,explicit);
          warnings.push('Row '+line+' · '+column.label+' used the supported default '+defaultValue+'. Original value retained.');
          return defaultValue;
        }
        if(!column.required&&(action?.kind==='skip'||action?.kind==='preserve')){
          if(action.kind==='preserve')preserve(column,'value',raw,values,explicit);
          if(column.key==='status'&&template.collection==='products')values[column.key]='Draft';
          else delete values[column.key];
          delete values[defaultsKey(sheet.id,column.key)];
          warnings.push('Row '+line+' · '+column.label+(action.kind==='preserve'?' retained in an original-value text field.':' was skipped by your mapping.'));
          return null;
        }
        unresolved.push(column.label+' (“'+label+'”)');
        return null;
      };
      // Check every dropdown first so a malformed URL, number or relation cannot hide other corrections in this row.
      const dropdownValues=new Map<string,Value>();
      for(const column of dropdownColumns){
        const position=fieldPositions.get(column.key);
        const source=position===undefined?null:row[position]?.value??null;
        const override=fixes[line+':'+column.key];
        if(override!==undefined&&matchingOption(column,override)&&hasValue(source)&&!matchingOption(column,source)){
          preserve(column,'value',source,values,explicit);
          warnings.push('Row '+line+' · '+column.label+' was corrected individually. Original value retained.');
        }
        dropdownValues.set(column.key,readValue(column,override??source));
      }
      const dropdownErrors=unresolved.length?'Map unsupported values: '+unresolved.join(', ')+'.':'';
      const gridRow:ImportGridRow={line,values};
      grid.push(gridRow);
      const detectedCurrencies=new Set<string>();
      const deriveName=derive&&!hasValue(mapped['name']?.value);
      try {
        const market=worksheetMarket(tab.name);
        if(market&&!mapped['market']?.value&&!sheet.defaults['market']){
          values['market']=market;
          delete values[defaultsKey(sheet.id,'market')];
        }
        const currency=manual||selected?this.importCurrency():sheet.defaults['currency']?null:currencyFor[market];
        if(currency){
          values['currency']=currency;
          delete values[defaultsKey(sheet.id,'currency')];
        }
        if(deriveName){
          const title=workbookProductName(mapped);
          if(title){
            const limit=values['platform']==='eBay'?this.store.prefs().titleLimit:title.length;
            values['name']=title.slice(0,limit).trim();
            explicit.add('name');
            if(title.length>limit){values['sourceTitle']=title;explicit.add('sourceTitle');}
          }
        }
        for(const [position,target] of state.mapping.entries()){
          if(!target)continue;
          const cell=row[position]??emptyCell;
          const replacement=fixes[line+':'+target];
          if(!hasValue(replacement)&&!hasValue(cell.value)&&!cell.link){
            const formulaColumn=columns.find(column=>column.key===target);
            if(cell.formula&&formulaColumn){
              preserve(formulaColumn,'formula','='+cell.formula,values,explicit);
              warnings.push('Row '+line+' · '+formulaColumn.label+' has no cached formula result. The original formula was retained as text.');
            }
            continue;
          }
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
            const raw=replacement??columnValue(cell,column,sheet.template==='pakistan');
            // Some worksheets use a link column for either a URL or the product title.
            if(deriveName&&values['name']&&key==='supplierUrl'&&!hasValue(replacement)&&!cell.link&&
              typeof raw==='string'&&!/^(?:[a-z]+:\/\/|www\.)/i.test(raw))continue;
            const corrected=column.kind==='dropdown'?dropdownValues.get(column.key)??null:raw;
            const value=column.relation?this.importRelation(column,corrected):parseSheetValue(column,corrected);
            if(!hasValue(value))continue;
            values[key]=value;
            if(cell.formula&&key.startsWith('custom_')&&!hasValue(replacement)){
              preserve(column,'formula','='+cell.formula,values,explicit);
              warnings.push('Row '+line+' · '+column.label+' uses the cached result. Its original formula was retained as text.');
            }
            explicit.add(key);
            delete values[defaultsKey(sheet.id,key)];
          }
        }
        for(const column of columns.filter(item=>!state.mapping.includes(item.key)&&fixes[line+':'+item.key]!==undefined)){
          const raw=fixes[line+':'+column.key];
          const corrected=column.kind==='dropdown'?dropdownValues.get(column.key)??null:raw;
          const value=column.relation?this.importRelation(column,corrected):parseSheetValue(column,corrected);
          if(!hasValue(value))continue;
          values[column.key]=value;
          explicit.add(column.key);
          delete values[defaultsKey(sheet.id,column.key)];
        }
        const explicitCurrency=explicit.has('currency');
        if(detectedCurrencies.size>1||explicitCurrency&&detectedCurrencies.size&&!detectedCurrencies.has(String(values['currency'])))
          throw new Error('Currency symbols or codes conflict. Use the same currency for every amount in this row.');
        if(!explicitCurrency&&detectedCurrencies.size){
          values['currency']=[...detectedCurrencies][0];
          explicit.add('currency');
          delete values[defaultsKey(sheet.id,'currency')];
        }
        this.clearForeignDefaults(values,sheet);
        const cost=number(values['cost']);
        const delivered=number(values['deliveredCost']);
        const afterTax=number(values['landedWithTax']);
        if(cost!==null&&delivered!==null&&delivered>=cost){
          if(!explicit.has('shipping')){
            values['shipping']=delivered-cost;
            delete values[defaultsKey(sheet.id,'shipping')];
            explicit.add('shipping');
          }
          if(afterTax!==null&&afterTax>=delivered&&!explicit.has('tax')){
            values['tax']=afterTax-delivered;
            delete values[defaultsKey(sheet.id,'tax')];
            explicit.add('tax');
          }
        }
        if(dropdownErrors)throw new Error(dropdownErrors);
        if(gridRow.fee!==undefined)throw new Error('Choose whether Marketplace fee is a percentage or a currency amount.');
        if(!hasValue(values['name'])&&ledger&&values['order'])values['name']='COD · '+enumValue(mapped['order']?.value,'statement line '+line);
        if(!hasValue(values['name'])&&this.temporaryNames()){
          values['name']='Unidentified item · '+tab.name+' · row '+line;
          values['status']='Draft';
        }
        if(template.collection==='products'&&values['status']==='Approved'&&!partial){
          const assessment=this.store.assessResearch(values);
          if(assessment.approvalBlocked)throw new Error('Resolve the serious product risk or failed compliance review before approving.');
          if(!assessment.canApprove){
            const status=columns.find(column=>column.key==='status');
            if(status)preserve(status,'value','Approved',values,explicit);
            values['status']='On hold';
            warnings.push('Row '+line+' · Approval on hold. The workbook status was retained. '+assessment.reasons.join('. ')+'.');
          }
        }
        if(template.collection==='products'&&explicit.has('status')&&values['status']==='Archived')
          warnings.push('Row '+line+' · Archived products can be found in the Product Database with the Archived status filter.');
        if(!partial)this.validate(values,columns);
        if(this.collection()==='returns'&&values['resolution']==='Resolved')
          throw new Error('Import this return as Pending, then resolve it after reviewing the linked order.');
        if(this.collection()==='orders'&&values['item']&&['Dispatched','In transit','Delivered','Delayed','Returned','Returned to Origin','Refunded'].includes(String(values['status'])))
          throw new Error('Import as Pending without posting stock. Review the item and update the status after import.');
        const result=this.sheetProfit(values);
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
        const entry=createEntry(this.collection(),values);
        valid.push(entry);
        candidates.push({row:entry,explicit,line,file:state.name});
      } catch(error) {
        const message=errorText(error);
        gridRow.error=dropdownErrors&&message!==dropdownErrors?message+' '+dropdownErrors:message;
        errors.push({line,message:gridRow.error,name:enumValue(values['name'])});
      }
    });
    return {valid,candidates,errors,warnings,grid,inferredFee,issues:[...issues.values()],extraColumns:[...extraColumns.values()],total:grid.length};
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
    return this.displayMetric(column,row.values,row.error?null:this.sheetProfit(row.values),enumValue(row.values['currency'],'USD'));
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
    this.stagedSheet.set(null);
    this.importOriginId.set('');
    this.importDestinationId.set('');
    this.newSheetDraft.set(null);
    this.dropdownActions.set({});
    this.retainedImportColumns.set([]);
    this.setImportMode('append');
    this.identifier.set('');
    this.importFiles.set([]);
    this.fileIndex.set(0);
    this.reviewedImports.set([]);
    this.applyImportDefaults.set(true);
    this.batchTabs.set([]);
    this.batchNames.set({});
    this.temporaryNames.set(false);
    this.page.set(1);
  }
  sourceValue(line:number,key:string){
    const state=this.activeImport();
    return state?.tabs[state.tab].rows[line-1]?.[state.mapping.indexOf(key)]?.value??'';
  }
  async persistSheet(sheet:HuntingConfig,activate=false){
    try {
      await this.store.settings(current=>{
        if(!hasSavedSheet(sheetTemplate(sheet.template).collection,sheet.id,current.huntingSheets))
          throw new Error('This sheet was removed. Choose an existing sheet.');
        return {huntingSheets:[...current.huntingSheets.filter(item=>item.id!==sheet.id),sheet],
          ...(activate?this.activeChange(current,sheet.id):{})};
      });
    } catch(error){this.store.notify(error,true);throw error;}
  }
  async selectSheet(id:string) {
    if(this.saving()||this.spreadsheetBusy())return;
    await this.draftWrite;
    if(this.linkedSheet())this.linkedSheet.set(id);
    await this.store.settings(current=>this.activeChange(current,id)).catch(error=>this.store.notify(error,true));
    this.resetSheetView();
  }
  private resetSheetView(){
    this.page.set(1);this.query.set('');this.selected.set([]);this.editing.set(null);this.panel.set('');
  }
  async createSheet(duplicate=false,includeRecords=false) {
    const name=this.sheetName().trim();
    if(!name){this.store.notify('Enter a sheet name.',true);return;}
    const id=crypto.randomUUID();
    const saved=this.savedTemplates().find(template=>'saved:'+template.id===this.templateChoice());
    const base=duplicate?this.sheet():saved;
    const sheet=base?{...structuredClone(base),id,name}:makeSheet(this.templateChoice(),id,name);
    const records=includeRecords?this.source().map(row=>this.transferRecord(row,id,true)):[];
    const operation=await this.updateSheets(current=>({
      huntingSheets:[...current.huntingSheets,{...sheet,archived:false}],...this.activeChange(current,id),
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
    if(copy){
      if(row.values['status']==='Approved'&&this.store.effectiveStatus(row)!=='Approved')values['status']='On hold';
      if(effectCollections.includes(row.collection))values['sheetSnapshot']=true;
      if(row.collection==='courier-records')delete values['attachment'];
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
  readonly deletionRecords=computed(()=>this.store.sheetEntries(this.collection()).filter(row=>membership(row)===this.sheet().id));
  readonly orphanGroups=computed(()=>this.store.orphanGroups(this.collection()));
  private readonly orphanSelection=signal('');
  readonly selectedOrphan=computed(()=>this.orphanGroups().find(group=>group.id===this.orphanSelection())??this.orphanGroups()[0]);
  chooseOrphan(id:string) {this.orphanSelection.set(id);}
  canRemoveRecords() {return !['orders','returns','movements'].includes(this.collection());}
  async deleteSheet(preserve:boolean) {
    if(!this.canDeleteSheet())return;
    const sheet=this.sheet(), records=this.deletionRecords(), baseId=this.baseSheet().id;
    const location=this.collection()==='products'?'Product Database → Filters → Hunting sheet → Kept without a sheet':'All records';
    if(!preserve&&records.length&&(!this.canRemoveRecords()||
      !confirm('Permanently delete “'+sheet.name+'” and its '+records.length+' records? Export a backup first if you may need them.')))return;
    if((preserve||!records.length)&&!confirm('Delete “'+sheet.name+'”? Its records will be kept in '+location+'.'))return;
    this.saving.set(true);
    try {
      if((await this.store.sheetDrafts('tradelens-sheet-drafts:'+this.scope())).length)
        throw new Error('This sheet has drafts on this device. Save or discard those drafts before deleting the sheet.');
      await this.store.removeSheetRecords({collection:this.collection(),id:sheet.id,records,orphaned:false,preserve},current=>({
        huntingSheets:current.huntingSheets.filter(item=>item.id!==sheet.id),...this.activeChange(current,baseId),
      }));
      if(this.linkedSheet())this.linkedSheet.set(baseId);
      this.resetSheetView();
      this.store.notify(preserve?'Sheet deleted. Its records are still available in '+location+'.':'Sheet and '+records.length+' records deleted.');
    } catch(error) {this.store.notify(error,true);}
    finally {this.saving.set(false);}
  }
  async cleanOrphan(preserve:boolean) {
    const group=this.selectedOrphan();
    if(!group||this.saving()||this.changes().length||this.store.mode()==='cloud'&&!this.store.online())return;
    if(!preserve&&(!this.canRemoveRecords()||!confirm('Permanently delete these '+group.records.length+' orphaned records? Export a backup first if you may need them.')))return;
    this.saving.set(true);
    try {
      await this.store.removeSheetRecords({collection:this.collection(),id:group.id,records:group.records,orphaned:true,preserve});
      this.store.notify(preserve?'Orphaned records retained in the workspace.':group.records.length+' orphaned records deleted.');
      if(!this.orphanGroups().length)this.panel.set('');
    } catch(error) {this.store.notify(error,true);}
    finally {this.saving.set(false);}
  }
  private async updateSheets(settings:Parameters<Workspace['settings']>[0]|undefined,rows:Entry[]=[],remove:Entry[]=[]){
    if(this.saving())return false;
    this.saving.set(true);
    try {await this.store.updateHuntingSheet(settings,rows,remove);return true;}
    catch(error){this.store.notify(error,true);return false;}
    finally{this.saving.set(false);}

  }
  async renameSheet(){
    const name=this.sheetName().trim();
    if(!name)return;
    try {await this.persistSheet({...this.sheet(),name});this.sheetName.set('');}catch{}
  }
  async archiveSheet(sheet:HuntingConfig) {
    if(sheet.id===this.baseSheet().id)return;
    try {
      await this.persistSheet({...sheet,archived:!sheet.archived});
      if(sheet.id===this.activeSheetId())await this.selectSheet(this.baseSheet().id);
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
  removeColumn(index:number){
    const column=this.editing()?.columns[index];
    if(!column?.key.startsWith('custom_')||!confirm('Remove this custom column from the layout? Values remain in existing records and backups.'))return;
    this.editing.update(sheet=>sheet&&{...sheet,columns:sheet.columns.filter((_,position)=>position!==index)});
  }
  async saveTemplate(){
    const name=this.templateName().trim();
    if(!name)return;
    const template={...structuredClone(this.sheet()),id:crypto.randomUUID(),name,filter:undefined,filters:undefined,sort:undefined,archived:false};
    await this.store.settings(current=>({huntingTemplates:[...current.huntingTemplates,template]})).then(()=>{
      this.templateName.set('');this.store.notify('Template saved without records.');
    }).catch(error=>this.store.notify(error,true));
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
    try {await this.persistSheet({...edited,columns,...(edited.template==='ebay'?{shippingLayoutReviewed:true}:{})});this.panel.set('');}catch{}
  }
  chooseDefault(key:string) {
    this.defaultKey.set(key);
    this.defaultValue.set(this.sheet().defaults[key]??null);
    this.selectedDefaultMode.set(this.module()||this.sheet().template==='pakistan'||['marketRate','adRate'].includes(key)?'matching':'future');
  }
  newValues(includeDefaults=true,sheet=this.sheet()):Values {
    const prefs=this.store.prefs(), template=sheetTemplate(sheet.template);
    const values:Values={[membershipKey]:sheet.id,currency:template.defaults?.['currency']??prefs.currency,
      market:template.defaults?.['market']??prefs.market,platform:template.defaults?.['platform']??template.platform??prefs.platform,targetMargin:prefs.targetMargin};
    if(template.collection==='products'){values['status']='Draft';}
    if(template.collection==='courier-records')values['courierKind']=template.defaults?.['courierKind']??null;
    if(['pakistan','domestic-costing','international-costing','dropship-costing'].includes(template.id)){
      values['investmentBasis']='Total cost';
      values['feeBase']='Total revenue';
    }
    if(template.collection==='financial-periods'&&template.id!=='product-pnl'&&!template.id.endsWith('-blank')){
      const start=new Date(), end=new Date();
      if(template.id==='weekly-pnl'){
        start.setDate(start.getDate()-(start.getDay()+6)%7);
        end.setTime(start.getTime());end.setDate(end.getDate()+6);
      }
      if(template.id==='monthly-pnl'){
        start.setDate(1);
        end.setMonth(end.getMonth()+1,0);
      }
      values['start']=dateOnly(start);values['date']=dateOnly(end);
    }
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
      const baseCurrency=sheet.defaults['currency']??this.newValues(false,sheet)['currency'];
      if(column.kind==='currency'&&mode!=='matching'&&mode!=='future'&&this.source().some(row=>
        (mode==='all'||this.selected().includes(row.id))&&row.values['currency']!==baseCurrency))
        throw new Error('Select only records in the sheet currency before applying a money default.');
      const targets=this.source().filter(row=>mode==='all'||(mode==='selected'&&this.selected().includes(row.id))||
        (mode==='matching'&&(column.kind!=='currency'||row.values['currency']===baseCurrency)&&(row.values[marker]===JSON.stringify(row.values[key])&&
          (!hasValue(previous)||row.values[key]===previous)||!hasValue(previous)&&!hasValue(row.values[key]))));
      if(targets.length&&mode!=='matching'&&!confirm('Apply this default to '+targets.length+' saved records?'))return;
      const rows=targets.map(entry=>({...entry,values:{...entry.values,[key]:value,[marker]:JSON.stringify(value)}}));
      if(await this.updateSheets(current=>{
        if(!hasSavedSheet(sheetTemplate(sheet.template).collection,sheet.id,current.huntingSheets))
          throw new Error('This sheet was removed. Choose an existing sheet.');
        return {huntingSheets:[...current.huntingSheets.filter(item=>item.id!==sheet.id),{...sheet,defaults:{...sheet.defaults,[key]:value}}]};
      },rows)){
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
  async addFilter(){
    const rule={key:this.filterKey(),operator:this.filterOperator(),value:this.filterValue().trim()};
    if(rule.operator!=='empty'&&!rule.value)return;
    try{await this.persistSheet({...this.sheet(),filters:[...(this.sheet().filters??[]),rule]});this.page.set(1);}catch{}
  }
  async removeFilter(index:number){
    try{await this.persistSheet({...this.sheet(),filters:this.sheet().filters?.filter((_,position)=>position!==index)});this.page.set(1);}catch{}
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
    if(this.offlineDraftsReady()!==this.scope())return;
    const id=crypto.randomUUID();
    this.draftItems.update(drafts=>[{id,scope:this.scope(),values},...drafts]);
    requestAnimationFrame(()=>this.draftGrid()?.nativeElement.querySelector<HTMLElement>('[data-row="'+id+'"] [data-column="name"]')?.focus());
  }
  addLinked(){
    const product=this.linkedProduct(),order=this.linkedOrder(),quote=this.linkedCourierQuote();
    const values=this.newValues();
    if(order&&this.sheet().template==='courier-remittance'){
      this.add({...values,name:'COD · '+order.values['name'],order:order.id,currency:order.values['currency']??values['currency'],
        courierName:order.values['courier']??null,codAmount:order.values['collected']??order.values['orderAmount']??null,
        expectedSettlement:order.values['settlementDue']??null});
    }else if(order&&this.collection()==='returns'){
      this.add({...values,order:order.id,product:order.values['product']??null,currency:order.values['currency']??values['currency'],date:dateOnly()});
    }else if(quote&&this.collection()==='quotes'){
      this.add({...values,name:quote.values['name']+' · product costing',currency:quote.values['currency']??values['currency'],
        courierCost:courierQuote(quote.values).quotedTotal});
    }else if(product){
      const details:Values=this.collection()==='quotes'?{
        name:product.values['name']+' · costing',currency:product.values['currency']??values['currency'],price:product.values['price']??null,
      }:{};
      this.add({...values,...details,product:product.id,...(this.collection()==='inventory'?{name:product.values['name'],sku:product.values['sku']??null,
        supplier:product.values['supplier']??null,currency:product.values['currency']??values['currency'],
        cost:this.sheetProfit(product.values)?.landedPerUnit??null}:{})});
    }
  }
  async removeRow(row:SheetDraft){
    if(!row.previous||!confirm('Delete '+row.values['name']+'?'))return;
    this.saving.set(true);
    try{await this.store.remove(row.previous);this.toggleSelection(row.id,false);this.store.notify('Record deleted.');}
    catch(error){this.store.notify(error,true);}
    finally{this.saving.set(false);}
  }
  relationOptions(column:SheetColumn){return this.store.entries(column.relation??'').filter(row=>!row.values['originProduct']);}
  duplicate(row:SheetDraft) {
    const values=Object.fromEntries(Object.entries(row.values).filter(([key])=>!key.startsWith('sheetDefault_')));
    if(this.collection()==='courier-records')delete values['attachment'];
    this.add({...values,name:enumValue(values['name'])+' (copy)',...(effectCollections.includes(this.collection())?{sheetSnapshot:true}:{})});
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
    const sheet=this.sheet();
    const values={...row.values,[key]:value};
    delete values[defaultsKey(sheet.id,key)];
    if(key==='currency')this.clearForeignDefaults(values,sheet);
    const matches=row.previous&&Object.keys({...values,...row.previous.values}).every(key=>(values[key]??null)===(row.previous?.values[key]??null));
    if(matches)this.discard(row.id);
    else this.updateDraft({...row,values,error:undefined});
  }
  private clearForeignDefaults(values:Values,sheet:HuntingConfig){
    const currency=sheet.defaults['currency']??this.newValues(false,sheet)['currency'];
    if(values['currency']===currency)return;
    for(const column of sheet.columns.filter(item=>item.kind==='currency')){
      const marker=defaultsKey(sheet.id,column.key);
      if(values[marker]===JSON.stringify(values[column.key])){
        delete values[marker];
        values[column.key]=null;
      }
    }
  }
  resetSelectedDefaults() {
    const key=this.defaultKey();
    const value=this.sheet().defaults[key];
    if(!hasValue(value))return;
    const marker=defaultsKey(this.sheet().id,key);
    const moneyDefault=this.defaultColumn()?.kind==='currency';
    const currency=this.sheet().defaults['currency']??this.newValues(false)['currency'];
    for(const entry of this.source().filter(row=>this.selected().includes(row.id)&&(!moneyDefault||row.values['currency']===currency))){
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
    if(!hasValue(this.sheet().defaults[key]))return '';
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
  stageCourierBatch(){
    const batch=this.bulkBatch().trim(), bankRef=this.bulkBankRef().trim(), receivedOn=this.bulkReceivedOn();
    if(!batch||!bankRef||!receivedOn)return;
    const selected=this.source().filter(row=>this.selected().includes(row.id)&&row.values['sheetSnapshot']!==true);
    if(!selected.length)return;
    if(new Set(selected.map(row=>row.values['currency'])).size!==1){
      this.store.notify('Select remittance lines in one currency before allocating a single transfer.',true);return;
    }
    this.previousDrafts.set(this.draftItems());
    for(const [index,row] of selected.entries()){
      const draft=this.asDraft(row);
      this.updateDraft({...draft,values:{...draft.values,batch,bankRef,receivedOn,
        bankAmount:index===0?this.bulkBankAmount():null},error:undefined});
    }
    this.store.notify('Review the transfer reference and individual amounts, then save the changes.');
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
        if(patch.some(([field])=>field==='currency'))this.clearForeignDefaults(values,this.sheet());
        this.updateDraft({id:prior?.id??crypto.randomUUID(),scope:this.scope(),previous:prior?.previous,values});
      });
    } catch(error){event.preventDefault();this.store.notify(error,true);}
  }
  validate(values:Values,columns=this.editableColumns()) {
    for(const column of columns){
      if(column.required&&!hasValue(values[column.key]))throw new Error('Enter '+column.label+'.');
      if(hasValue(values[column.key]))values[column.key]=parseSheetValue(column,values[column.key]);
    }
    if(values['platform']==='eBay'&&this.collection()==='products'&&enumValue(values['name']).length>this.store.prefs().titleLimit)
      throw new Error('The product name exceeds the configured eBay title limit.');
    this.store.validate(this.collection(),values);
  }
  async save(rows:SheetDraft[]) {
    if(this.saving()||!rows.length)return;
    if(this.store.mode()==='cloud'&&!this.store.online()){
      await this.draftWrite;
      if(!this.draftError())this.store.notify('Drafts saved on this device. Reconnect and select Save changes to sync.');
      return;
    }
    this.saving.set(true);
    let saved=0;
    try {
      for(const row of rows){
        if(row.scope!==this.scope())break;
        try {
          const values={...row.values,[membershipKey]:this.sheet().id};
          this.validate(values);
          await this.store.save(this.collection(),values,row.previous,undefined,row.id);
          this.discard(row.id);saved++;
        } catch(error) {
          this.updateDraft({...row,error:errorText(error)});
          this.store.notify(error,true);
        }
      }
      if(saved){this.previousDrafts.set(null);if(saved===rows.length)this.store.notify(saved===1?(this.collection()==='products'?'Product saved.':'Record saved.'):saved+' records saved.');}
    } finally {this.saving.set(false);}
  }

  async loadWorkbook(event:Event) {
    const input=event.target as HTMLInputElement, files=Array.from(input.files??[]);
    input.value='';
    if(!files.length||this.spreadsheetBusy()||this.activeImport())return;
    this.cancelImport();
    this.panel.set('');
    this.spreadsheetBusy.set(true);
    const scope=this.scope();
    try {
      const workbooks:ImportFile[]=[];
      for(const file of files){
        try{workbooks.push({name:file.name,tabs:await readHuntingWorkbook(file)});}
        catch(error){throw new Error(file.name+': '+errorText(error));}
      }
      if(scope!==this.scope())return;
      const active=this.sheet();
      this.importOriginId.set(active.id);
      this.importDestinationId.set(active.id);
      this.importFiles.set(workbooks);
      const pakistan=workbooks.length===1?workbooks[0].tabs.find(tab=>tab.rows.slice(0,10).some(row=>{
        const headers=new Set(row.map(cell=>normalizeHeader(enumValue(cell.value))));
        return ['productname','researchrank','moqaslisted','demandevidencelink'].every(key=>headers.has(key));
      })):undefined;
      if(pakistan&&this.destinationCollection()==='products'&&this.moduleId()==='hunting-sheet'&&active.template!=='pakistan'){
        const existing=this.importTargetOptions().find(sheet=>sheet.template==='pakistan'&&normalizedOption(sheet.name)===normalizedOption(pakistan.name));
        if(existing)this.importDestinationId.set(existing.id);
        else{
          const draft=this.createImportDraft('pakistan',crypto.randomUUID(),pakistan.name);
          this.newSheetDraft.set(draft);
          this.stagedSheet.set(draft);
        }
      }
      this.openImportFile();
    }catch(error){this.cancelImport();this.store.notify(error,true);}
    finally{this.spreadsheetBusy.set(false);}
  }
  private openImportFile(){
    const file=this.importFiles()[this.fileIndex()];
    if(!file)return;
    this.retainedImportColumns.set([]);
    this.batchTabs.set([]);
    this.batchNames.set({});
    const pakistanTab=file.tabs.findIndex(tab=>tab.rows.slice(0,10).some(row=>{
      const headers=new Set(row.map(cell=>normalizeHeader(enumValue(cell.value))));
      return ['productname','researchrank','moqaslisted','demandevidencelink'].every(key=>headers.has(key));
    }));
    const best=file.tabs.map(tab=>this.bestHeading(tab).score);
    this.rawImport.set({...file,tab:0,header:0,mapping:[],scope:this.scope()});
    this.selectImportTab(pakistanTab>=0?pakistanTab:best.indexOf(best.reduce((max,score)=>Math.max(max,score),-1)));
  }
  setImportDestination(destination:'existing'|'new'){
    const state=this.activeImport();
    if(!state||this.fileIndex())return;
    if(destination==='new'){
      const active=this.sheet();
      const name=state.tabs.length===1&&state.tabs[0].name!=='CSV'?state.tabs[0].name:state.name.replace(/\.[^.]+$/,'');
      const draft=this.newSheetDraft()??this.createImportDraft(active.template,crypto.randomUUID(),name);
      this.newSheetDraft.set(draft);
      this.stagedSheet.set(draft);
      this.setImportMode('append');
    }else{
      this.stagedSheet.set(null);
    }
    this.retargetImport(state);
  }
  chooseImportSheet(id:string){
    const state=this.activeImport();
    if(!state||this.fileIndex()||!this.importTargetOptions().some(sheet=>sheet.id===id))return;
    this.importDestinationId.set(id);
    this.stagedSheet.set(null);
    this.retargetImport(state);
  }
  changeImportTemplate(template:string){
    const draft=this.stagedSheet(), state=this.activeImport();
    if(!draft||!state||this.fileIndex()||!this.importTargetTemplates().some(item=>item.id===template))return;
    const next=this.createImportDraft(template,draft.id,draft.name);
    this.stagedSheet.set(next);
    this.newSheetDraft.set(next);
    this.retargetImport(state);
  }
  private createImportDraft(template:string,id:string,name:string) {
    const draft=makeSheet(template,id,name), prefs=this.store.prefs();
    return {...draft,defaults:{platform:prefs.platform,market:prefs.market,currency:prefs.currency,...draft.defaults}};
  }
  changeNewSheet(key:'name'|'platform'|'market'|'currency',value:string){
    const sheet=this.stagedSheet();
    if(!sheet||this.fileIndex())return;
    const next=key==='name'?{...sheet,name:value}:{...sheet,defaults:{...sheet.defaults,[key]:value}};
    this.stagedSheet.set(next);
    this.newSheetDraft.set(next);
    if(key==='currency')this.importCurrency.set('');
  }
  private retargetImport(state:ImportState){
    this.rawImport.set({...state,scope:this.scope()});
    this.setHeader(this.bestHeading(state.tabs[state.tab]).header);
  }
  setDropdownAction(key:string,value:string){
    const kind=value==='skip'||value==='default'||value==='preserve'?value:null;
    this.dropdownActions.update(actions=>{
      const next={...actions};
      if(kind)next[key]={kind};
      else if(value.startsWith('value:'))next[key]={kind:'value',value:value.slice(6)};
      else delete next[key];
      return next;
    });
  }
  dropdownSelection(key:string){
    const action=this.dropdownActions()[key];
    return action?.kind==='value'?'value:'+action.value:action?.kind??'';
  }
  applyDropdownSuggestions(){
    const pending=this.pendingDropdownSuggestions();
    if(!pending.length)return;
    this.dropdownActions.update(actions=>{
      const next={...actions};
      for(const issue of pending)if(issue.suggestion)next[issue.key]={kind:'value',value:issue.suggestion};
      return next;
    });
  }
  dropdownResolution(issue:DropdownIssue){
    const action=this.dropdownActions()[issue.key];
    switch(action?.kind){
      case 'value':return action.value;
      case 'default':return issue.defaultValue??'';
      case 'preserve':return 'Keep as notes';
      case 'skip':return 'Skip this value';
      default:return '';
    }
  }
  private originalImportColumn(column:SheetColumn,kind:'value'|'formula',columns:SheetColumn[]):SheetColumn {
    const key='custom_import_'+kind+'_'+column.key;
    const existing=columns.find(item=>item.key===key);
    if(existing)return existing;
    const base=kind==='value'?'Original '+column.label:'Original formula for '+column.label;
    let label=base,suffix=2;
    const labels=new Set(columns.map(item=>normalizeHeader(item.label)));
    while(labels.has(normalizeHeader(label)))label=base+' ('+suffix+++')';
    return {key,label,kind:kind==='value'?'notes':'text',hidden:kind==='formula'};
  }
  keepDropdownColumnAsText(column:SheetColumn){
    const index=this.activeImport()?.mapping.indexOf(column.key)??-1;
    if(index<0)return;
    const original=this.originalImportColumn(column,'value',this.allColumns());
    if(!this.allColumns().some(item=>item.key===original.key))
      this.retainedImportColumns.update(columns=>[...columns,{...original,kind:'text'}]);
    this.mapImport(index,original.key);
  }
  async backupBeforeReplace(){
    try{
      if(this.store.mode()==='cloud')await this.store.refresh();
      const {json}=await this.store.backup();
      download('tradelens-before-sheet-replace-'+dateOnly()+'.json',json,'application/json');
    }catch(error){this.store.notify(error,true);}
  }
  reviewNextFile(){
    if(!this.activeImport()||!this.hasNextFile())return;
    const preview=this.importPreview();
    const corrections=preview.issues.flatMap(issue=>{
      const resolution=this.dropdownResolution(issue);
      return resolution?[{key:issue.key,field:issue.column.label,source:issue.label,resolution,count:issue.count}]:[];
    });
    this.reviewedImports.update(files=>[...files,{file:this.activeImport()!.name,candidates:preview.candidates,
      columns:[...this.mappedImportColumns(),...preview.extraColumns],errors:preview.errors.length,warnings:preview.warnings.length,total:preview.total,corrections}]);
    this.fileIndex.update(index=>index+1);
    this.openImportFile();
  }
  private mappedImportColumns(){
    return this.retainedImportColumns().filter(column=>this.activeImport()?.mapping.includes(column.key));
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
    this.retainedImportColumns.set([]);
    const tab=state.tabs[state.tab],mapping=this.detectMapping(tab,header);
    this.retainedImportColumns.set(this.unmatchedColumns(tab,header,mapping));
    this.rawImport.set({...state,header,mapping});
    this.page.set(1);
    this.nameFromLinks.set(this.collection()==='products'&&!mapping.includes('name')&&mapping.some(key=>['supplierUrl','url','competitorUrl'].includes(key)));
    this.importCurrency.set(this.sheet().defaults['currency']?'':currencyFor[worksheetMarket(state.tabs[state.tab].name)]??'');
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
  private unmatchedColumns(tab:IncomingTab,header:number,mapping:string[]){
    const extras:SheetColumn[]=[];
    const used=new Set(this.allColumns().map(column=>normalizeHeader(column.label)));
    const computedHeaders=new Set(this.allColumns().filter(column=>column.kind==='output').map(column=>normalizeHeader(column.label)));
    for(const [index,cell] of (tab.rows[header]??[]).entries()){
      const label=enumValue(cell.value).trim();
      if(!label||mapping[index]||computedHeaders.has(normalizeHeader(label)))continue;
      const key='custom_'+crypto.randomUUID();
      const samples=tab.rows.slice(header+1).map(row=>row[index]).filter(cell=>cell&&(hasValue(cell.value)||cell.link));
      const kind=!samples.length?'text':samples.every(cell=>cell.link||(typeof cell.value==='string'&&/^https?:/i.test(cell.value)))?'url':
        samples.every(cell=>cell.percent)?'percentage':samples.every(cell=>cell.money)?'currency':
        samples.every(cell=>typeof cell.value==='boolean')?'checkbox':samples.every(cell=>typeof cell.value==='number')?'number':'text';
      let unique=label, suffix=2;
      while(used.has(normalizeHeader(unique)))unique=label+' ('+suffix+++')';
      used.add(normalizeHeader(unique));
      mapping[index]=key;
      extras.push({key,label:unique,kind});
    }
    return extras;
  }
  retainUnmatched(){
    const state=this.activeImport();
    if(!state)return;
    const mapping=[...state.mapping];
    this.retainedImportColumns.update(columns=>[...columns,...this.unmatchedColumns(state.tabs[state.tab],state.header,mapping)]);
    this.rawImport.set({...state,mapping});
  }
  private importRelation(column:SheetColumn,value:Value) {
    if(!hasValue(value))return null;
    const needle=String(value).trim().toLowerCase();
    const options=this.relationOptions(column);
    const exact=options.find(row=>row.id===needle);
    if(exact)return exact.id;
    const matches=options.filter(row=>(column.relation==='orders'?['name','tracking']:['name','sku']).some(key=>enumValue(row.values[key]).trim().toLowerCase()===needle));
    if(matches.length===1)return matches[0].id;
    throw new Error('Use a valid and unique '+column.label+' ID, name or SKU.');
  }
  customFromImport(index:number,kind:SheetKind) {
    if(!importFieldTypes.includes(kind))return;
    const label=enumValue(this.headers()[index]?.value).trim(), state=this.activeImport();
    if(!label||!state)return;
    const staged=this.retainedImportColumns().find(column=>column.key===state.mapping[index]);
    if(staged){
      this.retainedImportColumns.update(columns=>columns.map(column=>column.key===staged.key?{...column,kind}:column));
      return;
    }
    const labels=new Set(this.allColumns().map(column=>normalizeHeader(column.label)));
    let unique=label,suffix=2;
    while(labels.has(normalizeHeader(unique)))unique=label+' ('+suffix+++')';
    const column:SheetColumn={key:'custom_'+crypto.randomUUID(),label:unique,kind};
    this.retainedImportColumns.update(columns=>[...columns,column]);
    this.mapImport(index,column.key);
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
  nameBatchSheet(index:number,name:string) {
    this.batchNames.update(names=>({...names,[index]:name}));
  }
  async importBatch() {
    const plan=this.batchPreview();
    if(!this.canImportBatch()||this.spreadsheetBusy()||this.saving()||this.changes().length)return;
    const sheets=plan.map(item=>({...item.sheet,id:crypto.randomUUID(),columns:structuredClone(item.sheet.columns)}));
    const rows=plan.flatMap((item,index)=>item.unique.map((row,position)=>{
      const values:Values={...row.values,[membershipKey]:sheets[index].id,sheetImportPosition:position+1};
      for(const field of Object.keys(values).filter(key=>key.startsWith('sheetDefault_'+item.sheet.id+'_'))){
        const key=field.slice(('sheetDefault_'+item.sheet.id+'_').length);
        values[defaultsKey(sheets[index].id,key)]=values[field];
        delete values[field];
      }
      return {...row,values};
    }));
    if(!this.confirmImportedApprovals(rows))return;
    const errors=plan.reduce((count,item)=>count+item.preview.errors.length,0);
    const duplicates=plan.reduce((count,item)=>count+item.preview.valid.length-item.unique.length,0);
    if(await this.updateSheets(current=>{
      this.checkImportNames(current.huntingSheets,sheets);
      return {huntingSheets:[...current.huntingSheets,...sheets],...this.activeChange(current,sheets[0].id)};
    },rows)){
      this.cancelImport();
      await this.selectSheet(sheets[0].id);
      this.store.notify(rows.length+' imported into '+sheets.length+' sheets, '+duplicates+' duplicates skipped, '+errors+' errors skipped.');
    }
  }
  async importWorkbook() {
    const result=this.importPlan(), mode=this.importMode(), active=this.sheet(), errors=this.importErrors();
    if(!this.activeImport()||this.hasNextFile()||!result.plan||this.spreadsheetBusy()||this.saving()||this.changes().length||
      (!this.importPreview().valid.length&&!this.reviewedImports().length))return;
    if(this.stagedSheet()&&(!active.name.trim()||this.newSheetNameConflict())||mode==='replace'&&(errors||this.replaceProtected()||!result.plan.added))return;
    const existing=this.source();
    if(!this.confirmImportedApprovals(result.plan.rows,existing))return;
    if(mode==='replace'&&!confirm('Replace '+existing.length+' saved records in “'+active.name+'” with '+result.plan.added+
      ' imported records? This removes the current records from this sheet.'))return;
    this.spreadsheetBusy.set(true);
    try {
      const imported=new Map([...this.stagedColumns().values(),...this.mappedImportColumns(),...this.importPreview().extraColumns]
        .map(column=>[column.key,column] as const));
      const columns=[...active.columns,...[...imported.values()].filter(column=>!active.columns.some(item=>item.key===column.key))];
      const staged=!!this.stagedSheet(), activate=staged||active.id!==this.activeSheetId();
      const settings:Parameters<Workspace['settings']>[0]|undefined=imported.size||activate?current=>{
        if(staged)this.checkImportNames(current.huntingSheets,[active]);
        return {
          ...(imported.size||staged?{huntingSheets:[...current.huntingSheets.filter(item=>item.id!==active.id),{...active,name:active.name.trim(),columns}]}:{}),
          ...(activate?this.activeChange(current,active.id):{}),
        };
      }:undefined;
      const existingIds=new Set(existing.map(row=>row.id));
      let position=mode==='replace'?0:existing.reduce((max,row)=>Math.max(max,number(row.values['sheetImportPosition'])??0),0);
      const rows=result.plan.rows.map(row=>existingIds.has(row.id)?row:
        {...row,values:{...row.values,sheetImportPosition:++position}});
      if(rows.length)await this.store.updateHuntingSheet(settings,rows,mode==='replace'?existing:[],
        {collection:this.collection(),sheet:active.id,existing,layout:active,creating:staged});
      const {added,updated,skipped}=result.plan;
      this.store.notify((added?added+' imported, ':updated?'':'No records added. ')+(updated?updated+' updated, ':'')+
        skipped+' duplicates skipped.'+(errors?' '+errors+' invalid rows skipped.':''));
      if(rows.length&&this.linkedSheet())this.linkedSheet.set(active.id);
      this.cancelImport();
      if(active.template==='pakistan'||activate){this.query.set('');this.page.set(1);}
    }catch(error){this.store.notify(error,true);}
    finally{this.spreadsheetBusy.set(false);}
  }
  private confirmImportedApprovals(rows:Entry[],existing:Entry[]=[]){
    const alreadyApproved=new Set(existing.filter(row=>row.values['status']==='Approved').map(row=>row.id));
    const approvals=rows.filter(row=>row.collection==='products'&&row.values['status']==='Approved'&&!alreadyApproved.has(row.id)).length;
    return !approvals||confirm('The import marks '+approvals+' products as Approved. Confirm this approval decision?');
  }
  private checkImportNames(saved:HuntingConfig[],incoming:HuntingConfig[]){
    const templates=new Set(this.templates().map(template=>template.id));
    const taken=new Set([...this.sheetList(),...saved.filter(sheet=>templates.has(sheet.template))].map(sheet=>normalizedOption(sheet.name)));
    for(const sheet of incoming){
      const name=normalizedOption(sheet.name);
      if(!name||taken.has(name))throw new Error('A sheet name is empty or already in use. Choose a different name before importing.');
      taken.add(name);
    }
  }
  async decide(row:SheetDraft,status:'Approved'|'Rejected'|'Researching'){
    if(!row.previous||!confirm(status==='Researching'?'Return this product to research?':status+' is a recorded business decision. Continue?'))return;
    const original=this.store.entries('products').find(item=>item.id===(row.values['originProduct']??row.id));
    if(!original)return;
    if(status==='Approved'){
      const assessment=this.store.assessResearch(original.values,original.id);
      if(!assessment.canApprove){
        this.store.notify('Approval on hold. '+assessment.reasons.join('. ')+'.',true);return;
      }
    }
    const now=dateOnly();
    const originalValues={...original.values,status};
    const boards=this.store.sheetEntries('products').filter(item=>item.values['originProduct']===original.id&&item.values['status']!=='Archived');
    const changes:Entry[]=[{...original,values:originalValues}];
    if(status==='Researching'){
      changes.push(...boards.map(item=>({...item,values:{...item.values,status:'Archived'}})));
    }else{
      const existing=boards.find(item=>item.values['status']===status);
      changes.push(...boards.filter(item=>item!==existing).map(item=>({...item,values:{...item.values,status:'Archived'}})));
      if(!existing){
        const data={...originalValues} as Values;
        delete data['attachment'];
        const values:Values={...data,originProduct:original.id,[membershipKey]:status==='Approved'?'default-approved-products':'default-rejected-products',
          [status==='Approved'?'approvedOn':'rejectedOn']:now};
        for(const key of Object.keys(values).filter(key=>key.startsWith('sheetDefault_')))delete values[key];
        changes.push(createEntry('products',values));
      }
    }
    if(await this.updateSheets(undefined,changes)){
      this.rowActions.set('');
      this.store.notify(status==='Researching'?'Returned to research.':status+' decision saved.');
    }
  }
  sheetProfit(values:Values){
    const modeled=['pakistan','domestic-costing','international-costing','dropship-costing'].includes(this.sheet().template);
    return profit({...values,quantity:1,...(modeled?{investmentBasis:'Total cost',feeBase:'Total revenue'}:{})},this.store.prefs().targetMargin);
  }
  domainMetrics(values:Values,id?:string):Values{
    const collection=this.collection();
    if(collection==='inventory'&&id){
      const stock={id,collection,values,created:'',updated:''};
      return {...stockMetrics(stock,this.store.entries('movements'),this.store.stock(id))};
    }
    if(collection==='advertising')return advertisingMetrics(values);
    if(collection==='orders')return {outstanding:outstandingCod(values,this.operatingCourierRows().filter(row=>row.values['order']===id)),settlementIdentity:values['settlementId']??null};
    if(collection==='courier-records'){
      const kind=values['courierKind'];
      if(kind==='quote'||kind==='agreement')return {...courierQuote(values),attachment:values['attachment']??null};
      if(kind==='performance')return courierPerformance(values);
      if(kind==='remittance'){
        const linked=this.store.entries('orders').find(row=>row.id===values['order'])?.values;
        return {...remittanceMetrics(values,this.operatingCourierRows(),id),linkedTracking:linked?.['tracking']??null,
          linkedProduct:linked?.['product']??null,linkedDispatch:linked?.['dispatch']??null,linkedDelivery:linked?.['delivered']??null};
      }
      return {attachment:values['attachment']??null};
    }
    if(collection==='financial-periods')return financialPeriod(values,this.operationalRows())??{};
    if(collection==='suppliers')return {age:storeAgeMonths(values['opened'])};
    if(collection==='competitors')return {deliveredPrice:competitorAssessment(values).delivered};
    if(collection==='products'||collection==='quotes'){
      const result=this.sheetProfit(values),assessment=this.store.assessResearch(values,id);
      const quantity=number(values['purchaseQuantity']);
      const invested=result&&quantity!==null?result.landedPerUnit*quantity:null;
      return {inventoryCapital:invested,landedBatch:invested,completeness:assessment.completeness,productScore:assessment.quality.value,
        estimatedReturnAllowance:result?.returnAllowance??null,
        maxSourceCost:assessment.costingComplete?assessment.market.base?.maxCost??null:null,
        baseProfitMargin:assessment.costingComplete?assessment.market.base?.margin??null:null,
        downsideProfitMargin:assessment.costingComplete?assessment.market.downside?.margin??null:null,
        approvalReasons:assessment.reasons.join(' · ')||assessment.action,
        verdict:assessment.verdict,financialStatus:!result?'Enter price and cost':!assessment.costingComplete?'Costing incomplete':result.unit<=0?'Estimated loss or break-even':
          assessment.lowMargin?'Below target at market price':assessment.market.base?'Meets target margin':'Market price unverified'};
    }
    return {};
  }
  metricHint(key:string){
    return ({
      marketplaceFee:'Fee base × marketplace fee rate + fixed marketplace fee, or the entered amount override.',
      advertisingTotal:'Fee base × advertising rate + fixed advertising, or the acquisition cost override.',
      landed:'Source price plus supplier shipping, fixed tax, duty and inbound clearance.',
      fulfillmentCost:'Enter the outbound fulfillment charge, or zero if none. This amount overrides the separate courier charge.',
      maxSourceCost:'Largest source price that meets the target margin at the comparable delivered price.',
      totalCost:'All estimated fixed and percentage costs per unit.',
      estimatedReturnAllowance:'Manual allowance, or expected return rate × net loss per return. Enter damage allowance separately for losses not included in returns.',
      productScore:'Points earned from documented criteria. Research completeness shows how much evidence is available.',
      unit:'Revenue per unit minus all estimated expenses per unit.',
      margin:'Profit divided by revenue, expressed as a percentage.',
      roi:'Profit divided by the selected invested cost, expressed as a percentage.',
      breakEven:'Minimum listing price required to cover the estimated costs.',
      targetPrice:'Listing price required to reach the target profit margin.',
      minimumProfitPrice:'Lowest price in increments of 0.01 with positive estimated profit.',
    } as Record<string,string>)[key]??'';
  }
  sheetCellValue(row:SheetDraft,column:SheetColumn) {
    return column.key==='status'&&row.previous&&row.values['status']===row.previous.values['status']
      ?this.store.effectiveStatus({...row.previous,values:row.values}):row.values[column.key]??'';
  }
  costingHint(column:SheetColumn,values:Values,result:ReturnType<typeof profit>) {
    const hint=this.metricHint(column.key);
    return result&&!column.formula?hint+' '+(costsReviewed(values,result)?'Costs reviewed.':'Preliminary estimate. Review applicable costs.') : hint;
  }
  metric(column:SheetColumn,values:Values,result:ReturnType<typeof profit>,metrics=this.domainMetrics(values),id?:string):Value {
    if(column.key==='recordId')return id??null;
    if(Object.hasOwn(metrics,column.key))return metrics[column.key];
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
      case 'maxAcquisition':return result.maxAcquisition;
      case 'estimatedRoas':return result.estimatedRoas;
      case 'minimumProfitPrice':return result.minimumProfitPrice;
      default:return null;
    }
  }
  displayMetric(column:SheetColumn,values:Values,result:ReturnType<typeof profit>,currency:string,metrics?:Values,id?:string) {
    const value=this.metric(column,values,result,metrics,id);
    if(value===null)return this.module()||this.sheet().template==='pakistan'?'N/A':'—';
    if(typeof value!=='number')return String(value);
    if(column.format==='percent'||['roi','margin'].includes(column.key))return value.toFixed(2)+'%';
    return column.formula||column.format==='number'?value.toLocaleString(undefined,{maximumFractionDigits:4}):amount(value,currency);
  }
  async exportWorkbook(blank=false) {
    if(this.spreadsheetBusy())return;
    const source=blank?[]:this.exportScope()==='selected'?this.source().filter(row=>this.selected().includes(row.id)):
      this.exportScope()==='all'?this.source():this.filtered();
    if(!blank&&!source.length)return;
    const columns=this.exportFields()==='all'&&!blank?this.allColumns():this.columns();
    this.spreadsheetBusy.set(true);
    try {
      const data=source.map(({values,id})=>{
        const result=this.sheetProfit(values);
        return columns.map(column=>column.kind==='output'?this.metric(column,values,result,this.domainMetrics(values,id),id):values[column.key]??null);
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
  canLeave(){return !this.saving()&&(!this.draftError()||confirm('Leave with drafts the browser could not save?'));}
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(event:BeforeUnloadEvent){if(this.draftError()||this.saving())event.preventDefault();}
}
