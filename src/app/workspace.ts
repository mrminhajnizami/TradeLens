import { hasSavedSheet, orphanedSheet, retainedSheetId, sheetMembership, type HuntingConfig, type SheetImportMapping, type SheetPreset } from './sheet-config';
import { Injectable, computed, signal } from '@angular/core';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createEntry, dateOnly, number, type Entry, type Values } from './model';
import { allFields, schemas } from './schema';
import { validateCourierRecord, validateRemittanceLedger } from './courier';
import { orderAmount } from './operations';
import { researchAssessment } from './decision';
import { approvalBlocked, defaultTargetMargin, inventoryBalance } from './finance';
import { productCriteria } from './product-selection';
import { validatePreset, type FeePreset } from './fee-presets';

interface Database extends DBSchema {
  entries: {key:string; value:Entry};
  prefs: {key:string; value:unknown};
  files: {key:string; value:StoredFile};
}
interface StoredFile {id:string; name:string; type:string; data:Blob;}
interface SheetRemoval {collection:string; id:string; records:Entry[]; orphaned:boolean; preserve:boolean;}
interface SheetImportScope {collection:string; sheet:string; existing:Entry[]; layout:HuntingConfig; creating?:boolean;}
const layoutContent=(layout:HuntingConfig)=>JSON.stringify(layout,(_key,value:unknown)=>
  isObject(value)?Object.fromEntries(Object.entries(value).sort(([left],[right])=>left.localeCompare(right))):value);
interface BackupFile {id:string; name:string; type:string; data:string;}
const allowedFiles = ['application/pdf','image/png','image/jpeg','image/webp','text/plain'];
const maxAttachmentSize = 5_000_000;
export type Theme = 'light'|'dark'|'system';
const databaseVersion = 2;
const maxBackupSize = 30_000_000;
class WorkspaceDatabase {
  private connection?:Promise<IDBPDatabase<Database>>;

  get() {
    if(this.connection)return this.connection;
    let opening:Promise<IDBPDatabase<Database>>;
    const invalidate=()=>{if(this.connection===opening)this.connection=undefined;};
    const open=(version?:number)=>openDB<Database>('tradelens',version,{
      upgrade(database,previousVersion) {
        if(previousVersion<1){
          database.createObjectStore('entries',{keyPath:'id'});
          database.createObjectStore('prefs');
        }
        if(previousVersion<2)database.createObjectStore('files',{keyPath:'id'});
      },
      blocking(_oldVersion,_newVersion,event){
        invalidate();
        (event.target as IDBDatabase).close();
      },
      terminated:invalidate,
    });
    opening=open(databaseVersion).catch(error=>{
      if(error?.name!=='VersionError')throw error;
      return open();
    }).then(database=>{
      if((['entries','prefs','files'] as const).some(store=>!database.objectStoreNames.contains(store))){
        database.close();
        throw new Error('The browser database is missing a required TradeLens store.');
      }
      return database;
    }).catch(error=>{invalidate();throw error;});
    return this.connection=opening;
  }

  async run<T>(operation:(database:IDBPDatabase<Database>)=>Promise<T>,retryInterrupted=false):Promise<T> {
    const opening=this.get();
    const database=await opening;
    try {return await operation(database);}
    catch(error){
      const stale=opening!==this.connection;
      if(!(error instanceof DOMException)||error.name!=='InvalidStateError'&&
        !(retryInterrupted&&['AbortError','UnknownError'].includes(error.name)))throw error;
      if(!stale){
        this.connection=undefined;
        database.close();
      }
      return operation(await this.get());
    }
  }
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const isObject = (value:unknown):value is Record<string,unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export function validEntry(value:unknown):value is Entry {
  return isObject(value) && typeof value['id'] === 'string' && uuid.test(value['id']) &&
    typeof value['collection'] === 'string' && Object.hasOwn(schemas, value['collection']) &&
    typeof value['created'] === 'string' && Number.isFinite(Date.parse(value['created'])) &&
    typeof value['updated'] === 'string' && Number.isFinite(Date.parse(value['updated'])) &&
    (value['demo'] === undefined || typeof value['demo'] === 'boolean') &&
    isObject(value['values']) && typeof value['values']['name'] === 'string' && !!value['values']['name'].trim() &&
    Object.values(value['values']).every(item => item === null || typeof item === 'string' || typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item)));
}
interface Preferences {
  currency:string; market:string; platform:string; targetMargin:number; priceAlert:number; titleLimit:number;
  score:Values; scoreVersion:number; scores:Record<number,Values>; columns:Record<string,string[]>;
  presets:Record<string,Record<string,string>>; read:string[]; recent:string[]; feePresets:FeePreset[];
  lastBackup:string; analysis:Record<string,Values>;
  huntingSheets:HuntingConfig[]; huntingMappings:SheetImportMapping[]; huntingPresets:SheetPreset[]; huntingActive:string; huntingModuleActive:Record<string,string>; huntingTemplates:HuntingConfig[];
}
export const defaults: Preferences = {
  currency:'USD',market:'USA',platform:'eBay',targetMargin:defaultTargetMargin,priceAlert:10,titleLimit:80,
  score:{},scoreVersion:1,scores:{1:{}},columns:{},presets:{},read:[],recent:[],feePresets:[],lastBackup:'',analysis:{},huntingSheets:[],huntingMappings:[],huntingPresets:[],huntingActive:'main',huntingModuleActive:{},huntingTemplates:[],
};

export interface WorkspaceBackup {
  entries:Entry[];
  files:StoredFile[];
  settings?:Preferences;
  theme?:Theme;
  exportedAt?:string;
}
export interface EditorDraft { values:Values; revision:string; }
const primitive = (value:unknown) => value === null || ['string','boolean'].includes(typeof value) || typeof value === 'number' && Number.isFinite(value);
const listOfStrings = (value:unknown) => Array.isArray(value) && value.every(item=>typeof item==='string');
const mapOf = (value:unknown,predicate:(item:unknown)=>boolean) => isObject(value) && Object.values(value).every(predicate);
const dateString = (value:unknown):value is string => typeof value==='string' && Number.isFinite(Date.parse(value));
const isTheme = (value:unknown):value is Theme => value==='light'||value==='dark'||value==='system';
function backupPreferences(value:unknown):Preferences {
  if(!isObject(value)) throw new Error('Invalid backup settings.');
  const settings={...defaults,...Object.fromEntries(Object.entries(value).filter(([key])=>Object.hasOwn(defaults,key)))};
  if(!['currency','market','platform','lastBackup','huntingActive'].every(key=>typeof settings[key as keyof Preferences]==='string') ||
    !['targetMargin','priceAlert','titleLimit','scoreVersion'].every(key=>Number.isFinite(settings[key as keyof Preferences])) ||
    !mapOf(settings.score,primitive) || !mapOf(settings.scores,item=>mapOf(item,primitive)) ||
    !mapOf(settings.analysis,item=>mapOf(item,primitive)) || !mapOf(settings.columns,listOfStrings) || !mapOf(settings.presets,item=>mapOf(item,value=>typeof value==='string')) ||
    !listOfStrings(settings.read) || !listOfStrings(settings.recent) || !Array.isArray(settings.feePresets)) {
    throw new Error('Invalid backup settings.');
  }
  if(!Array.isArray(settings.huntingSheets)||!Array.isArray(settings.huntingTemplates)||!mapOf(settings.huntingModuleActive,id=>typeof id==='string')||![...settings.huntingSheets,...settings.huntingTemplates].every(sheet=>isObject(sheet)&&typeof sheet.id==='string'&&
    typeof sheet.name==='string'&&typeof sheet.template==='string'&&mapOf(sheet.defaults,primitive)&&Array.isArray(sheet.columns)&&
    sheet.columns.every(column=>isObject(column)&&typeof column.key==='string'&&typeof column.label==='string'&&typeof column.kind==='string'))||
    !Array.isArray(settings.huntingMappings)||!settings.huntingMappings.every(mapping=>isObject(mapping)&&
      typeof mapping.name==='string'&&mapOf(mapping.columns,value=>typeof value==='string')&&['','percent','amount'].includes(mapping.feeUnit))||
    !Array.isArray(settings.huntingPresets)||!settings.huntingPresets.every(preset=>isObject(preset)&&typeof preset.id==='string'&&
      typeof preset.name==='string'&&typeof preset.source==='string'&&typeof preset.verified==='string'&&mapOf(preset.values,primitive)))
    throw new Error('Invalid hunting sheet settings in backup.');
  settings.feePresets.forEach(preset=>{
    if(!isObject(preset) || typeof preset.id!=='string' || typeof preset.name!=='string' || typeof preset.marketplace!=='string' || !['Total revenue','Item price'].includes(preset.feeBase)) throw new Error('Invalid backup fee preset.');
    validatePreset(preset);
  });
  return settings;
}

@Injectable({providedIn:'root'})
export class Workspace {
  private readonly database = new WorkspaceDatabase();
  private localRead=0;
  private cloudRevision=0;
  private readonly draftWrites=new Map<string,Promise<void>>();
  private readonly pendingDrafts=new Map<string,string>();
  private readonly local = signal<Entry[]>([]);
  private readonly cloudRows = signal<Entry[]>([]);
  private client?:SupabaseClient;
  private initializedCloud?:Promise<void>;
  private accountId='';
  private preferencesVersion=0;
  readonly localChosen=signal(false);
  readonly recovery=signal(new URLSearchParams(location.hash.slice(1)).get('type')==='recovery');
  readonly sessionExpired=signal(false);
  readonly lastSync=signal('');
  readonly syncError=signal('');
  private queue = Promise.resolve();
  private readonly channel = typeof BroadcastChannel==='undefined'?null:new BroadcastChannel('tradelens-updates');
  readonly ready = signal(false);
  readonly online = signal(navigator.onLine);
  readonly mode = signal<'local'|'cloud'>('local');
  readonly demo = signal(false);
  readonly dashboardPeriod = signal('Last 30 Days');
  readonly identity = signal('');
  readonly cloudConfigured = signal(false);
  readonly googleSignIn = signal(false);
  readonly prefs = signal<Preferences>(defaults);
  readonly theme = signal<Theme>('system');
  readonly dark = signal(document.documentElement.dataset['theme'] === 'dark');
  readonly message = signal<{text:string; error:boolean}|null>(null);
  readonly visible = computed(() => this.mode() === 'cloud' ? this.cloudRows() : this.cloudConfigured()&&!this.localChosen()?[]:this.local().filter(row => !!row.demo === this.demo()));
  private notificationTimer?:ReturnType<typeof setTimeout>;

  constructor() {
    for(const event of ['online','offline']) window.addEventListener(event,()=>this.online.set(navigator.onLine));
    try {
      const saved = localStorage.getItem('tradelens-theme');
      if (saved === 'light' || saved === 'dark') this.theme.set(saved);
    } catch {}
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());
    this.applyTheme();
    this.channel?.addEventListener('message',event=>{
      if(event.data==='local')void this.reloadLocal().catch(error=>this.notify(error,true));
      else if(this.mode()==='cloud'&&this.online()&&event.data?.cloud===this.accountId)
        void this.refresh().catch(()=>{});
    });
    void this.load();
    window.addEventListener('focus',()=>{if(this.mode()==='cloud'&&this.online())void this.refresh().catch(()=>{});});
    window.addEventListener('online',()=>{if(this.mode()==='cloud')void this.refresh().catch(()=>{});});
  }

  private async load() {
    const authCallback=new URLSearchParams(location.hash.slice(1)).has('access_token')||new URLSearchParams(location.search).has('code');
    try {
      const [rows,prefs,demo,mode] = await this.database.run(database=>Promise.all([database.getAll('entries'),database.get('prefs','settings'),database.get('prefs','demo'),database.get('prefs','mode')]));
      this.local.set(rows);
      if (isObject(prefs)) this.prefs.set({...defaults,...prefs});
      this.demo.set(demo === true);
      this.localChosen.set(mode==='local'||rows.some(row=>!row.demo));
      await this.setupCloud();
      if(this.identity()&&(mode!=='local'||authCallback)&&!this.recovery())await this.enterCloud();
    } catch (error) {
      this.notify(error,true);
    } finally {
      this.ready.set(true);
    }
  }
  entries(collection:string) { return this.visible().filter(row => row.collection === collection && row.values['sheetSnapshot']!==true && !(collection==='products'&&row.values['originProduct'])); }
  readonly productsInSheets=computed(()=>this.entries('products').filter(row=>
    hasSavedSheet('products',sheetMembership(row),this.prefs().huntingSheets)));
  sheetEntries(collection:string){return this.visible().filter(row=>row.collection===collection);}

  notify(message:unknown,error=false) {
    clearTimeout(this.notificationTimer);
    const description = message && typeof message === 'object' && 'message' in message ? String(message.message) : String(message);
    this.message.set({text:description,error});
    this.notificationTimer = setTimeout(() => this.message.set(null),error ? 8500 : 4200);
  }
  setTheme(theme:Theme) {
    this.theme.set(theme);
    try {localStorage.setItem('tradelens-theme',theme);} catch {}
    this.applyTheme();
  }
  private applyTheme() {
    const dark = this.theme() === 'dark' || this.theme() === 'system' && matchMedia('(prefers-color-scheme: dark)').matches;
    this.dark.set(dark);
    document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';
  }
  private draftBufferKey(key:string) {return 'tradelens-pending:'+key;}
  private bufferedDraft(key:string) {
    if(this.pendingDrafts.has(key))return this.pendingDrafts.get(key);
    try {return localStorage.getItem(this.draftBufferKey(key))??undefined;} catch {return undefined;}
  }
  bufferDraft(key:string,value:unknown) {
    const serialized=JSON.stringify({value,write:crypto.randomUUID()});
    try {
      localStorage.setItem(this.draftBufferKey(key),serialized);
      this.pendingDrafts.delete(key);
    } catch {this.pendingDrafts.set(key,serialized);}
    return serialized;
  }
  private async readDraft(key:string) {
    const recover=(serialized:string|undefined):{value:unknown}|undefined=>{
      try {return serialized?JSON.parse(serialized):undefined;} catch {return undefined;}
    };
    const buffered=recover(this.bufferedDraft(key));
    if(buffered){
      // A reload may have interrupted the IndexedDB write after the local buffer was stored.
      void this.flushDraft(key).catch(()=>{});
      return buffered.value;
    }
    const value=await this.database.run(database=>database.get('prefs',key),true);
    const latest=recover(this.bufferedDraft(key));
    return latest?latest.value:value;
  }
  flushDraft(key:string,serialized=this.bufferedDraft(key)) {
    if(!serialized)return Promise.resolve();
    const {value}=JSON.parse(serialized);
    const previous=this.draftWrites.get(key)??Promise.resolve();
    const writing=previous.catch(()=>{}).then(async ()=>{
      try {
        if(this.bufferedDraft(key)!==serialized)return;
        await this.database.run(async database=>{
          if(this.bufferedDraft(key)!==serialized)return;
          if(value===null)await database.delete('prefs',key);
          else await database.put('prefs',value,key);
        },true);
      } finally {
        if(this.draftWrites.get(key)===writing)this.draftWrites.delete(key);
      }
      if(this.pendingDrafts.get(key)===serialized)this.pendingDrafts.delete(key);
      try {
        if(localStorage.getItem(this.draftBufferKey(key))===serialized)localStorage.removeItem(this.draftBufferKey(key));
      } catch {}
    });
    this.draftWrites.set(key,writing);
    return writing;
  }
  async draft(key:string) {
    const value=await this.readDraft(key);
    if(!isObject(value))return null;
    if(isObject(value['values'])&&typeof value['revision']==='string')return value as unknown as EditorDraft;
    return {values:value as Values,revision:''};
  }
  async sheetDrafts<T>(key:string):Promise<T[]> {
    const value=await this.readDraft(key);
    return Array.isArray(value)?value as T[]:[];
  }
  saveSheetDrafts<T>(key:string,rows:T[]) {
    this.bufferDraft(key,rows.length?rows:null);
    return this.flushDraft(key);
  }
  removeDraft(key:string) {
    this.bufferDraft(key,null);
    return this.flushDraft(key);
  }
  async settings(changes:Partial<Preferences>|((current:Preferences)=>Partial<Preferences>)) {
    if(this.mode()==='cloud')return this.updateHuntingSheet(changes,[]);
    return this.serial(async()=>{
      const next=await this.database.run(async database=>{
        const transaction=database.transaction('prefs','readwrite');
        const saved=await transaction.store.get('settings');
        const current={...defaults,...(isObject(saved)?saved:{})};
        const next={...current,...(typeof changes==='function'?changes(current):changes)};
        await transaction.store.put(next,'settings');
        await transaction.done;
        return next;
      });
      this.localRead++;
      this.prefs.set(next);
      this.channel?.postMessage('local');
    });
  }
  private async reloadLocal() {
    const read=++this.localRead;
    const [rows,prefs]=await this.database.run(database=>{
      const transaction=database.transaction(['entries','prefs']);
      return Promise.all([transaction.objectStore('entries').getAll(),transaction.objectStore('prefs').get('settings')]);
    });
    if(read!==this.localRead)return;
    this.local.set(rows);
    if(this.mode()==='local')this.prefs.set({...defaults,...(isObject(prefs)?prefs:{})});
  }
  updateHuntingSheet(changes:Parameters<Workspace['settings']>[0]|undefined,rows:Entry[],remove:Entry[]=[],importScope?:SheetImportScope,removal?:SheetRemoval){
    return this.serial(async () => {
      const existing=new Map(this.visible().map(row=>[row.id,row]));
      if(removal){
        const expected=new Map(removal.records.map(row=>[row.id,row.updated]));
        const records=[...existing.values()].filter(row=>row.collection===removal.collection&&sheetMembership(row)===removal.id);
        if(records.length!==expected.size||records.some(row=>expected.get(row.id)!==row.updated))
          throw new Error('The sheet records changed. Review the records before trying again.');
        if(removal.preserve){
          rows=records.map(row=>{
            const values={...row.values,huntingSheetId:retainedSheetId,previousHuntingSheetId:removal.id};
            for(const key of Object.keys(values))if(key.startsWith('sheetDefault_'+removal.id+'_'))delete (values as Values)[key];
            return {...row,values};
          });
        }else remove=records;
      }
      if(importScope){
        const expected=new Map(importScope.existing.map(row=>[row.id,row.updated]));
        const current=[...existing.values()].filter(row=>row.collection===importScope.collection&&
          sheetMembership(row)===importScope.sheet&&row.values['status']!=='Archived');
        if(current.length!==expected.size||current.some(row=>expected.get(row.id)!==row.updated))
          throw new Error('Sheet records changed. Review the updated import preview and try again.');
      }
      const checkedSettings=(current:Preferences)=>{
        if(removal){
          const found=hasSavedSheet(removal.collection,removal.id,current.huntingSheets);
          if(found===removal.orphaned)throw new Error('The sheet list changed. Review the deletion again.');
        }
        const layout=importScope&&current.huntingSheets.find(item=>item.id===importScope.sheet);
        if(importScope&&!importScope.creating&&!hasSavedSheet(importScope.collection,importScope.sheet,current.huntingSheets))
          throw new Error('The import destination was removed. Select an existing sheet and review the import again.');
        if(layout&&layoutContent(layout)!==layoutContent(importScope.layout))
          throw new Error('The sheet layout or defaults changed. Reopen the files and review the import again.');
        const next={...current,...(typeof changes==='function'?changes(current):changes)};
        for(const row of rows){
          const id=sheetMembership(row), prior=existing.get(row.id);
          if(id&&id!==retainedSheetId&&(!prior||id!==sheetMembership(prior))&&!hasSavedSheet(row.collection,id,next.huntingSheets))
            throw new Error('A destination sheet was removed. Select another sheet before saving.');
        }
        return next;
      };
      for(const row of remove){
        if(existing.get(row.id)?.updated!==row.updated)throw new Error('A record changed. Reload the sheet before replacing its records.');
        if(row.collection==='movements'||row.collection==='returns'||row.collection==='orders')
          throw new Error('Posted inventory, order and return records are protected. Preserve those records when removing the sheet.');
      }
      const now=Date.now();
      let movementTime=importScope&&importScope.collection==='movements'?this.nextMovementTime([...existing.values()]):now;
      const updated=rows.map(row=>{
        const current=existing.get(row.id);
        if(current && current.updated!==row.updated)throw new Error('A record changed. Reload the sheet before trying again.');
        const values={...row.values};
        if(!removal?.preserve)this.validate(row.collection,values);
        const newMovement=importScope&&row.collection==='movements'&&!current&&values['sheetSnapshot']!==true;
        const updatedTime=Math.max(newMovement?movementTime:now,Date.parse(row.updated)+1);
        if(newMovement)movementTime=updatedTime+1;
        const stamp=new Date(updatedTime).toISOString();
        return {...row,values,created:newMovement?stamp:row.created,updated:stamp,demo:this.mode()==='local'&&this.demo()};
      });
      const next=new Map(existing);
      for(const row of remove)next.delete(row.id);
      for(const row of updated)next.set(row.id,row);
      const linked=new Map([...next.values()].map(row=>[row.id,row.collection]));
      for(const row of remove)if([...next.values()].some(entry=>allFields(entry.collection).some(field=>field.relation===row.collection&&entry.values[field.key]===row.id)))
        throw new Error('A record in this sheet is linked elsewhere. Preserve the records or resolve those links first.');
      for(const row of updated){
        if(removal?.preserve)continue;
        this.checkRelationships(row.collection,row.values,linked);
        this.checkApproval(row.collection,row.values,existing.get(row.id));
        if(row.values['sheetSnapshot']===true)continue;
        const prior=existing.get(row.id);
        if(row.collection==='returns'&&row.values['resolution']==='Resolved'&&(!prior||
          ['order','resolution','refund','recovered','damaged','returnKind','date','currency','courierFee','returnShipping'].some(key=>(row.values[key]??null)!==(prior.values[key]??null))))
          throw new Error('Use the return record to resolve it or enter a correction.');
        if(row.collection==='orders'&&prior&&['status','item','quantity'].some(key=>(row.values[key]??null)!==(prior.values[key]??null)))
          throw new Error('Update the order status or inventory linkage on the order itself.');
        if(importScope&&row.collection==='orders'&&!prior&&row.values['item']&&
          ['Dispatched','In transit','Delivered','Delayed','Returned','Returned to Origin','Refunded'].includes(String(row.values['status'])))
          throw new Error('Import orders with inventory linked as Pending. Post the dispatch from the saved order.');
        if(importScope&&row.collection==='movements'&&prior){
          const protectedFields=prior.values['order']||prior.values['returnRecord']?['item','type','quantity','date','cost','currency']:['item'];
          if(protectedFields.some(key=>(row.values[key]??null)!==(prior.values[key]??null)))
            throw new Error('Use a correcting movement for changes to posted stock history.');
        }
      }
      if((updated.length||remove.length)&&!removal?.preserve)this.validateBusinessEntries([...next.values()]);
      const movesRecords=updated.some(row=>{
        const prior=existing.get(row.id);
        return typeof row.values['huntingSheetId']==='string'&&(!prior||sheetMembership(prior)!==sheetMembership(row));
      });
      if(this.mode()==='local'){
        const saved=await this.database.run(database=>database.get('prefs','settings'));
        const current={...defaults,...(isObject(saved)?saved:{})};
        const settings=changes||importScope||removal?checkedSettings(current):undefined;
        if(movesRecords&&!settings)checkedSettings(current);
        await this.writeLocal(updated,remove.map(row=>row.id),[],settings);
      }else {
        const current=this.prefs();
        const settings=changes||importScope||removal||movesRecords?checkedSettings(current):null;
        await this.commitCloudRows(updated,settings,existing,remove);
      }
    });
  }
  async setDemo(enabled:boolean) {
    if (this.mode() !== 'local') await this.enterLocal();
    if (enabled && !this.local().some(row => row.demo)) {
      const {demoEntries} = await import('./demo');
      await this.writeLocal(demoEntries());
    }
    await (await this.database.get()).put('prefs',enabled,'demo');
    this.demo.set(enabled);
  }
  async resetDemo() {
    const ids = this.local().filter(row => row.demo).map(row => row.id);
    await this.writeLocal([],ids);
    await this.setDemo(true);
  }

  assessResearch(values:Values, productId?:string) {
    const preferences=this.prefs();
    const linked=values['product']||values['originProduct'];
    return researchAssessment(values,preferences.scores[Number(values['scoreVersion'])]??preferences.score,preferences.targetMargin,
      this.hasLinkedApprovalBlock(linked||productId,!!linked));
  }
  private hasLinkedApprovalBlock(product:Values[string]|undefined, checkCatalog:boolean) {
    return !!product&&(this.entries('risks').some(row=>row.values['status']!=='Archived'&&row.values['product']===product&&approvalBlocked(row.values))||
      checkCatalog&&this.entries('products').some(row=>row.id===product&&approvalBlocked(row.values)));
  }
  effectiveStatus(row:Entry) {
    const status=String(row.values['status']??'Draft');
    if(status!=='Approved'||!['products','research'].includes(row.collection))return status;
    const origin=row.values['originProduct'];
    const original=origin?this.entries('products').find(product=>product.id===origin):row;
    return original&&original.values['status']==='Approved'&&this.assessResearch(original.values,original.id).canApprove?'Approved':'On hold';
  }
  private checkApproval(collection:string,values:Values,previous?:Entry) {
    if(!['products','research'].includes(collection)||values['status']!=='Approved')return;
    const assessment=this.assessResearch(values,previous?.id);
    if(assessment.canApprove)return;
    // Grandfather the raw historical status so users can complete a record incrementally.
    // Its effective status remains On hold until the evidence qualifies.
    if(previous?.values['status']==='Approved')return;
    throw new Error('Approval on hold. '+assessment.reasons.join('. ')+'.');
  }
  async removeSheetRecords(scope:SheetRemoval,reset?:Partial<Preferences>|((current:Preferences)=>Partial<Preferences>)) {
    if(!scope.id||scope.id===retainedSheetId)throw new Error('Choose a sheet or an orphan group.');
    return this.updateHuntingSheet(reset,[],[],undefined,scope);
  }
  orphanGroups(collection:string) {
    const groups=new Map<string,Entry[]>();
    const sheets=this.prefs().huntingSheets;
    for(const row of this.sheetEntries(collection)){
      if(!orphanedSheet(row,sheets))continue;
      const id=sheetMembership(row);
      const records=groups.get(id)??[];
      records.push(row);
      groups.set(id,records);
    }
    return [...groups].map(([id,records])=>({id,records}));
  }

  save(collection:string,values:Values,previous?:Entry,attachment?:StoredFile,newId?:string) {
    return this.serial(async () => {
      const current = previous ? this.visible().find(row => row.id === previous.id) : undefined;
      if (previous && current?.updated !== previous.updated) throw new Error('This record changed. Reopen it before saving.');
      if(!previous&&newId){
        const prior=this.visible().find(row=>row.id===newId);
        if(prior){
          if(prior.collection===collection&&Object.entries(values).every(([key,value])=>(prior.values[key]??null)===(value??null)))return prior;
          throw new Error('This row already exists. Reload before saving it again.');
        }
      }
      const clean:Values = {...values,name:String(values['name'] ?? '').trim()};
      if(current)for(const key of Object.keys(clean).filter(key=>key.startsWith('sheetDefault_'))){
        const field=key.slice(key.indexOf('_',13)+1);
        if(clean[key]===current.values[key] && clean[field]!==current.values[field])delete clean[key];
      }
      this.validate(collection, clean);
      this.checkRelationships(collection,clean,new Map(this.visible().map(row=>[row.id,row.collection])));
      const sheet=clean['huntingSheetId'];
      if(typeof sheet==='string'&&sheet!==retainedSheetId&&(!current||sheet!==current.values['huntingSheetId'])&&
        !hasSavedSheet(collection,sheet,this.prefs().huntingSheets))throw new Error('This sheet was removed. Keep your draft and reopen it in an existing sheet.');
      this.checkApproval(collection,clean,current);
      if (collection === 'products' || collection === 'research') clean['scoreVersion'] = this.prefs().scoreVersion;
      const snapshot=clean['sheetSnapshot']===true;
      if(collection==='orders'&&!snapshot){
        const priorSettlement=current?.values['settlementId'];
        if(priorSettlement)clean['settlementId']=priorSettlement;
        else if((number(clean['settled'])??0)>0)clean['settlementId']=crypto.randomUUID();
        if(current?.values['earnedOn'])clean['earnedOn']=current.values['earnedOn'];
        else if(clean['status']==='Delivered')clean['earnedOn']=clean['delivered']||clean['date']||dateOnly();
      }
      const row = {...createEntry(collection,clean,current),demo:this.mode() === 'local' && this.demo()};
      if(newId&&!current)row.id=newId;
      if(current && row.updated<=current.updated) row.updated=new Date(Date.parse(current.updated)+1).toISOString();
      if (collection === 'movements'&&!snapshot) {
        if (!current) row.created = row.updated = new Date(this.nextMovementTime(this.entries('movements'))).toISOString();
        if (current?.values['order']||current?.values['returnRecord']) throw new Error('Record a correcting movement for posted stock history.');
        if (current && current.values['item'] !== row.values['item']) throw new Error('Create a new stock movement to change the stock item.');
        this.checkStock(row, current?.id);
      }
      if (collection === 'inventory' && current) {
        delete row.values['available'];
        delete row.values['reserved'];
      }
      const movement = snapshot?undefined:collection==='orders'?this.orderMovement(row):collection==='returns'?this.returnMovement(row,current):undefined;
      const rows=movement?[row,movement]:[row];
      if(collection==='courier-records'||collection==='orders')validateRemittanceLedger([...this.visible().filter(entry=>entry.id!==row.id),row]);
      if(attachment) await this.writeLocal(rows,[],[attachment]);
      else if(this.mode()==='cloud'){
        // Require the same preferences revision when writing to a custom sheet.
        // This prevents a racing deletion from losing a newly added record's membership.
        const settings=this.prefs().huntingSheets.some(item=>item.id===sheet)?this.prefs():null;
        await this.commitCloudRows(rows,settings,new Map(current?[[current.id,current]]:[]));
      }
      else await this.write(rows);
      return row;
    });
  }
  validate(collection:string, values:Values) {
    if (!String(values['name'] ?? '').trim()) throw new Error('Enter a name before saving.');
    for (const field of allFields(collection)) {
      const value = values[field.key];
      if (value === undefined || value === null || value === '') continue;
      if (field.kind === 'number' || field.kind === 'integer') {
        const parsed = Number(value);
        const acceptsNegative = collection === 'orders' && field.key === 'actual'||['importedProfit','importedRoi','importedMargin','importedMaxAd'].includes(field.key);
        if (!Number.isFinite(parsed) || !acceptsNegative && parsed < 0 || field.kind === 'integer' && !Number.isSafeInteger(parsed) ||
          field.min!=null&&parsed<field.min || field.max != null && parsed > field.max) throw new Error(field.label + ' is out of range.');
        values[field.key] = parsed;
      }
      if (field.kind === 'url' && !(field.key === 'image' && String(value).startsWith('/demo/'))) {
        try {
          if (!['http:','https:'].includes(new URL(String(value)).protocol)) throw new Error();
        } catch { throw new Error(field.label + ' must use an HTTP or HTTPS address.'); }
      }
    }
    if(collection==='products'||collection==='research')for(const criterion of productCriteria){
      const value=values[criterion.key];
      if(!criterion.options||value===undefined||value===null||value==='')continue;
      const option=criterion.options.find(item=>item.toLowerCase()===String(value).trim().toLowerCase());
      if(!option)throw new Error('Choose a supported value for '+criterion.label+'.');
      values[criterion.key]=option;
    }
    if (collection === 'movements') {
      if (!values['item']) throw new Error('Select a stock item.');
      if (!(Number(values['quantity']) > 0)) throw new Error('Enter at least one unit.');
      if (!allFields('movements').find(field=>field.key==='type')?.options?.includes(String(values['type'])))
        throw new Error('Choose a valid movement type.');
    }
    if(collection==='orders'&&number(values['settled'])!==null){
      const collected=number(values['collected']);
      if(collected===null||number(values['settled'])!>collected)throw new Error('Settled amount must be at most the recorded collected amount.');
      if(number(values['settled'])!>0&&(!values['settlementDate']||!values['settlementReference']))
        throw new Error('Enter the settlement date and reference.');
    }
    if(collection==='courier-records')validateCourierRecord(values);
    if(collection==='returns'){
      if(!values['order']||!values['date']||!values['returnKind']||!values['resolution'])throw new Error('Choose the order, return type, date and resolution.');
      for(const key of ['recovered','damaged'])if(number(values[key])!==null&&!Number.isSafeInteger(number(values[key])))throw new Error('Return stock quantities must be whole units.');
    }
    if(collection==='financial-periods'&&values['start']&&values['date']&&String(values['start'])>String(values['date']))throw new Error('The end date must follow the start date.');
    if (collection === 'research' && !values['product']) throw new Error('Select a product for this market research record.');
    if (collection === 'exchange-rates' && (!(Number(values['rate']) > 0) || !values['currency'] || !values['target'] || !values['date'])) throw new Error('Enter both currencies, a positive rate, and an effective date.');
  }

  private validateBusinessEntries(rows:Entry[]){
    validateRemittanceLedger(rows);
    const returns=new Set<string>();
    const posted=new Set<string>();
    const ledgers=new Map<string,Entry[]>();
    for(const row of rows){
      if(row.values['sheetSnapshot']===true)continue;
      if(row.collection==='returns'){
        const id=String(row.values['order']);
        if(returns.has(id))throw new Error('An order can have only one posted return record.');
        returns.add(id);
      }
      if(row.collection==='movements'){
        const item=String(row.values['item']);
        const list=ledgers.get(item)??[];
        list.push(row);ledgers.set(item,list);
        if(row.values['order']){
          const key=JSON.stringify([row.values['order'],row.values['type']]);
          if(posted.has(key))throw new Error('That stock event is already posted for this order.');
          posted.add(key);
        }
      }
    }
    for(const ledger of ledgers.values()){
      if(!inventoryBalance(ledger.sort((a,b)=>a.created.localeCompare(b.created)).map(row=>row.values)))throw new Error('The operation would invalidate the stock ledger.');
    }
  }

  private checkRelationships(collection:string, values:Values, linked:Map<string,string>) {
    for(const field of allFields(collection)) {
      const reference=values[field.key];
      if(field.relation && reference && linked.get(String(reference))!==field.relation) {
        throw new Error(`Unresolved ${field.label} on “${values['name']}”.`);
      }
    }
  }

  private orderMovement(row:Entry) {
    const events=this.entries('movements').filter(entry=>entry.values['order']===row.id);
    const dispatched=events.find(entry=>entry.values['type']==='Stock out');
    const returned=events.some(entry=>entry.values['type']==='Return');
    const item=row.values['item'], quantity=Number(row.values['quantity']), status=String(row.values['status']??'');
    if (dispatched && (dispatched.values['item']!==item || dispatched.values['quantity']!==quantity))
      throw new Error('Stock item and quantity are locked after dispatch. Record inventory adjustments separately.');
    if(!item) return undefined;
    const fulfillment=['Dispatched','In transit','Delivered','Delayed'].includes(status);
    const type=fulfillment&&!dispatched ? 'Stock out' : status==='Returned'&&dispatched&&!returned ? 'Return' : null;
    if(!type) return undefined;
    const movement={...createEntry('movements',{name:type+' · '+row.values['name'],item,quantity,type,order:row.id}),demo:row.demo};
    movement.created = movement.updated = new Date(this.nextMovementTime(this.entries('movements'))).toISOString();
    this.checkStock(movement);
    return movement;
  }
  private returnMovement(row:Entry,previous?:Entry) {
    const values=row.values;
    if(this.entries('returns').some(entry=>entry.id!==row.id&&entry.values['order']===values['order']))
      throw new Error('This order already has a return or refund record. Update the existing record.');
    const order=this.entries('orders').find(entry=>entry.id===values['order']);
    if(!order)throw new Error('Choose a saved order.');
    if(order.values['currency']&&values['currency']!==order.values['currency'])
      throw new Error('Use the order currency for its return.');
    const refund=number(values['refund'])??0, paid=number(order.values['collected'])??orderAmount(order.values);
    const units=number(values['recovered'])??0, damaged=number(values['damaged'])??0;
    if(paid!==null&&refund>paid)throw new Error('The refund exceeds the order amount collected.');
    if(units+damaged>(number(order.values['quantity'])??0))throw new Error('Returned units exceed the order quantity.');
    if(previous?.values['resolution']==='Resolved'){
      if(['order','currency','date','refund','recovered','damaged','returnKind','courierFee','returnShipping','resolution'].some(key=>(values[key]??null)!==(previous.values[key]??null)))
        throw new Error('Resolved return amounts and stock are locked. Record a separate accounting correction.');
      return;
    }
    if(values['resolution']!=='Resolved'||!units)return;
    const events=this.entries('movements').filter(entry=>entry.values['order']===order.id);
    if(!order.values['item']||!events.some(entry=>entry.values['type']==='Stock out'))throw new Error('Post the original inventory dispatch before restoring stock.');
    if(events.some(entry=>entry.values['type']==='Return'))throw new Error('Stock has already been restored for this order.');
    const movement=createEntry('movements',{name:'Recovered stock · '+order.values['name'],item:order.values['item'],order:order.id,
      returnRecord:row.id,quantity:units,type:'Return',date:values['date']});
    movement.created=movement.updated=new Date(this.nextMovementTime(this.entries('movements'))).toISOString();
    movement.demo=row.demo;
    this.checkStock(movement);
    return movement;
  }
  private nextMovementTime(rows:Entry[]) {
    return rows.reduce((time,row)=>row.collection==='movements' ? Math.max(time,Date.parse(row.created)+1) : time,Date.now());
  }
  private checkStock(row:Entry,removed?:string) {
    const item = row.values['item'];
    if (!this.entries('inventory').some(entry => entry.id === item)) throw new Error('Select a stock item.');
    const movements = [...this.entries('movements').filter(entry => entry.values['item'] === item && entry.id !== removed),row]
      .sort((a,b) => a.created.localeCompare(b.created));
    if (!inventoryBalance(movements.map(entry => entry.values))) throw new Error('This movement would produce invalid available or reserved stock.');
  }
  stock(id:string) {
    return inventoryBalance(this.entries('movements').filter(row => row.values['item'] === id).sort((a,b) => a.created.localeCompare(b.created)).map(row => row.values));
  }
  async remove(row:Entry) {
    return this.serial(async () => {
      const current=this.visible().find(entry=>entry.id===row.id);
      if(current?.updated!==row.updated)throw new Error('This record changed. Reload before deleting.');
      if(row.collection==='returns'&&row.values['resolution']==='Resolved'&&row.values['sheetSnapshot']!==true)throw new Error('Resolved returns are retained in the audit history.');
      const references = this.visible().some(entry => entry.id !== row.id &&
        allFields(entry.collection).some(field => field.relation === row.collection && entry.values[field.key] === row.id));
      if (references) throw new Error('This record is linked from other records. Remove or change those links first.');
      if (row.collection === 'movements'&&row.values['sheetSnapshot']!==true) {
        if (row.values['order']||row.values['returnRecord']) throw new Error('Order-generated stock history is protected. Record a correcting movement.');
        const rest = this.entries('movements').filter(entry => entry.values['item'] === row.values['item'] && entry.id !== row.id)
          .sort((a,b) => a.created.localeCompare(b.created));
        if (!inventoryBalance(rest.map(entry => entry.values))) throw new Error('Deleting this movement would invalidate the stock ledger.');
      }
      await this.write([],[row.id]);
    });
  }
  async attach(row:Entry,file:File) {
    if (!['documents','expenses','courier-records'].includes(row.collection)) throw new Error('Choose a document, expense or courier record to attach a file.');
    if(!allowedFiles.includes(file.type) || !file.size || file.size>maxAttachmentSize) throw new Error('Choose a PDF, text file, JPEG, PNG, or WebP under 5 MB.');
    if(this.mode()==='cloud') {
      const path=await this.cloudFilePath(row.id);
      const {error}=await this.client!.storage.from('workspace-files').upload(path,file,{contentType:file.type,upsert:true});
      if(error) throw error;
      return this.save(row.collection,{...row.values,attachment:file.name},row);
    }
    return this.save(row.collection,{...row.values,attachment:file.name},row,
      {id:row.id,name:file.name,type:file.type,data:file});
  }
  async attachment(row:Entry):Promise<Blob> {
    if (this.mode()==='cloud') {
      const path=await this.cloudFilePath(row.id);
      const {data,error}=await this.client!.storage.from('workspace-files').download(path);
      if(error)throw error;
      return data;
    }
    const file=await this.database.run(database=>database.get('files',row.id));
    if(!file)throw new Error('This attachment is unavailable.');
    return file.data;
  }
  private async cloudFilePath(id:string) {
    if(!this.client)throw new Error('Cloud configuration is unavailable.');
    const {data,error}=await this.client.auth.getUser();
    if(error||!data.user) throw new Error('Sign in to access this attachment.');
    return data.user.id+'/'+id;
  }
  async backup(local=this.mode()==='local') {
    const database=await this.database.get();
    const transaction=database.transaction(['entries','files','prefs'],'readonly');
    const [records,storedFiles,settings]=await Promise.all([
      local ? transaction.objectStore('entries').getAll() : this.cloudRows(),
      local ? transaction.objectStore('files').getAll() : [] as StoredFile[],
      local ? transaction.objectStore('prefs').get('settings') : this.prefs(),
      transaction.done,
    ]);
    const entries=records.filter(row=>!row.demo);
    if(!local){
      for(const row of entries.filter(row=>row.values['attachment'])){
        const data=await this.attachment(row);
        storedFiles.push({id:row.id,name:String(row.values['attachment']),type:data.type,data});
      }
    }
    const files:BackupFile[]=[];
    const ids=new Set(entries.map(row=>row.id));
    for(const file of storedFiles.filter(file=>ids.has(file.id))) {
      const bytes=new Uint8Array(await file.data.arrayBuffer());
      let encoded='';
      for(let offset=0;offset<bytes.length;offset+=8192) encoded+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
      files.push({id:file.id,name:file.name,type:file.type,data:btoa(encoded)});
    }
    const exportedAt=new Date().toISOString();
    const json=JSON.stringify({version:2,databaseVersion,exportedAt,entries,files,settings:settings??defaults,theme:this.theme()},null,2);
    if(new Blob([json]).size>maxBackupSize) throw new Error('This workspace exceeds the 30 MB JSON backup limit. Export module spreadsheets for a portable copy.');
    return {json,exportedAt};
  }
  private readBackupFiles(backup:Record<string,unknown>,rows:Entry[]):StoredFile[] {
    const files=backup['files'];
    if(files===undefined)return [];
    if(!Array.isArray(files))throw new Error('Invalid backup attachments.');
    const IDs=new Set(rows.filter(row=>['documents','expenses','courier-records'].includes(row.collection)).map(row=>row.id));
    return files.map(file=>{
      if(!isObject(file)||typeof file['id']!=='string'||!IDs.delete(file['id'])||typeof file['type']!=='string'||
        !allowedFiles.includes(file['type'])||typeof file['name']!=='string'||typeof file['data']!=='string'||file['data'].length>Math.ceil(maxAttachmentSize/3)*4) throw new Error('Invalid backup attachment.');
      const data=Uint8Array.from(atob(file['data']),value=>value.charCodeAt(0));
      if(!data.length||data.length>maxAttachmentSize)throw new Error('Invalid backup attachment size.');
      return {id:file['id'],name:file['name'],type:file['type'],data:new Blob([data],{type:file['type']})};
    });
  }
  readBackup(json:string):WorkspaceBackup {
    if(new Blob([json]).size>maxBackupSize) throw new Error('This backup exceeds 30 MB.');
    const backup:unknown=JSON.parse(json);
    if(!isObject(backup) || (backup['version']!==1 && backup['version']!==2) || !Array.isArray(backup['entries']) || !backup['entries'].every(validEntry))
      throw new Error('Select a valid TradeLens version 1 or 2 backup.');
    if(backup['version']===2 && (backup['databaseVersion']!==databaseVersion || !dateString(backup['exportedAt']) || !isTheme(backup['theme'])))
      throw new Error('Invalid backup metadata or unsupported database version.');
    const entries:Entry[]=backup['entries'];
    if(new Set(entries.map(row=>row.id)).size!==entries.length || entries.some(row=>row.demo)) throw new Error('This backup contains duplicate IDs or demo records.');
    const linked=new Map(entries.map(row=>[row.id,row.collection]));
    for(const row of entries) {
      this.validate(row.collection,row.values);
      this.checkRelationships(row.collection,row.values,linked);
    }
    return {entries,files:this.readBackupFiles(backup,entries),
      settings:backup['version']===2?backupPreferences(backup['settings']):undefined,
      theme:isTheme(backup['theme'])?backup['theme']:undefined,
      exportedAt:dateString(backup['exportedAt'])?backup['exportedAt']:undefined};
  }
  restoreBackup(backup:WorkspaceBackup,replace:boolean,restoreSettings:boolean) {
    return this.importEntries(backup.entries,{replace,files:backup.files,
      preferences:restoreSettings?backup.settings:undefined,theme:restoreSettings?backup.theme:undefined});
  }
  importSpreadsheet(rows:Entry[],spreadsheetKey?:(row:Entry)=>string) {
    return this.importEntries(rows,{spreadsheet:true,spreadsheetKey});
  }
  private async importEntries(rows:Entry[],{replace=false,files=[],spreadsheet=false,spreadsheetKey,migration=false,preferences,theme}:{
    replace?:boolean; files?:StoredFile[]; spreadsheet?:boolean; spreadsheetKey?:(row:Entry)=>string; migration?:boolean; preferences?:Preferences; theme?:Theme;
  }={}) {
    return this.serial(async () => {
      const existing = this.visible();
      const otherIds=new Set(this.mode()==='local'?this.local().filter(row=>!!row.demo!==this.demo()).map(row=>row.id):[]);
      if(rows.some(row=>otherIds.has(row.id))) throw new Error('An imported ID belongs to a different local workspace.');
      const demo = this.demo() && this.mode() === 'local';
      if (demo && !spreadsheet) throw new Error('Exit demo mode before restoring a workspace backup.');
      const signatureFor=(row:Entry)=>spreadsheet?(spreadsheetKey?.(row)??this.spreadsheetSignature(row)):migration?this.signature(row):row.id;
      const signatures = new Map(replace ? [] : existing.map(row => [signatureFor(row),row.id]));
      const ids = new Set(replace ? [] : existing.map(row => row.id));
      const replacements = new Map<string,string>();
      let movementTime = this.nextMovementTime(existing);
      const accepted = rows.filter(row => {
        this.validate(row.collection,row.values);
        if(spreadsheet)this.checkApproval(row.collection,row.values,undefined);
        const signature = signatureFor(row);
        const existingId = replace ? undefined : signatures.get(signature);
        if (ids.has(row.id)) return false;
        if (existingId) {
          replacements.set(row.id,existingId);
          return false;
        }
        signatures.set(signature,row.id);
        ids.add(row.id);
        return true;
      }).map(row => {
        const values={...row.values};
        for(const field of allFields(row.collection)) {
          const match=field.relation && replacements.get(String(values[field.key]));
          if(match) values[field.key]=match;
        }
        if (spreadsheet && row.collection === 'movements') {
          const stamped = new Date(movementTime++).toISOString();
          return {...row,values,demo,created:stamped,updated:stamped};
        }
        return {...row,values,demo};
      });
      const acceptedIds = new Set(accepted.map(row => row.id));
      const retained = replace ? [] : existing;
      const imported = [...retained,...accepted];
      if(spreadsheet&&accepted.some(row=>row.collection==='returns'&&row.values['resolution']==='Resolved'))
        throw new Error('Import returns as Pending and resolve them after review.');
      if(spreadsheet&&accepted.some(row=>row.collection==='orders'&&row.values['item']&&['Dispatched','In transit','Delivered','Delayed','Returned','Returned to Origin','Refunded'].includes(String(row.values['status']))))
        throw new Error('Import orders with inventory linked as Pending. Post the dispatch from the saved order.');
      this.validateBusinessEntries(imported);
      const linked = new Map(imported.map(row => [row.id,row.collection]));
      for(const row of accepted) this.checkRelationships(row.collection,row.values,linked);
      for (const inventory of imported.filter(row => row.collection === 'inventory')) {
        const movements = imported.filter(row => row.collection === 'movements' && row.values['sheetSnapshot']!==true && row.values['item'] === inventory.id).sort((a,b) => a.created.localeCompare(b.created));
        if (!inventoryBalance(movements.map(row => row.values))) throw new Error('Import would create an invalid inventory ledger.');
      }
      if (replace && this.mode() === 'cloud') throw new Error('Full replacement is available only in a local workspace. Merge records into cloud.');
      const removed=replace ? existing.filter(row=>!acceptedIds.has(row.id)).map(row=>row.id) : [];
      if(this.mode()==='local') {
        await this.writeLocal(accepted,removed,files.filter(file=>acceptedIds.has(file.id)),preferences,replace ? existing.map(row=>row.id) : []);
        if(theme) this.setTheme(theme);
      }
      else {
        const account=this.accountId;
        const storage=this.client!.storage.from('workspace-files');
        const uploaded:string[]=[];
        try {
          for(const file of files.filter(file=>acceptedIds.has(file.id))){
            const path=account+'/'+file.id;
            const {error}=await storage.upload(path,file.data,{contentType:file.type,upsert:false});
            if(error)throw error;
            uploaded.push(path);
          }
          await this.commitCloudRows(accepted,preferences?this.mergeCloudPreferences(preferences):null,new Map());
        }catch(error){
          if(uploaded.length&&account===this.accountId)await storage.remove(uploaded);
          throw error;
        }
      }
      return accepted.length;
    });
  }
  private spreadsheetSignature(row:Entry) {
    const values=Object.entries(row.values).filter(([key,value])=>value!==null && value!=='' && key!=='scoreVersion');
    values.sort(([a],[b])=>a.localeCompare(b));
    return JSON.stringify([row.collection,values]);
  }
  private signature(row:Entry) {
    const persistentIdentity = ['products','suppliers','clients','research'].includes(row.collection);
    if (!persistentIdentity) return row.id;
    return [row.collection,row.values['huntingSheetId']??(row.collection==='products'?'main':''),row.values['name'],row.values['product'],row.values['market'],row.values['platform']].map(value => String(value ?? '').trim().toLowerCase()).join('|');
  }
  private async commitCloudRows(rows:Entry[],settings:Preferences|null,expected:Map<string,Entry>,remove:Entry[]=[]) {
    const account=this.accountId;
    const recordChanges=rows.map(row=>({...row,expectedUpdated:expected.get(row.id)?.updated??null}));
    const {data,error}=await this.client!.rpc('update_hunting_sheet',{
      expected_version:this.preferencesVersion,new_settings:settings,record_changes:recordChanges,
      ...(remove.length?{removed_records:remove.map(row=>({id:row.id,updated:row.updated}))}:{}),
    });
    if(error)throw error;
    if(account!==this.accountId)throw new Error('The cloud session changed. Sign in and refresh.');
    this.cloudRevision++;
    this.preferencesVersion=data;
    if(settings)this.prefs.set(settings);
    const replaced=new Set([...rows,...remove].map(row=>row.id));
    this.cloudRows.update(current=>[...current.filter(row=>!replaced.has(row.id)),...rows]);
    this.lastSync.set(new Date().toISOString());
    this.channel?.postMessage({cloud:account});
  }
  private mergeCloudPreferences(incoming:Preferences):Preferences {
    const current=this.prefs();
    const merge=<T>(current:T[],imported:T[],key:(item:T)=>string)=>[...new Map([...imported,...current].map(item=>[key(item),item])).values()];
    return {...current,
      huntingTemplates:merge(current.huntingTemplates,incoming.huntingTemplates,item=>item.id),
      huntingSheets:merge(current.huntingSheets,incoming.huntingSheets,item=>item.id),
      huntingMappings:merge(current.huntingMappings,incoming.huntingMappings,item=>item.name),
      huntingPresets:merge(current.huntingPresets,incoming.huntingPresets,item=>item.id),
    };
  }
  private async write(rows:Entry[],remove:string[] = [],insertOnly=false) {
    if (this.mode() === 'local') return this.writeLocal(rows,remove);
    if (!this.client || !this.identity()) throw new Error('Sign in to access the cloud workspace.');
    if (rows.length) {
      const payload=rows.map(({id,collection,created,updated,values})=>({id,collection,created,updated,values}));
      const table=this.client.from('workspace_entries');
      const {error}=await (insertOnly?table.insert(payload):table.upsert(payload,{onConflict:'owner,id',defaultToNull:false}));
      if (error) throw error;
    }
    if (remove.length) {
      const {error} = await this.client.from('workspace_entries').delete().in('id',remove);
      if (error) throw error;
    }
    this.cloudRevision++;
    const changed=new Map(rows.map(row=>[row.id,row]));
    const deleted=new Set(remove);
    this.cloudRows.update(current=>[...current.filter(row=>!changed.has(row.id)&&!deleted.has(row.id)),...rows]);
    this.channel?.postMessage({cloud:this.accountId});
  }
  private async writeLocal(rows:Entry[],remove:string[] = [],files:StoredFile[] = [],preferences?:Preferences,clearAttachments:string[]=[]){
    const transaction=await this.database.run(async database=>database.transaction(['entries','files','prefs'],'readwrite',{durability:'strict'}));
    const entries=transaction.objectStore('entries'), attachments=transaction.objectStore('files');
    await Promise.all([...rows.map(row=>entries.put(row)),...remove.flatMap(id=>[entries.delete(id),attachments.delete(id)]),
      ...clearAttachments.map(id=>attachments.delete(id)),...files.map(file=>attachments.put(file)),
      ...(preferences?[transaction.objectStore('prefs').put(preferences,'settings')]:[]),transaction.done]);
    this.localRead++;
    if(preferences)this.prefs.set(preferences);
    const replaced=new Set([...rows.map(row=>row.id),...remove]);
    this.local.update(current=>[...current.filter(row=>!replaced.has(row.id)),...rows]);
    this.channel?.postMessage('local');
  }
  private serial<T>(operation:()=>Promise<T>):Promise<T> {
    const mode=this.mode(), owner=this.accountId;
    const next = this.queue.then(async ()=>{
      if(mode!==this.mode()||owner!==this.accountId)throw new Error('Workspace changed. Reopen the record before saving.');
      if(mode==='cloud') {
        await this.refreshCloud();
        if(mode!==this.mode()||owner!==this.accountId)throw new Error('Cloud session changed. Sign in again.');
        return operation();
      }
      if(!navigator.locks)return operation();
      return await navigator.locks.request('tradelens-write',async ()=>{
        await this.reloadLocal();
        return operation();
      });
    });
    this.queue = next.then(() => undefined,() => undefined);
    return next;
  }
  async setupCloud() {
    this.initializedCloud ??= (async () => {
      try {
        const response = await fetch(new URL('cloud.json',document.baseURI),{cache:'no-cache'});
        if (!response.ok) return;
        const config = await response.json();
        if (!config.url || !config.publishableKey) return;
        const key=String(config.publishableKey);
        const legacyPayload=key.split('.')[1];
        const legacyRole=legacyPayload?JSON.parse(atob(legacyPayload.replace(/-/g,'+').replace(/_/g,'/'))).role:undefined;
        if(new URL(config.url).protocol!=='https:' || !key.startsWith('sb_publishable_') && legacyRole!=='anon')
          throw new Error('Cloud configuration requires HTTPS and a publishable key.');
        const {createClient} = await import('@supabase/supabase-js');
        this.client = createClient(config.url,config.publishableKey);
        this.cloudConfigured.set(true);
        void fetch(new URL('/auth/v1/settings',config.url),{headers:{apikey:key},cache:'no-store'})
          .then(response=>response.ok?response.json():null)
          .then(settings=>this.googleSignIn.set(settings?.external?.google===true))
          .catch(()=>{});
        const {data} = await this.client.auth.getSession();
        this.accountId=data.session?.user.id??'';
        this.identity.set(data.session?.user.email ?? '');
        this.client.auth.onAuthStateChange((event,session) => {
          const account=session?.user.id??'';
          if(account!==this.accountId){
            this.cloudRows.set([]);
            if(this.mode()==='cloud'){
              this.sessionExpired.set(true);
              this.prefs.set(defaults);
              this.preferencesVersion=0;
              this.mode.set('local');
              this.localChosen.set(false);
            }
          }
          this.accountId=account;
          this.identity.set(session?.user.email ?? '');
          if(event==='PASSWORD_RECOVERY')this.recovery.set(true);
        });
      } catch (error) {this.notify(error,true);}
    })();
    return this.initializedCloud;
  }
  private authClient() {
    if(!this.client)throw new Error('Cloud configuration is unavailable.');
    return this.client.auth;
  }
  async authenticateWithGoogle() {
    if(!this.googleSignIn())throw new Error('Google sign-in is unavailable.');
    const {error}=await this.authClient().signInWithOAuth({
      provider:'google',
      options:{redirectTo:new URL('login',document.baseURI).href},
    });
    if(error)throw error;
  }
  async authenticate(action:'login'|'signup'|'forgot'|'password',email:string,password:string,profile?:{firstName:string;lastName:string}) {
    const auth=this.authClient();
    const redirect=new URL('login',document.baseURI).href;
    const result=await ({
      login:()=>auth.signInWithPassword({email,password}),
      signup:()=>auth.signUp({
        email,password,options:{emailRedirectTo:redirect,data:profile&&{
          first_name:profile.firstName,last_name:profile.lastName,full_name:profile.firstName+' '+profile.lastName,
        }},
      }),
      forgot:()=>auth.resetPasswordForEmail(email,{redirectTo:redirect}),
      password:()=>auth.updateUser({password}),
    }[action]());
    if(result.error)throw result.error;
    if(action==='password')this.recovery.set(false);
    if(this.identity()&&action!=='forgot'&&!this.recovery())await this.enterCloud();
  }
  async signOut() {
    const result = await this.client?.auth.signOut();
    if (result?.error) throw result.error;
    this.recovery.set(false);
    this.sessionExpired.set(false);
    this.cloudRows.set([]);
    this.prefs.set(defaults);
    this.localChosen.set(false);
    await (await this.database.get()).put('prefs','cloud','mode');
  }
  async enterLocal() {
    this.sessionExpired.set(false);
    const database=await this.database.get();
    const saved=await database.get('prefs','settings');
    this.prefs.set({...defaults,...(isObject(saved)?saved:{})});
    this.mode.set('local');
    this.localChosen.set(true);
    await database.put('prefs','local','mode');
  }
  async enterCloud() {
    if (!this.identity()) throw new Error('Sign in to open your cloud workspace.');
    await this.refresh();
    this.sessionExpired.set(false);
    this.mode.set('cloud');
    this.localChosen.set(false);
    this.demo.set(false);
    const database = await this.database.get();
    await Promise.all([database.put('prefs','cloud','mode'),database.put('prefs',false,'demo')]);
  }
  refresh() {
    const next=this.queue.then(()=>this.refreshCloud());
    this.queue=next.then(()=>undefined,()=>undefined);
    return next;
  }
  private async refreshCloud() {
    const account=this.accountId, revision=this.cloudRevision, mode=this.mode();
    try {
      if(!account||!this.client||!this.online())throw new Error('Reconnect to synchronize your cloud workspace.');
      const [rows,result]=await Promise.all([
        this.readCloud(),
        this.client.from('workspace_preferences').select('settings,version').maybeSingle(),
      ]);
      if(result.error)throw result.error;
      if(account!==this.accountId)throw new Error('Cloud session changed. Sign in again.');
      if(revision!==this.cloudRevision||mode!==this.mode())return;
      this.prefs.set(result.data?backupPreferences(result.data.settings):defaults);
      this.preferencesVersion=result.data?.version??0;
      this.cloudRows.set(rows);
      this.lastSync.set(new Date().toISOString());
      this.syncError.set('');
    }catch(error){
      this.syncError.set(error && typeof error==='object' && 'message' in error ? String(error.message) : String(error));
      throw error;
    }
  }
  private async readCloud() {
    if (!this.client) throw new Error('Cloud configuration is unavailable.');
    const rows:Entry[] = [];
    for (let offset=0;;offset+=500) {
      const {data,error} = await this.client.from('workspace_entries').select('id,collection,created,updated,values').order('id').range(offset,offset+499);
      if (error) throw error;
      rows.push(...data.filter(validEntry));
      if (data.length < 500) break;
    }
    return rows;
  }
  localCount() {return this.local().filter(row => !row.demo).length;}
  async migrationPreview() {
    if(this.mode()!=='cloud') throw new Error('Open the cloud workspace first.');
    await this.refresh();
    const rows=this.local().filter(row=>!row.demo);
    const ids=new Set(this.cloudRows().map(row=>row.id));
    const signatures=new Set(this.cloudRows().map(row=>this.signature(row)));
    const skipped:string[]=[];
    for(const row of rows) {
      const signature=this.signature(row);
      if(ids.has(row.id) || signatures.has(signature)) skipped.push(String(row.values['name']));
      signatures.add(signature);
    }
    const counts=Object.entries(rows.reduce<Record<string,number>>((counts,row)=>{
      counts[row.collection]=(counts[row.collection]??0)+1;
      return counts;
    },{}));
    return {total:rows.length,skipped,counts,attachments:rows.filter(row=>row.values['attachment']).length};
  }
  async migrate() {
    if (this.mode() !== 'cloud') throw new Error('Open the cloud workspace first.');
    await this.refresh();
    const rows=this.local().filter(row=>!row.demo);
    const database=await this.database.get();
    const [files,settings]=await Promise.all([database.getAll('files'),database.get('prefs','settings')]);
    const accepted=await this.importEntries(rows,{migration:true,files,preferences:settings?backupPreferences(settings):undefined});
    return {accepted,skipped:rows.length-accepted};
  }
}
