import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { defaults, Workspace, type Theme, type WorkspaceBackup } from './workspace';
import { currencies, markets, platforms } from './model';
import { currentScoreConfig, factors } from './finance';
import { download } from './files';
import { validatePreset, type FeePreset } from './fee-presets';

@Component({selector:'tl-settings',imports:[DatePipe,FormsModule,RouterLink,LucideAngularModule],templateUrl:'./settings.html'})
export class Settings {
  readonly store=inject(Workspace);
  readonly themes:Theme[]=['light','dark','system'];
  readonly currencies=currencies;
  readonly markets=markets;
  readonly platforms=platforms;
  readonly factors=factors;
  readonly busy=signal(false);
  readonly backup=signal<WorkspaceBackup|null>(null);
  readonly restorePreferences=signal(false);
  readonly migration=signal<Awaited<ReturnType<Workspace['migrationPreview']>>|null>(null);
  readonly copying=signal(false);
  get backupDue() {
    const date=Date.parse(this.store.prefs().lastBackup);
    return !Number.isFinite(date)||Date.now()-date>=30*86_400_000;
  }
  readonly scoreSettings=signal<Record<string,number>>({});
  readonly fee=signal<FeePreset>(this.emptyFee());
  private emptyFee():FeePreset {
    return {id:'',name:'',marketplace:'',marketRate:0,fixedFee:0,paymentRate:0,paymentFixed:0,feeBase:'Total revenue'};
  }
  editFee(id:string) {
    const saved=this.store.prefs().feePresets.find(preset=>preset.id===id);
    this.fee.set(saved?{...saved}:this.emptyFee());
  }
  async saveFee() {
    await this.run(async ()=>{
      const draft=this.fee();
      validatePreset(draft);
      const saved={...draft,id:draft.id||crypto.randomUUID(),name:draft.name.trim()};
      const all=this.store.prefs().feePresets.filter(preset=>preset.id!==saved.id);
      await this.store.settings({feePresets:[...all,saved]});
      this.fee.set(this.emptyFee());
    },'Fee preset saved.');
  }
  async removeFee() {
    const draft=this.fee();
    if (!draft.id) return;
    await this.run(async ()=>{
      await this.store.settings({feePresets:this.store.prefs().feePresets.filter(preset=>preset.id!==draft.id)});
      this.fee.set(this.emptyFee());
    },'Fee preset removed.');
  }
  constructor(){void this.store.setupCloud();}
  async setPreference(key:string,value:string|number){
    if(typeof value==='number'&&(!Number.isFinite(value)||value<0||['targetMargin','priceAlert'].includes(key)&&value>100||key==='titleLimit'&&(!Number.isSafeInteger(value)||value<1))) {
      this.store.notify('Enter a valid preference.',true);return;
    }
    await this.run(()=>this.store.settings({[key]:value}),'Preference saved.');
  }
  changeScore(key:string,value:number){this.scoreSettings.update(current=>({...current,[key]:Number(value)}));}
  async saveScore(){
    const score:Record<string,number>={};
    for(const factor of this.factors){
      const weight=Number(this.scoreValue(factor.key,factor.weight));
      if(!Number.isFinite(weight)||weight<0||weight>100){this.store.notify('Weights must be between 0 and 100.',true);return;}
      score[factor.key]=weight;
      if(factor.target!==undefined){
        const key=factor.key+'Target';
        const target=Number(this.scoreValue(key,factor.key==='profit'?this.store.prefs().targetMargin:factor.target));
        if(!Number.isFinite(target)||target<=0){this.store.notify('Scoring benchmarks must be positive.',true);return;}
        score[key]=target;
      }
    }
    if(Math.abs(this.factors.reduce((sum,factor)=>sum+score[factor.key],0)-100)>0.0001){this.store.notify('Scoring weights must add up to 100.',true);return;}
    const scoreVersion=this.store.prefs().scoreVersion+1;
    await this.run(()=>this.store.settings({score,scoreVersion,scores:{...this.store.prefs().scores,[scoreVersion]:score}}),'Scoring configuration saved.');
    this.scoreSettings.set({});
  }
  scoreValue(key:string,fallback:number){return this.scoreSettings()[key]??currentScoreConfig(this.store.prefs().score)[key]??fallback;}
  async export(){
    await this.run(async ()=>{
      const {json,exportedAt}=await this.store.backup();
      download('tradelens-backup.json',json,'application/json');
      await this.store.settings({lastBackup:exportedAt});
    },'Backup download started.');
  }
  async read(event:Event){
    const element=event.target as HTMLInputElement;
    const file=element.files?.[0];
    if(!file)return;
    this.backup.set(null);
    this.restorePreferences.set(false);
    await this.run(async ()=>{
      if(file.size>30_000_000)throw new Error('This backup exceeds 30 MB.');
      this.backup.set(this.store.readBackup(await file.text()));
    });
    element.value='';
  }
  async restore(replace:boolean){
    const backup=this.backup();if(!backup)return;
    if(!confirm(replace?'Replace all local business records and their attachments with this backup?':'Merge this backup into the active workspace?'))return;
    await this.run(async ()=>{
      const accepted=await this.store.restoreBackup(backup,replace,this.restorePreferences() && this.store.mode()==='local');
      this.backup.set(null);
      this.store.notify(accepted+' records restored. '+(backup.entries.length-accepted)+' duplicates skipped.');
    });
  }
  async previewMigration(){
    await this.run(async ()=>this.migration.set(await this.store.migrationPreview()));
  }
  async migrate(){
    if(!this.migration() || !confirm('Copy local records and skip matching records? Existing cloud records and your local workspace will be kept.'))return;
    await this.run(async ()=>{
      this.copying.set(true);
      try {
        const {accepted,skipped}=await this.store.migrate();
        this.migration.set(null);
        this.store.notify(accepted+' records copied. '+skipped+' matches skipped.');
      } finally {this.copying.set(false);}
    });
  }
  async reset(){
    if(!confirm('Restore default preferences?'))return;
    const scores=this.store.prefs().scores;
    const scoreVersion=this.store.prefs().scoreVersion+1;
    await this.run(()=>this.store.settings({...defaults,scoreVersion,scores:{...scores,[scoreVersion]:{}}}),'Default preferences restored.');
    this.store.setTheme('system');
  }
  async run(action:()=>Promise<unknown>,success?:string){
    if(this.busy())return;
    this.busy.set(true);
    try {await action();if(success)this.store.notify(success);}
    catch(error){this.store.notify(error,true);}
    finally{this.busy.set(false);}
  }
  demo(enabled:boolean){return this.run(()=>this.store.setDemo(enabled),enabled?'Demo workspace opened.':'Local workspace opened.');}
  resetDemo(){if(confirm('Reset all sample records?'))void this.run(()=>this.store.resetDemo(),'Demo records reset.');}
  cloud(){return this.run(()=>this.store.enterCloud(),'Cloud workspace opened.');}
  local(){return this.run(()=>this.store.enterLocal(),'Local workspace opened.');}
  private readonly router=inject(Router);
  backupLocal(){return this.run(async ()=>{
    const {json}=await this.store.backup(true);
    download('tradelens-local-backup.json',json,'application/json');
  },'Local backup downloaded.');}
  refreshCloud(){return this.run(()=>this.store.refresh(),'Cloud workspace synchronized.');}
  signout(){return this.run(async ()=>{
    await this.store.signOut();
    await this.router.navigate(['/login']);
  },'Signed out of cloud workspace.');}
}
