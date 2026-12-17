import type { HuntingConfig, SheetImportMapping, SheetPreset } from './sheet-config';
import { Injectable, computed, signal } from '@angular/core';
import { openDB, type DBSchema } from 'idb';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createEntry, type Entry, type Values } from './model';
import { allFields, schemas } from './schema';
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
  private queue = Promise.resolve();
  private readonly channel = typeof BroadcastChannel==='undefined'?null:new BroadcastChannel('tradelens-updates');
  readonly ready = signal(false);
  readonly online = signal(navigator.onLine);
  readonly mode = signal<'local'|'cloud'>('local');
  readonly demo = signal(false);
  readonly dashboardPeriod = signal('Last 30 Days');
  readonly identity = signal('');
  readonly cloudConfigured = signal(false);
  readonly prefs = signal<Preferences>(defaults);
  readonly theme = signal<Theme>('system');
  readonly dark = signal(document.documentElement.dataset['theme'] === 'dark');
  readonly message = signal<{text:string; error:boolean}|null>(null);
  readonly visible = computed(() => this.mode() === 'cloud' ? this.cloudRows() : this.local().filter(row => !!row.demo === this.demo()));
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
  }

  private async load() {
    try {
      const database = await this.database;
      const [rows,prefs,demo,mode] = await Promise.all([database.getAll('entries'),database.get('prefs','settings'),database.get('prefs','demo'),database.get('prefs','mode')]);
      this.local.set(rows);
      if (isObject(prefs)) this.prefs.set({...defaults,...prefs});
      this.demo.set(demo === true);
      if (mode === 'cloud') {
        await this.setupCloud();
        if (this.identity()) await this.enterCloud();
      }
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
    const transaction=(await this.database).transaction('prefs','readwrite');
    const saved=await transaction.store.get('settings');
    const current={...defaults,...(isObject(saved)?saved:{})};
    const next={...current,...(typeof changes==='function'?changes(current):changes)};
    await transaction.store.put(next,'settings');
    await transaction.done;
    this.prefs.set(next);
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
  async backup() {
    const database=await this.database;
    const transaction=database.transaction(['entries','files','prefs'],'readonly');
    const local=this.mode()==='local';
    const [records,storedFiles,settings]=await Promise.all([
      local ? transaction.objectStore('entries').getAll() : this.cloudRows(),
      local ? transaction.objectStore('files').getAll() : [],
      transaction.objectStore('prefs').get('settings'),
      transaction.done,
    ]);
    const entries=records.filter(row=>!row.demo).map(row=>{
      if(local || !row.values['attachment'])return row;
      const values={...row.values};
      delete values['attachment'];
      return {...row,values};
    });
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
        if(files.length || preferences) throw new Error('Restore backups with local attachments in local mode before copying records to cloud.');
        await this.write(accepted,removed,true);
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
    return [row.collection,row.values['name'],row.values['product'],row.values['market'],row.values['platform']].map(value => String(value ?? '').trim().toLowerCase()).join('|');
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
    const next = this.queue.then(async ()=>{
      if(this.mode()==='cloud') {
        await this.refreshCloud();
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
        const {data} = await this.client.auth.getSession();
        this.identity.set(data.session?.user.email ?? '');
        this.client.auth.onAuthStateChange((_event,session) => {
          this.identity.set(session?.user.email ?? '');
          if (!session) {
            this.cloudRows.set([]);
            this.mode.set('local');
          }
        });
      } catch (error) {this.notify(error,true);}
    })();
    return this.initializedCloud;
  }
  async signIn(email:string) {
    if (!this.client) throw new Error('Cloud configuration is unavailable.');
    const base=new URL(document.baseURI);
    const redirect=base.pathname==='/'?new URL('settings',base):base;
    const {error}=await this.client.auth.signInWithOtp({email,options:{emailRedirectTo:redirect.href}});
    if (error) throw error;
  }
  async signOut() {
    const result = await this.client?.auth.signOut();
    if (result?.error) throw result.error;
    await this.enterLocal();
  }
  async enterLocal() {
    this.mode.set('local');
    await (await this.database).put('prefs','local','mode');
  }
  async enterCloud() {
    if (!this.identity()) throw new Error('Sign in to open your cloud workspace.');
    await this.refreshCloud();
    this.mode.set('cloud');
    this.demo.set(false);
    const database = await this.database;
    await Promise.all([database.put('prefs','cloud','mode'),database.put('prefs',false,'demo')]);
  }
  private async refreshCloud() {
    if (!this.client) return;
    const rows:Entry[] = [];
    for (let offset=0;;offset+=500) {
      const {data,error} = await this.client.from('workspace_entries').select('id,collection,created,updated,values').order('id').range(offset,offset+499);
      if (error) throw error;
      rows.push(...data.filter(validEntry));
      if (data.length < 500) break;
    }
    this.cloudRows.set(rows);
  }
  localCount() {return this.local().filter(row => !row.demo).length;}
  async migrationPreview() {
    if(this.mode()!=='cloud') throw new Error('Open the cloud workspace first.');
    await this.refreshCloud();
    const rows=this.local().filter(row=>!row.demo);
    const ids=new Set(this.cloudRows().map(row=>row.id));
    const signatures=new Set(this.cloudRows().map(row=>this.signature(row)));
    const skipped:string[]=[];
    for(const row of rows) {
      const signature=this.signature(row);
      if(ids.has(row.id) || signatures.has(signature)) skipped.push(String(row.values['name']));
      signatures.add(signature);
    }
    return {total:rows.length,skipped,attachments:rows.filter(row=>row.values['attachment']).length};
  }
  async migrate() {
    if (this.mode() !== 'cloud') throw new Error('Open the cloud workspace first.');
    await this.refreshCloud();
    const rows=this.local().filter(row=>!row.demo);
    const accepted=await this.importEntries(rows.map(row=>{
      const values={...row.values};
      delete values['attachment'];
      return {...row,values};
    }),{migration:true});
    return {accepted,skipped:rows.length-accepted};
  }
}
