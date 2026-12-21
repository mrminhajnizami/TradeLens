import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule } from 'lucide-angular';
import { Plot, type Series } from './chart';
import { Workspace } from './workspace';
import { amount, dateOnly, enumValue, flags, markets, number, statuses, type Entry, type Value } from './model';
import { financialPeriod, stockMetrics } from './operations';
import { profit } from './finance';
import { monthlySales, qualityLabel } from './decision';
import { defaultHuntingSheet, hasSavedSheet, sheetMembership, sheetTemplate } from './sheet-config';

const statusColors:Record<string,string> = {Approved:'#55c96a',Researching:'#a0e5da',Rejected:'#8097c0','On hold':'#d0dbea',Draft:'#b6c2cf',Shortlisted:'#4fa8c0',Listed:'#209d88','Needs more information':'#e8b765'};
const marketColors = ['#36b7b0','#62cdc6','#008b80','#b9e9e6','#65a5b7','#95d4c5'];
const periods:Record<string,number> = {'Last 7 Days':7,'Last 30 Days':30,'Last 90 Days':90,'All Time':0};
@Component({
  selector:'tl-dashboard',imports:[FormsModule,RouterLink,LucideAngularModule,Plot],templateUrl:'./dashboard.html',
})
export class Dashboard {
  readonly store = inject(Workspace);
  readonly flag = flags;
  readonly markets = markets;
  readonly statuses = statuses;
  readonly amount = amount;
  readonly display = enumValue;
  readonly numeric = number;
  productImage(value:Value | undefined) {
    const image=enumValue(value);
    return image.startsWith('/demo/')?image.slice(1):image;
  }
  readonly dateRange = this.store.dashboardPeriod;
  readonly search = signal('');
  readonly market = signal('');
  readonly status = signal('');
  readonly sort = signal<{key:string; asc:boolean}>({key:'created',asc:false});
  readonly page = signal(0);
  readonly menu = signal('');
  readonly pageSize = 5;
  readonly sheetOptions = computed(()=>{
    const saved = this.store.prefs().huntingSheets;
    const main = saved.find(sheet=>sheet.id===defaultHuntingSheet.id)??defaultHuntingSheet;
    return [main,...saved.filter(sheet=>sheet.id!==main.id&&!sheet.archived&&sheetTemplate(sheet.template).collection==='products')];
  });
  private readonly selectedSheet = signal('');
  readonly sheet = computed(()=>this.sheetOptions().find(sheet=>sheet.id===this.selectedSheet())?.id??'');
  readonly products = computed(()=>this.store.entries('products').filter(row =>
    row.values['status']!=='Archived'&&hasSavedSheet('products',sheetMembership(row),this.store.prefs().huntingSheets)&&
    (!this.sheet()||sheetMembership(row)===this.sheet())));
  readonly productMarkets=computed(()=>[...new Set(this.products().map(row=>enumValue(row.values['market'])).filter(Boolean))].sort());
  readonly recent = computed(()=>this.products().filter(row => this.inPeriod(row)));
  readonly suppliers = computed(()=>this.store.entries('suppliers').filter(row => this.inPeriod(row)));
  readonly decisions = computed(()=>new Map(this.products().map(row=>[row.id,this.store.assessResearch(row.values,row.id)])));
  readonly attention = computed(()=>{
    const grouped = new Map<string,Entry[]>();
    for(const row of this.store.entries('research')){
      const product=enumValue(row.values['product']);
      if(!product||['Archived','Rejected'].includes(enumValue(row.values['status'])))continue;
      const records=grouped.get(product)??[];
      records.push(row);
      grouped.set(product,records);
    }
    const stats={researching:0,complete:0,awaiting:0,review:0};
    for(const product of this.recent()){
      const related=grouped.get(product.id)??[];
      const catalog=this.decisions().get(product.id)!;
      const assessments=[catalog,...related.map(row=>this.store.assessResearch(row.values))];
      if([product,...related].some(row=>row.values['status']==='Researching'))stats.researching++;
      if(assessments.some(assessment=>assessment.complete))stats.complete++;
      if(assessments.some(assessment=>assessment.verdict==='Supplier validation required'))stats.awaiting++;
      if(catalog.estimate&&!catalog.costingComplete)stats.review++;
    }
    return stats;
  });
  readonly sales = monthlySales;
  readonly qualityLabel = qualityLabel;
  readonly chartSelection = signal(this.dateRange());
  readonly periodOptions = Object.keys(periods);
  readonly statusRows = computed(() => {
    const counts = new Map<string,number>();
    for (const row of this.recent()) {
      const status = this.statusFor(row);
      counts.set(status,(counts.get(status) ?? 0) + 1);
    }
    return ['Approved','Researching','Rejected','On hold',...statuses.filter(status => !['Approved','Researching','Rejected','On hold'].includes(status))]
      .filter(status => counts.has(status)).map(status => ({status,count:counts.get(status)!,color:statusColors[status] || '#94a3b8',
        percent:Math.round(counts.get(status)! / this.recent().length * 100)}));
  });
  readonly statusLabels = computed(()=>this.statusRows().length ? this.statusRows().map(row => row.status) : ['No records']);
  readonly statusSeries = computed<Series[]>(()=>[{label:'Products',color:'#94a3b8',data:this.statusRows().length ? this.statusRows().map(row => row.count) : [1]}]);
  readonly statusPalette = computed(()=>this.statusRows().length ? this.statusRows().map(row => row.color) : [this.store.dark()?'#29394e':'#e4ecf1']);
  readonly statusSummary = computed(()=>this.statusRows().length ? this.statusRows().map(row=>row.status+' '+row.count).join(', ') : 'No product statuses to display');
  readonly marketRows = computed(()=> {
    const labels = new Map<string,number>();
    for (const row of this.recent()) {
      const market = enumValue(row.values['market']);
      if (market) labels.set(market,(labels.get(market) ?? 0)+1);
    }
    return [...labels.entries()].sort((a,b)=>this.marketOrder(a[0])-this.marketOrder(b[0])).slice(0,10);
  });
  readonly marketLabels = computed(()=>this.marketRows().length ? this.marketRows().map(row=>row[0]) : ['UK','USA','AUS','Spain']);
  readonly marketSeries = computed<Series[]>(()=>[{label:'Products',color:'#0d9488',data:this.marketRows().length ? this.marketRows().map(row=>row[1]) : [0,0,0,0]}]);
  readonly marketPalette = computed(()=>this.marketLabels().map((_,index)=>marketColors[index%marketColors.length]));
  readonly marketSummary = computed(()=>this.marketRows().length ? this.marketRows().map(row=>row.join(' ')).join(', ') : 'No target market records to display');
  readonly activity = computed(() => {
    const explicit = periods[this.chartSelection()];
    const history = this.products();
    const min = history.reduce((time,row)=>Math.min(time,Date.parse(row.created)),Date.now());
    const days = explicit || Math.max(7,Math.ceil((Date.now()-min)/86_400_000));
    const buckets = days <= 7 ? 7 : days <= 30 ? 4 : 6;
    const hunted = Array<number>(buckets).fill(0);
    const approved = Array<number>(buckets).fill(0);
    for (const row of history) {
      const age = (Date.now()-Date.parse(row.created))/86_400_000;
      if (age >= 0 && age <= days) {
        const bucket = Math.max(0,Math.min(buckets-1,buckets-1-Math.floor(age*buckets/days)));
        hunted[bucket]++;
        if (this.statusFor(row) === 'Approved') approved[bucket]++;
      }
    }
    const labels = Array.from({length:buckets},(_,index) => days===7 ? dateOnly(new Date(Date.now()-(6-index)*86_400_000)).slice(5) :
      days<=30 ? 'Week '+(index+1) : 'Period '+(index+1));
    return {labels,series:[
      {label:'Products Hunted',data:hunted,color:'#009d8e',background:'rgba(36, 180, 166, .13)'},
      {label:'Currently Approved',data:approved,color:'#7995bf'},
    ],summary:history.length ? labels.map((label,index)=>label+': '+hunted[index]+' hunted, '+approved[index]+' currently approved').join('; ') : 'No research activity in this period'};
  });
  readonly kpis = computed(() => {
    const current = this.recent(), previous = this.products().filter(row=>this.inPeriod(row,true));
    const currentSuppliers = this.suppliers(), previousSuppliers = this.store.entries('suppliers').filter(row=>this.inPeriod(row,true));
    const approved = (rows:Entry[])=>rows.filter(row=>this.statusFor(row)==='Approved').length;
    const margin = (rows:Entry[])=>{
      const margins = rows.map(row=>{const assessment=this.decisions().get(row.id);return assessment?.costingComplete?assessment.market.base?.margin:null;}).filter((value):value is number=>value!=null);
      return margins.length ? margins.reduce((sum,value)=>sum+value,0)/margins.length : null;
    };
    const change = (value:number, base:number) => base > 0 ? (value-base)/base*100 : null;
    const currentMargin = margin(current), previousMargin = margin(previous);
    return [
      {label:'Products Hunted',icon:'box',style:'teal',value:String(current.length),delta:change(current.length,previous.length),unit:'%'},
      {label:'Approved Products',icon:'circle-check',style:'green',value:String(approved(current)),delta:change(approved(current),approved(previous)),unit:'%'},
      {label:'Estimated Average Margin',icon:'arrow-up-right',style:'teal',value:currentMargin==null?'—':currentMargin.toFixed(1)+'%',delta:currentMargin!=null&&previousMargin!=null ? currentMargin-previousMargin:null,unit:' pp'},
      {label:this.sheet()?'Workspace Suppliers':'Registered Suppliers',icon:'users',style:'teal',value:String(currentSuppliers.length),delta:change(currentSuppliers.length,previousSuppliers.length),unit:'%'},
    ];
  });
  readonly operationProduct=signal('');
  readonly operationStore=signal('');
  readonly operationMarket=signal('');
  readonly operationStores=computed(()=>this.store.entries('clients'));
  readonly operationSummary=computed(()=>{
    const product=this.operationProduct(), client=this.operationStore(), market=this.operationMarket();
    const days=periods[this.dateRange()];
    const scope={product,client,market,start:days?dateOnly(new Date(Date.now()-(days-1)*86_400_000)):'',date:days?dateOnly():''};
    const allRows=['orders','returns','expenses','inventory','movements','clients','courier-records'].flatMap(collection=>this.store.entries(collection));
    const products=new Map(this.products().map(row=>[row.id,row.values]));
    const links=new Map(allRows.filter(row=>row.collection==='orders'||row.collection==='inventory').map(row=>[row.id,row.values]));
    const relatedProduct=(row:Entry)=>row.values['product']??(links.get(String(row.values['order']))??links.get(String(row.values['item'])))?.['product'];
    const inSheet=(row:Entry)=>!this.sheet()||products.has(String(relatedProduct(row)));
    const rows=allRows.filter(row=>row.collection==='clients'||inSheet(row));
    const match=(row:Entry)=>{
      const productId=relatedProduct(row);
      const related=products.get(String(productId));
      return inSheet(row)&&(!product||productId===product)&&
        (!client||(row.values['client']??related?.['client'])===client)&&(!market||(row.values['market']??related?.['market'])===market);
    };
    const ads=this.store.entries('advertising').filter(row=>{
      const date=enumValue(row.values['date'],row.created).slice(0,10);
      return match(row)&&(!days||date>=scope.start&&date<=scope.date);
    });
    const stock=this.store.entries('inventory').filter(match);
    const currencies=[...new Set([...rows.filter(row=>['orders','expenses','returns'].includes(row.collection)&&match(row)),...ads,...stock]
      .map(row=>enumValue(row.values['currency'])).filter(Boolean))];
    return currencies.sort().map(currency=>{
      const finance=financialPeriod({...scope,currency},rows)!;
      const matchingStock=stock.filter(row=>row.values['currency']===currency);
      const levels=matchingStock.map(row=>stockMetrics(row,this.store.entries('movements'),this.store.stock(row.id)));
      const inventoryValue=levels.some(level=>level.stockValue===null)?null:levels.reduce((total,level)=>total+(level.stockValue??0),0);
      const lowStock=matchingStock.filter((row,index)=>{
        const threshold=number(row.values['reorder']), available=levels[index].availableStock;
        return threshold!==null&&available!==null&&available<=threshold;
      }).length;
      const matchingAds=ads.filter(row=>row.values['currency']===currency);
      const completeSpend=matchingAds.every(row=>number(row.values['spend'])!==null);
      const spend=completeSpend?matchingAds.reduce((sum,row)=>sum+(number(row.values['spend'])??0),0):null;
      const roas=spend&&matchingAds.every(row=>number(row.values['revenue'])!==null)?
        matchingAds.reduce((sum,row)=>sum+(number(row.values['revenue'])??0),0)/spend:null;
      return {currency,finance,inventoryValue,lowStock,spend,roas};
    });
  });
  readonly operatingChart=computed(()=>{
    const entry=this.operationSummary()[0];
    if(this.operationSummary().length!==1||!entry||entry.finance.netRevenue===null||entry.finance.netProfit===null)return null;
    return {labels:['Net revenue','Net profit','Cash received'],series:[{label:entry.currency,data:[entry.finance.netRevenue,entry.finance.netProfit,entry.finance.cashIn],color:'#009d8e'}],
      summary:entry.currency+' net revenue '+entry.finance.netRevenue+', net profit '+entry.finance.netProfit+', cash received '+entry.finance.cashIn};
  });
  readonly filtered = computed(() => {
    const search = this.search().trim().toLowerCase();
    const {key,asc} = this.sort();
    return this.recent().filter(row => (!this.market() || row.values['market'] === this.market()) &&
      (!this.status() || this.status() === this.statusFor(row)) && (!search || this.label(row).toLowerCase().includes(search)))
      .slice().sort((a,b) => {
        const left = this.sortValue(a,key);
        const right = this.sortValue(b,key);
        if (left == null) return right == null ? 0 : 1;
        if (right == null) return -1;
        const result = typeof left==='number' && typeof right==='number' ? left-right : String(left).localeCompare(String(right));
        return asc ? result : -result;
      });
  });
  readonly pages = computed(()=>Math.max(1,Math.ceil(this.filtered().length / this.pageSize)));
  readonly visible = computed(()=>this.filtered().slice(this.page()*this.pageSize,(this.page()+1)*this.pageSize));

  constructor() {
    effect(()=>{
      this.chartSelection.set(this.dateRange());
      this.page.set(0);
    });
    effect(()=>{
      const selected=this.selectedSheet();
      if(selected&&!this.sheet())this.selectedSheet.set('');
      if(this.operationProduct()&&!this.products().some(row=>row.id===this.operationProduct()))this.operationProduct.set('');
      if(this.market()&&!this.productMarkets().includes(this.market()))this.market.set('');
      if(this.sheet()&&this.operationMarket()&&!this.productMarkets().includes(this.operationMarket()))this.operationMarket.set('');
      if(this.status()&&!this.products().some(row=>this.statusFor(row)===this.status()))this.status.set('');
      if(this.page()>=this.pages())this.page.set(this.pages()-1);
    });
  }
  selectSheet(id:string) {this.selectedSheet.set(id);this.page.set(0);this.operationProduct.set('');this.menu.set('');}
  statusFor(row:Entry) {return row.values['status']==='Approved'&&!this.decisions().get(row.id)?.canApprove?'On hold':enumValue(row.values['status'],'Draft');}
  private inPeriod(row:Entry,previous=false) {
    const days = periods[this.dateRange()];
    if (!days) return !previous;
    const age = (Date.now() - Date.parse(row.created)) / 86_400_000;
    return age >= (previous?days:0) && age < (previous?days*2:days);
  }
  private marketOrder(market:string) {const configured=['UK','USA','AUS','Spain',...markets];return configured.indexOf(market);}
  exitDemo() {void this.store.setDemo(false).catch(error=>this.store.notify(error,true));}
  label(row:Entry) {return enumValue(row.values['name'],'Untitled product');}
  net(row:Entry) {return profit(row.values);}
  points(row:Entry) {const quality=this.decisions().get(row.id)?.quality;return quality?.coverage===100?quality.value:null;}
  step(direction:number) {this.page.update(previous => previous + direction);}
  private sortValue(row:Entry,key:string) {
    if (key==='created') return row.created;
    if (key==='unit' || key==='margin') return this.net(row)?.[key];
    if (key==='score') return this.points(row);
    if(key==='status')return this.statusFor(row);
    if(key==='sales')return monthlySales(row.values);
    return row.values[key];
  }
  setSort(key:string) {this.sort.update(sort => ({key,asc:sort.key===key?!sort.asc:true}));this.page.set(0);}
  async action(row:Entry,action:string) {
    this.menu.set('');
    try {
      if (action === 'duplicate') await this.store.save('products',{...row.values,name:this.label(row)+' (copy)',status:'Draft'});
      else await this.store.save('products',{...row.values,status:action},row);
      this.store.notify(action === 'duplicate'?'Product duplicated.':'Research status updated.');
    } catch(error) {this.store.notify(error,true);}
  }
  demo() {void this.store.setDemo(true).catch(error=>this.store.notify(error,true));}
}
