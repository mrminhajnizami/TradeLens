import { defaultHuntingSheet, makeSheet, sheetTemplate } from './sheet-config';
import { UrlInput } from './url-input';
import { Component, DestroyRef, HostListener, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormControl, FormRecord, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Workspace } from './workspace';
import { amount, dateOnly, enumValue, currencyFor, type Entry, type Value, type Values } from './model';
import { allFields, schemas, type Field } from './schema';
import { competitorAssessment, productPrefill, qualityLabel, supplierAssessment } from './decision';
import { adMetrics, profit } from './finance';
import { download } from './files';
import { presetValues } from './fee-presets';

@Component({selector:'tl-editor',imports:[DatePipe,ReactiveFormsModule,RouterLink,LucideAngularModule,UrlInput],templateUrl:'./editor.html'})
export class Editor {
  readonly collection = input.required<string>();
  readonly id = input.required<string>();
  readonly store = inject(Workspace);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly schema = computed(()=>schemas[this.collection()]);
  readonly row = computed(()=>this.store.sheetEntries(this.collection()).find(row=>row.id===this.id()));
  readonly advanced = signal(false);
  readonly form = new FormRecord<FormControl<Value>>({});
  readonly values = signal<Values>({});
  readonly pending = signal(false);
  readonly error = signal('');
  readonly draft = signal(false);
  readonly amount = amount;
  readonly text = enumValue;
  readonly calculation = computed(()=>profit(this.values(),this.store.prefs().targetMargin));
  readonly decision = computed(()=>this.store.assessResearch(this.values(),this.collection()==='products'?this.row()?.id:undefined));
  readonly rating = computed(()=>this.decision().quality);
  readonly qualityLabel = qualityLabel;
  readonly supplierEvidence = computed(()=>supplierAssessment(this.values()));
  readonly competitorEvidence = computed(()=>competitorAssessment(this.values()));
  readonly reusableDetails = computed(()=>{
    const product=this.store.entries('products').find(row=>row.id===this.values()['product']);
    return product?productPrefill(this.collection(),product.values,this.values()):{};
  });
  readonly canUseProductDetails = computed(()=>Object.keys(this.reusableDetails()).length>0);
  useProductDetails() {this.form.patchValue(this.reusableDetails());}
  readonly metrics = computed(()=>Object.entries(adMetrics(this.values())));
  readonly selection = computed(()=>this.schema().sections.filter((_group,index)=>this.collection()!=='products' || index===0 || this.advanced()));
  readonly titleLimit = computed(()=>this.values()['platform']==='eBay'?this.store.prefs().titleLimit:null);
  readonly repeatedWords = computed(()=> {
    const words: string[] = enumValue(this.values()['name']).toLowerCase().match(/\p{L}{3,}/gu) ?? [];
    return [...new Set(words.filter((word,index)=>words.indexOf(word)!==index))];
  });
  readonly missingListing = computed(()=>['description','category','price','quantity','shippingPolicy','returnPolicy'].filter(key=>this.values()[key]==null || this.values()[key]===''));
  readonly snapshot = computed(() => {
    const values = this.values();
    if (values['limit']==null || values['listings']==null || values['limit']==='' || values['listings']==='') return null;
    return Math.max(0,Number(values['limit'])-Number(values['listings']));
  });
  private loaded = '';
  private timer?:ReturnType<typeof setTimeout>;
  readonly unsaved = signal(false);
  private baseline?:Entry;
  private revision='';
  private draftToken?:string;
  readonly initializing = signal(true);

  constructor() {
    inject(DestroyRef).onDestroy(()=>{
      clearTimeout(this.timer);
      if(this.unsaved() && !this.draft()) this.persistDraft(this.loaded,this.values());
    });
    effect(()=>{
      if (!this.store.ready()) return;
      const key = this.draftKey();
      const found = this.row();
      const preferences = this.store.prefs();
      if (key===this.loaded) return;
      if(this.unsaved() && !this.draft() && this.loaded) this.persistDraft(this.loaded,this.values());
      this.loaded = key;
      this.draftToken=undefined;
      this.unsaved.set(false);
      this.initializing.set(true);
      clearTimeout(this.timer);
      this.error.set('');
      void this.store.draft(key).catch(error=>{this.store.notify(error,true);return null;}).then(cached=>{
        if (key!==this.loaded) return;
        const defaults:Values = {currency:preferences.currency,market:preferences.market,platform:preferences.platform,
          status:this.collection()==='tasks'?'Open':'Draft',targetMargin:preferences.targetMargin};
        const params = this.route.snapshot.queryParamMap;
        const sheetId=params.get('sheet');
        const sheet=preferences.huntingSheets.find(item=>item.id===sheetId)??(sheetId==='main'?defaultHuntingSheet:sheetId==='default-stock-purchases'?makeSheet('stock-purchases',sheetId,'Inventory purchases'):undefined);
        if(this.id()==='new'&&sheet&&!sheet.archived&&sheetTemplate(sheet.template).collection===this.collection()){
          defaults['huntingSheetId']=sheet.id;
          for(const [field,value] of Object.entries(sheet.defaults)){
            if(value==null)continue;
            defaults[field]=value;
            defaults['sheetDefault_'+sheet.id+'_'+field]=JSON.stringify(value);
          }
        }
        for (const key of ['product','supplier','item']) if (params.has(key)) defaults[key]=params.get(key);
        if(this.id()==='new'&&sheet?.template==='stock-purchases'&&defaults['item']){
          const inventory=this.store.entries('inventory').find(row=>row.id===defaults['item']);
          if(inventory){
            defaults['name']='Purchase · '+inventory.values['name'];
            defaults['currency']=inventory.values['currency']??preferences.currency;
            defaults['cost']=inventory.values['cost']??null;
            defaults['date']=dateOnly();
          }
        }
        const source = cached?.values ?? (found ? {...found.values} : defaults);
        this.baseline=found;
        this.revision=cached?.revision || found?.updated || '';
        this.unsaved.set(!!cached);
        this.draft.set(!!cached);
        this.advanced.set(!!found || params.get('advanced')==='true');
        for (const field of Object.keys(this.form.controls)) this.form.removeControl(field,{emitEvent:false});
        for (const field of allFields(this.collection())) {
          this.form.addControl(field.key,new FormControl<Value>(source[field.key] ?? (field.kind==='check'?false:null)),{emitEvent:false});
        }
        this.values.set({...source,...this.form.getRawValue()});
        this.initializing.set(false);
        if (found && !found.demo && this.store.mode()==='local') {
          const recent = preferences.recent;
          if (recent[0]!==found.id) void this.store.settings({recent:[found.id,...recent.filter(id=>id!==found.id)].slice(0,20)}).catch(error=>this.store.notify(error,true));
        }
      });
    });
    this.form.valueChanges.subscribe(()=>{
      const raw = this.form.getRawValue();
      const previous = this.values();
      if (this.id()==='new' && raw['market']!==previous['market'] && typeof raw['market']==='string') {
        const currency = currencyFor[raw['market']];
        if (currency) {
          this.form.controls['currency']?.setValue(currency,{emitEvent:false});
          raw['currency']=currency;
        }
      }
      const values={...previous,...raw};
      for(const key of Object.keys(values).filter(key=>key.startsWith('sheetDefault_'))){
        const field=key.slice(key.indexOf('_',13)+1);
        if(raw[field]!==previous[field]&&Object.hasOwn(raw,field))delete values[key];
      }
      this.values.set(values);
      this.error.set('');
      clearTimeout(this.timer);
      this.unsaved.set(true);
      this.draft.set(false);
      this.draftToken=this.store.bufferDraft(this.loaded,{values,revision:this.revision});
      this.timer=setTimeout(()=>this.persistDraft(this.loaded,this.values()),450);
    });
  }
  applyFee(id:string) {
    const preset=this.store.prefs().feePresets.find(item=>item.id===id);
    if(preset) this.form.patchValue(presetValues(preset));
  }
  draftKey() {
    return 'tradelens-draft:'+this.store.mode()+':'+(this.store.mode()==='cloud'?this.store.identity():this.store.demo()?'demo':'local')+':'+this.collection()+':'+this.id()+
      (this.id()==='new'&&this.route.snapshot.queryParamMap.get('sheet')?':'+this.route.snapshot.queryParamMap.get('sheet'):'');
  }
  private persistDraft(key:string,values:Values) {
    if(!this.draftToken)return;
    void this.store.flushDraft(key,this.draftToken).then(()=>{
      if(key===this.loaded && values===this.values() && this.unsaved()) this.draft.set(true);
    }).catch(error=>this.store.notify(error,true));
  }
  @HostListener('window:pagehide')
  flushOnExit() {
    if(this.loaded&&this.unsaved()&&!this.draft())this.persistDraft(this.loaded,this.values());
  }
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(event:BeforeUnloadEvent) {
    if(this.pending() || this.unsaved() && !this.draft()) event.preventDefault();
  }
  canLeave() {
    if(this.pending()) return false;
    return !this.unsaved() || confirm(this.draft() ? 'Leave this form? You can return to its local draft.' : 'Leave with unsaved changes?');
  }
  async discardDraft() {
    if(!confirm('Discard your form changes and reopen the saved record?')) return;
    clearTimeout(this.timer);
    try {
      await this.store.removeDraft(this.draftKey());
      this.unsaved.set(false);
      location.reload();
    } catch(error) {this.store.notify(error,true);}
  }
  options(field:Field) {
    return this.store.entries(field.relation ?? '').map(row=>({id:row.id,name:enumValue(row.values['name'])}));
  }
  linked(collection:string) {
    return this.store.entries(collection).filter(row=>row.values['product']===this.id());
  }
  async save(asDraft=false) {
    if (this.pending()) return;
    this.pending.set(true);
    this.error.set('');
    try {
      const values: Values = {...this.values(),attachment:this.row()?.values['attachment']??null};
      if (asDraft) values['status']='Draft';
      if (this.titleLimit() && enumValue(values['name']).length > this.titleLimit()!) throw new Error('The listing title exceeds the configured eBay limit.');
      const baseline=this.baseline;
      if(baseline && baseline.updated!==this.revision) throw new Error('This record changed after the draft was created. Copy your changes, then select Discard form draft to reopen the latest version.');
      const row = await this.store.save(this.collection(),values,baseline);
      clearTimeout(this.timer);
      this.unsaved.set(false);
      this.baseline=row;
      this.revision=row.updated;
      try {
        await this.store.removeDraft(this.draftKey());
        this.store.notify(asDraft?'Draft saved.':'Record saved.');
      } catch {
        this.store.notify('Record saved. The browser could not remove the form draft.',true);
      }
      this.draft.set(false);
      this.pending.set(false);
      if (this.id()==='new') await this.router.navigate(['/',row.collection,row.id],{replaceUrl:true});
    } catch(error) {
      this.error.set(error && typeof error==='object' && 'message' in error ? String(error.message) : String(error));
    } finally {this.pending.set(false);}
  }
  async action(action:'archive'|'restore'|'duplicate'|'delete') {
    const row = this.row(); if (!row || this.pending()) return;
    if (action==='delete' && !confirm('Permanently delete “'+enumValue(row.values['name'])+'”?')) return;
    this.pending.set(true);
    try {
      if (action==='delete') {
        await this.store.remove(row);
        this.unsaved.set(false);
        clearTimeout(this.timer);
        await this.store.removeDraft(this.draftKey());
        this.pending.set(false);
        await this.router.navigate(['/',row.collection]);
      } else if (action==='duplicate') {
        const duplicate = await this.store.save(row.collection,{...row.values,name:enumValue(row.values['name'])+' (copy)',status:'Draft'});
        this.pending.set(false);
        await this.router.navigate(['/',row.collection,duplicate.id]);
      } else {
        const status = action==='archive'?'Archived':enumValue(row.values['beforeArchive'],'Draft');
        this.baseline=await this.store.save(row.collection,{...row.values,status,beforeArchive:row.values['status']},row);
        this.revision=this.baseline.updated;
        this.form.controls['status']?.setValue(status,{emitEvent:false});
        this.values.update(values=>({...values,status}));
      }
      this.store.notify(action==='duplicate'?'Record duplicated.':action==='archive'?'Product archived.':action==='restore'?'Product restored.':'Record deleted.');
    } catch(error) {this.store.notify(error,true);}
    finally {this.pending.set(false);}
  }
  async upload(event:Event) {
    const input=event.target as HTMLInputElement;
    const file=input.files?.[0],row=this.row();
    if(!file||!row)return;
    try {
      this.baseline=await this.store.attach(row,file);
      this.revision=this.baseline.updated;
      this.store.notify('Attachment saved.');
    }
    catch(error){this.store.notify(error,true);}
    finally{input.value='';}
  }
  async downloadAttachment() {
    const row=this.row();
    if(!row)return;
    try {
      const blob=await this.store.attachment(row);
      download(enumValue(row.values['attachment'],'attachment'),await blob.arrayBuffer(),blob.type);
    } catch(error){this.store.notify(error,true);}
  }
  async copy(key:string) {
    try {await navigator.clipboard.writeText(enumValue(this.values()[key]));this.store.notify('Copied to clipboard.');}
    catch (error) {this.store.notify(error,true);}
  }
  listingTemplate() {
    const title = enumValue(this.values()['name'],'Item');
    this.form.controls['description']?.setValue(title+'\n\nCondition and item specifics\n\nWhat’s included\n\nShipping and returns');
  }
}
