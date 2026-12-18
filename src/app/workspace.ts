import type { HuntingConfig, SheetImportMapping, SheetPreset } from './sheet-config';
import { Injectable, computed, signal } from '@angular/core';
import { openDB, type DBSchema } from 'idb';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createEntry, type Entry, type Values } from './model';
import { allFields, schemas } from './schema';
import { researchAssessment } from './decision';
import { inventoryBalance, score } from './finance';
import { validatePreset, type FeePreset } from './fee-presets';

interface Database extends DBSchema {
  entries: {key:string; value:Entry};
  prefs: {key:string; value:unknown};
  files: {key:string; value:StoredFile};
}
interface StoredFile {id:string; name:string; type:string; data:Blob;}
interface BackupFile {id:string; name:string; type:string; data:string;}
const allowedFiles = ['application/pdf','image/png','image/jpeg','image/webp','text/plain'];
const maxAttachmentSize = 5_000_000;
export type Theme = 'light'|'dark'|'system';
const databaseVersion = 2;
const maxBackupSize = 30_000_000;
const db = () => openDB<Database>('tradelens',databaseVersion,{upgrade(database,previousVersion) {
  if(previousVersion<1) {
    database.createObjectStore('entries',{keyPath:'id'});
    database.createObjectStore('prefs');
  }
  if(previousVersion<2) database.createObjectStore('files',{keyPath:'id'});
}});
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
  huntingSheets:HuntingConfig[]; huntingMappings:SheetImportMapping[]; huntingPresets:SheetPreset[]; huntingActive:string;
}
export const defaults: Preferences = {
  currency:'USD',market:'USA',platform:'eBay',targetMargin:20,priceAlert:10,titleLimit:80,
  score:{},scoreVersion:1,scores:{1:{}},columns:{},presets:{},read:[],recent:[],feePresets:[],lastBackup:'',analysis:{},huntingSheets:[],huntingMappings:[],huntingPresets:[],huntingActive:'main',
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
  if(!Array.isArray(settings.huntingSheets)||!settings.huntingSheets.every(sheet=>isObject(sheet)&&typeof sheet.id==='string'&&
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
  private readonly database = db();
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
    this.channel?.addEventListener('message',()=>void this.database.then(database=>database.getAll('entries')).then(rows=>this.local.set(rows)).catch(error=>this.notify(error,true)));
    void this.load();
    window.addEventListener('focus',()=>{if(this.mode()==='cloud'&&this.online())void this.refresh().catch(()=>{});});
    window.addEventListener('online',()=>{if(this.mode()==='cloud')void this.refresh().catch(()=>{});});
  }

  private async load() {
    const authCallback=new URLSearchParams(location.hash.slice(1)).has('access_token')||new URLSearchParams(location.search).has('code');
    try {
      const database = await this.database;
      const [rows,prefs,demo,mode] = await Promise.all([database.getAll('entries'),database.get('prefs','settings'),database.get('prefs','demo'),database.get('prefs','mode')]);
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
  entries(collection:string) { return this.visible().filter(row => row.collection === collection); }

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
  async draft(key:string) {
    const value = await (await this.database).get('prefs',key);
    if(!isObject(value)) return null;
    if(isObject(value['values']) && typeof value['revision']==='string') return value as unknown as EditorDraft;
    return {values:value as Values,revision:''};
  }
  async saveDraft(key:string,value:EditorDraft) {
    await (await this.database).put('prefs',value,key);
  }
  async removeDraft(key:string) {
    await (await this.database).delete('prefs',key);
  }
  async settings(changes:Partial<Preferences>|((current:Preferences)=>Partial<Preferences>)) {
    if(this.mode()==='cloud')return this.updateHuntingSheet(changes,[]);

    const transaction=(await this.database).transaction('prefs','readwrite');
    const saved=await transaction.store.get('settings');
    const current={...defaults,...(isObject(saved)?saved:{})};
    const next={...current,...(typeof changes==='function'?changes(current):changes)};
    await transaction.store.put(next,'settings');
    await transaction.done;
    this.prefs.set(next);
  }
  updateHuntingSheet(changes:Parameters<Workspace['settings']>[0]|undefined,rows:Entry[]) {
    return this.serial(async () => {
      const existing=new Map(this.visible().map(row=>[row.id,row]));
      const updated=rows.map(row=>{
        const current=existing.get(row.id);
        if(current && current.updated!==row.updated)throw new Error('A record changed. Reload the sheet before trying again.');
        const stamp=new Date(Math.max(Date.now(),Date.parse(row.updated)+1)).toISOString();
        return {...row,updated:stamp,demo:this.mode()==='local'&&this.demo()};
      });
      if(this.mode()==='local'){
        const saved=await (await this.database).get('prefs','settings');
        const current={...defaults,...(isObject(saved)?saved:{})};
        const settings=changes?{...current,...(typeof changes==='function'?changes(current):changes)}:undefined;
        await this.writeLocal(updated,[],[],settings);
      }else {
        const current=this.prefs();
        const settings=changes?{...current,...(typeof changes==='function'?changes(current):changes)}:null;
        await this.commitCloudRows(updated,settings,existing);
      }
    });
  }
  async setDemo(enabled:boolean) {
    if (this.mode() !== 'local') await this.enterLocal();
    if (enabled && !this.local().some(row => row.demo)) {
      const {demoEntries} = await import('./demo');
      await this.writeLocal(demoEntries());
    }
    await (await this.database).put('prefs',enabled,'demo');
    this.demo.set(enabled);
  }
  async resetDemo() {
    const ids = this.local().filter(row => row.demo).map(row => row.id);
    await this.writeLocal([],ids);
    await this.setDemo(true);
  }

  assessResearch(values:Values, productId?:string) {
    const preferences=this.prefs();
    const associated=values['product']||productId;
    const linkedRisk=!!associated&&this.entries('risks').some(row=>row.values['status']!=='Archived'&&row.values['product']===associated&&
      (['High','Critical'].includes(String(row.values['risk']))||row.values['compliance']==='Failed'));
    return researchAssessment(values,preferences.scores[Number(values['scoreVersion'])]??preferences.score,preferences.targetMargin,linkedRisk);
  }

  save(collection:string,values:Values,previous?:Entry,attachment?:StoredFile) {
    return this.serial(async () => {
      const current = previous ? this.visible().find(row => row.id === previous.id) : undefined;
      if (previous && current?.updated !== previous.updated) throw new Error('This record changed. Reopen it before saving.');
      const clean:Values = {...values,name:String(values['name'] ?? '').trim()};
      if(current)for(const key of Object.keys(clean).filter(key=>key.startsWith('sheetDefault_'))){
        const field=key.slice(key.indexOf('_',13)+1);
        if(clean[key]===current.values[key] && clean[field]!==current.values[field])delete clean[key];
      }
      this.validate(collection, clean);
      this.checkRelationships(collection,clean,new Map(this.visible().map(row=>[row.id,row.collection])));
      if ((collection === 'products' || collection === 'research') && clean['status'] === 'Approved') {
        const associated = clean['product'] || previous?.id;
        const blockingRisk = !!associated && this.entries('risks').some(risk => risk.values['product'] === associated &&
          (risk.values['risk'] === 'Critical' || risk.values['compliance'] === 'Failed'));
        if (score(clean).blocked || blockingRisk) throw new Error('Resolve critical risks or failed compliance before approving this research.');
      }
      if (collection === 'products' || collection === 'research') clean['scoreVersion'] = this.prefs().scoreVersion;
      const row = {...createEntry(collection,clean,current),demo:this.mode() === 'local' && this.demo()};
      if(current && row.updated<=current.updated) row.updated=new Date(Date.parse(current.updated)+1).toISOString();
      if (collection === 'movements') {
        if (!current) row.created = row.updated = new Date(this.nextMovementTime(this.entries('movements'))).toISOString();
        if (current?.values['order']) throw new Error('Update this stock movement through its order.');
        if (current && current.values['item'] !== row.values['item']) throw new Error('Create a new stock movement to change the stock item.');
        this.checkStock(row, current?.id);
      }
      if (collection === 'inventory' && current) {
        delete row.values['available'];
        delete row.values['reserved'];
      }
      const orderMovement = collection === 'orders' ? this.orderMovement(row) : undefined;
      const rows=orderMovement?[row,orderMovement]:[row];
      if(attachment) await this.writeLocal(rows,[],[attachment]);
      else if(this.mode()==='cloud'&&!orderMovement&&collection!=='movements'&&collection!=='orders'){
        await this.commitCloudRows(rows,null,new Map(current?[[current.id,current]]:[]));
      }else await this.write(rows);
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
        const acceptsNegative = collection === 'orders' && field.key === 'actual';
        if (!Number.isFinite(parsed) || !acceptsNegative && parsed < 0 || field.kind === 'integer' && !Number.isSafeInteger(parsed) || field.max != null && parsed > field.max) throw new Error(field.label + ' is out of range.');
        values[field.key] = parsed;
      }
      if (field.kind === 'url' && !(field.key === 'image' && String(value).startsWith('/demo/'))) {
        try {
          if (!['http:','https:'].includes(new URL(String(value)).protocol)) throw new Error();
        } catch { throw new Error(field.label + ' must use an HTTP or HTTPS address.'); }
      }
    }
    if (collection === 'movements') {
      if (!values['item']) throw new Error('Select a stock item.');
      if (!(Number(values['quantity']) > 0)) throw new Error('Enter at least one unit.');
      if (!allFields('movements').find(field=>field.key==='type')?.options?.includes(String(values['type'])))
        throw new Error('Choose a valid movement type.');
    }
    if (collection === 'research' && !values['product']) throw new Error('Select a product for this market research record.');
    if (collection === 'exchange-rates' && (!(Number(values['rate']) > 0) || !values['currency'] || !values['target'] || !values['date'])) throw new Error('Enter both currencies, a positive rate, and an effective date.');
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
      const references = this.visible().some(entry => entry.id !== row.id &&
        allFields(entry.collection).some(field => field.relation === row.collection && entry.values[field.key] === row.id));
      if (references) throw new Error('This record is linked from other records. Remove or change those links first.');
      if (row.collection === 'movements') {
        if (row.values['order']) throw new Error('Order-generated stock history is protected. Record a correcting movement.');
        const rest = this.entries('movements').filter(entry => entry.values['item'] === row.values['item'] && entry.id !== row.id)
          .sort((a,b) => a.created.localeCompare(b.created));
        if (!inventoryBalance(rest.map(entry => entry.values))) throw new Error('Deleting this movement would invalidate the stock ledger.');
      }
      await this.write([],[row.id]);
    });
  }
  async attach(row:Entry,file:File) {
    if (!['documents','expenses'].includes(row.collection)) throw new Error('Attachments are available for documents and expenses.');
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
    const file=await (await this.database).get('files',row.id);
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
    const database=await this.database;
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
    const IDs=new Set(rows.filter(row=>['documents','expenses'].includes(row.collection)).map(row=>row.id));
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
      const linked = new Map(imported.map(row => [row.id,row.collection]));
      for(const row of accepted) this.checkRelationships(row.collection,row.values,linked);
      for (const inventory of imported.filter(row => row.collection === 'inventory')) {
        const movements = imported.filter(row => row.collection === 'movements' && row.values['item'] === inventory.id).sort((a,b) => a.created.localeCompare(b.created));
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
  private async commitCloudRows(rows:Entry[],settings:Preferences|null,expected:Map<string,Entry>) {
    const account=this.accountId;
    const recordChanges=rows.map(row=>({...row,expectedUpdated:expected.get(row.id)?.updated??null}));
    const {data,error}=await this.client!.rpc('update_hunting_sheet',{
      expected_version:this.preferencesVersion,new_settings:settings,record_changes:recordChanges,
    });
    if(error)throw error;
    if(account!==this.accountId)throw new Error('The cloud session changed. Sign in and refresh.');
    this.preferencesVersion=data;
    if(settings)this.prefs.set(settings);
    const replaced=new Set(rows.map(row=>row.id));
    this.cloudRows.update(current=>[...current.filter(row=>!replaced.has(row.id)),...rows]);
    this.lastSync.set(new Date().toISOString());
  }
  private mergeCloudPreferences(incoming:Preferences):Preferences {
    const current=this.prefs();
    const merge=<T>(current:T[],imported:T[],key:(item:T)=>string)=>[...new Map([...imported,...current].map(item=>[key(item),item])).values()];
    return {...current,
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
    const changed=new Map(rows.map(row=>[row.id,row]));
    const deleted=new Set(remove);
    this.cloudRows.update(current=>[...current.filter(row=>!changed.has(row.id)&&!deleted.has(row.id)),...rows]);
  }
  private async writeLocal(rows:Entry[],remove:string[] = [],files:StoredFile[] = [],preferences?:Preferences,clearAttachments:string[]=[]){
    const database = await this.database;
    const transaction = database.transaction(['entries','files','prefs'],'readwrite',{durability:'strict'});
    const entries=transaction.objectStore('entries'), attachments=transaction.objectStore('files');
    await Promise.all([...rows.map(row=>entries.put(row)),...remove.flatMap(id=>[entries.delete(id),attachments.delete(id)]),
      ...clearAttachments.map(id=>attachments.delete(id)),...files.map(file=>attachments.put(file)),
      ...(preferences?[transaction.objectStore('prefs').put(preferences,'settings')]:[]),transaction.done]);
    if(preferences) this.prefs.set(preferences);
    this.local.set(await database.getAll('entries'));
    this.channel?.postMessage('entries');
  }
  private serial<T>(operation:()=>Promise<T>):Promise<T> {
    const mode=this.mode(), owner=this.accountId;
    const next = this.queue.then(async ()=>{
      if(mode!==this.mode()||owner!==this.accountId)throw new Error('Workspace changed. Reopen the record before saving.');
      if(mode==='cloud') {
        await this.refresh();
        if(mode!==this.mode()||owner!==this.accountId)throw new Error('Cloud session changed. Sign in again.');
        return operation();
      }
      if(!navigator.locks)return operation();
      return await navigator.locks.request('tradelens-write',async ()=>{
        this.local.set(await (await this.database).getAll('entries'));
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
    await (await this.database).put('prefs','cloud','mode');
  }
  async enterLocal() {
    this.sessionExpired.set(false);
    const database=await this.database;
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
    const database = await this.database;
    await Promise.all([database.put('prefs','cloud','mode'),database.put('prefs',false,'demo')]);
  }
  async refresh() {
    const account=this.accountId;
    try {
      if(!account||!this.client||!this.online())throw new Error('Reconnect to synchronize your cloud workspace.');
      const [rows,result]=await Promise.all([
        this.readCloud(),
        this.client.from('workspace_preferences').select('settings,version').maybeSingle(),
      ]);
      if(result.error)throw result.error;
      if(account!==this.accountId)throw new Error('Cloud session changed. Sign in again.');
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
    const database=await this.database;
    const [files,settings]=await Promise.all([database.getAll('files'),database.get('prefs','settings')]);
    const accepted=await this.importEntries(rows,{migration:true,files,preferences:settings?backupPreferences(settings):undefined});
    return {accepted,skipped:rows.length-accepted};
  }
}
