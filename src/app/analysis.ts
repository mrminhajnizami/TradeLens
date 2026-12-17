import { Component, HostListener, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Decimal } from 'decimal.js';
import { Workspace } from './workspace';
import { Plot, type Series } from './chart';
import { amount, currencies, dateOnly, enumValue, markets, number, type Entry, type Values } from './model';
import { financialFields, schemas } from './schema';
import { profit, score } from './finance';
import { presetValues } from './fee-presets';
import { salesByCurrency } from './sales';
import { download, excel, pdf, recordsTable, toCsv } from './files';

const titles:Record<string,string> = {calculator:'Profit Calculator','product-comparison':'Product Comparison','supplier-comparison':'Supplier Comparison','market-comparison':'Market Comparison','business-model-comparison':'Business Model Comparison',sales:'Sales Analytics',reports:'Reports'};
const compare:Record<string,string[][]> = {
  'product-comparison':[['market','Target market'],['currency','Currency'],['price','Selling price'],['cost','Supplier cost'],['sales','Monthly sales'],
    ['unit','Profit per unit'],['margin','Margin (%)'],['roi','ROI (%)'],['activeListings','Active listings'],['supplierRating','Supplier reliability'],['delivery','Delivery days'],
    ['trend','Demand trend'],['priceStability','Price stability'],['risk','Risk'],['score','Product score'],['compliance','Compliance']],
  'market-comparison':[['platform','Marketplace'],['market','Target market'],['currency','Original currency'],['price','Selling price'],['converted','Converted selling price'],
    ['sales','Recent sales'],['activeListings','Active listings'],['cost','Supplier cost'],['shipping','Shipping'],['delivery','Delivery days'],['unit','Estimated profit per unit'],
    ['margin','Margin (%)'],['tax','Taxes and duties'],['regulation','Regulatory risk'],['confidence','Research confidence']],
  'business-model-comparison':[['model','Business model'],['investment','Initial investment'],['currency','Currency'],
    ['inventory','Inventory ownership'],['fulfillment','Fulfillment responsibility'],['agreement','Supplier agreement'],['moq','Minimum order quantity'],
    ['storage','Storage cost'],['shipping','Shipping cost'],['expectedMargin','Expected margin (%)'],['complexity','Operational complexity'],
    ['risk','Risk'],['compliance','Compliance'],['requirements','Compliance requirements']],
  'supplier-comparison':[['currency','Currency'],['cost','Supplier cost'],['shipping','Shipping'],['landed','Landed cost'],['moq','Minimum order quantity'],['discounts','Bulk pricing'],
    ['rating','Rating'],['feedback','Positive feedback (%)'],['delivery','Delivery days'],['handling','Handling days'],['stability','Price stability'],
    ['quality','Product quality'],['sample','Sample verification'],['agreement','Agreement status'],['returnPolicy','Return policy'],['verification','Supplier verification'],['unit','Estimated quote profit / unit']],
};
const reports = Object.entries(schemas).map(([key,schema])=>[key,schema.title]);
const scenarios = [
  ['cost','Supplier cost change (%)',10],['price','Selling price change (%)',-10],['shipping','Shipping change (%)',8],
  ['adCost','Advertising cost change (%)',10],['marketRate','Marketplace fee change (percentage points)',2],
  ['conversion','Conversion cost change (%)',8],['discount','Bulk discount (%)',5],['returns','Return allowance change (%)',5],
] as const;
@Component({selector:'tl-analysis',imports:[FormsModule,RouterLink,LucideAngularModule,Plot],templateUrl:'./analysis.html'})
export class Analysis {
  readonly store = inject(Workspace);
  private readonly route = inject(ActivatedRoute);
  readonly view = input.required<string>();
  readonly title = computed(()=>titles[this.view()]);
  readonly fields = financialFields;
  readonly currencies = currencies;
  readonly markets = markets;
  readonly amount = amount;
  private loaded='';
  readonly analysisSave=signal('');
  private saveVersion=0;
  readonly form = signal<Values>({currency:'USD',quantity:1,targetMargin:20,feeBase:'Total revenue'});
  readonly result = computed(()=>profit(this.form()));
  readonly scenarioFields = scenarios;
  readonly scenarioInputs = signal<Record<string,number>>(Object.fromEntries(scenarios.map(([key,,value])=>[key,value])));
  readonly scenario = computed(()=>{
    const base=this.form(),inputs=this.scenarioInputs();
    if(!this.result())return [];
    return [['Best case',-1],['Expected',0],['Worst case',1]].map(([name,direction])=>{
      const values={...base};
      for(const [key] of scenarios) {
        if(key==='discount') continue;
        const start=number(values[key])??0;
        values[key]=key==='marketRate'?Math.max(0,start+Number(direction)*Math.abs(inputs[key]??0)):
          Math.max(0,start*(1+Number(direction)*(key==='price'?-1:1)*Math.abs(inputs[key]??0)/100));
      }
      if(direction===-1)values['cost']=Number(values['cost'])*(1-Math.min(100,Math.abs(inputs['discount']??0))/100);
      return {name:String(name),result:profit(values)};
    });
  });
  readonly volumes = computed(()=>[10,50,100,300].map(quantity=>({quantity,net:profit({...this.form(),quantity})?.net??null})));
  readonly comparisonCollection = computed(()=>({
    'supplier-comparison':'suppliers','market-comparison':'research','business-model-comparison':'business-models',
  } as Record<string,string>)[this.view()]??'products');
  readonly selected = signal<string[]>([]);
  readonly compareProduct = signal('');
  readonly differences = signal(false);
  readonly targetCurrency = signal('USD');
  readonly search = signal('');
  readonly reportCollection = signal('products');
  readonly from = signal('');
  readonly until = signal('');
  readonly market = signal('');
  readonly client = signal('');
  readonly reportOptions = reports;
  readonly comparisonRecords = computed(()=>this.store.entries(this.comparisonCollection()).filter(row=>row.values['status']!=='Archived' &&
    (!['market-comparison','business-model-comparison'].includes(this.view())||!this.compareProduct()||row.values['product']===this.compareProduct())));
  readonly available = computed(()=>this.comparisonRecords().filter(row=>!this.search()||enumValue(row.values['name']).toLowerCase().includes(this.search().toLowerCase())));
  readonly selectedRows = computed(()=>{
    const rows=this.comparisonRecords();
    return this.view()==='market-comparison' && this.compareProduct() && !this.selected().length?rows.slice(0,5):rows.filter(row=>this.selected().includes(row.id));
  });
  readonly comparisons = computed(()=>(compare[this.view()]??[]).map(([key,label])=> {
    const values=this.selectedRows().map(row=>this.compareValue(row,key));
    return {key,label,values};
  }).filter(row=>!this.differences()||new Set(row.values).size>1));
  readonly reportRows = computed(()=>this.store.entries(this.reportCollection()).filter(row=>this.within(row)));
  readonly reportColumns = computed(()=>schemas[this.reportCollection()].columns);
  readonly salesOrders = computed(()=>this.store.entries('orders').filter(row=>this.within(row)));
  readonly salesExpenses = computed(()=>{
    const orderIndex = new Map(this.store.entries('orders').map(order=>[order.id,order.values]));
    return this.store.entries('expenses').filter(row=>this.within(row,orderIndex.get(String(row.values['order']??''))));
  });
  readonly sales = computed(()=>salesByCurrency(this.salesOrders().map(row=>row.values),this.salesExpenses().map(row=>row.values)));
  readonly salesChart = computed(()=>{
    const currency=this.sales()[0]?.currency;
    if(this.sales().length!==1 || !currency) return null;
    const orders=this.salesOrders(), expenses=this.salesExpenses();
    const month=(row:Entry)=>enumValue(row.values['date'],row.created).slice(0,7);
    const labels=[...new Set([...orders,...expenses].map(month))].sort();
    const totals=labels.map(label=>salesByCurrency(
      orders.filter(row=>month(row)===label).map(row=>row.values),
      expenses.filter(row=>month(row)===label).map(row=>row.values),
    )[0]);
    if(!labels.length || totals.some(item=>!item || item.revenue===null || item.expenses===null)) return null;
    return {labels,series:[
      {label:'Delivered revenue',data:totals.map(row=>row.revenue!),color:'#0d9488'},
      {label:'Operating expenses',data:totals.map(row=>row.expenses!),color:'#8097c0'},
    ] satisfies Series[], summary:totals.map((row,index)=>labels[index]+': '+amount(row.revenue,currency)+' revenue, '+amount(row.expenses,currency)+' expenses').join('; ')};
  });
  setRange(preset:string) {
    if (preset==='all') {
      this.from.set('');this.until.set('');
    } else {
      const start=new Date();
      start.setDate(start.getDate()-(Number(preset)-1));
      this.from.set(dateOnly(start));this.until.set(dateOnly());
    }
  }

  constructor() {
    effect(()=>{
      if(!this.store.ready())return;
      const view=this.view(), local=this.store.mode()==='local'&&!this.store.demo();
      const key=this.store.mode()+':'+this.store.demo()+':'+view;
      const preferences=this.store.prefs();
      if(this.loaded===key)return;
      this.loaded=key;
      this.analysisSave.set('');
      this.saveVersion++;
      const saved=local?preferences.analysis[view]:undefined;
      if(view==='calculator'){
        const values:Values={currency:preferences.currency,quantity:1,targetMargin:preferences.targetMargin,feeBase:'Total revenue'};
        for(const field of [...this.fields.map(field=>field.key),'currency']) {
          if(saved && Object.hasOwn(saved,field)) values[field]=saved[field];
        }
        this.form.set(values);
        this.scenarioInputs.set(Object.fromEntries(scenarios.map(([field,,value])=>[field,Number(saved?.['scenario.'+field]??value)])));
      }
      if(view.endsWith('-comparison')){
        const ids=this.route.snapshot.queryParamMap.get('ids')??String(saved?.['selected']??'');
        this.selected.set(ids?ids.split(',').slice(0,5):[]);
        this.compareProduct.set(String(saved?.['product']??''));
        this.targetCurrency.set(String(saved?.['currency']??'USD'));
        this.differences.set(saved?.['differences']===true);
      }
    });
  }
  private saveAnalysis() {
    if(this.store.mode()!=='local'||this.store.demo())return;
    const view=this.view();
    const values:Values=view==='calculator'?
      {...this.form(),...Object.fromEntries(Object.entries(this.scenarioInputs()).map(([key,value])=>['scenario.'+key,value]))}:
      {selected:this.selected().join(','),product:this.compareProduct(),currency:this.targetCurrency(),differences:this.differences()};
    const version=++this.saveVersion;
    this.analysisSave.set('Saving analysis…');
    void this.store.settings(current=>({analysis:{...current.analysis,[view]:values}})).then(()=>{
      if(version===this.saveVersion) this.analysisSave.set('Analysis saved on this browser.');
    }).catch(error=>{
      if(version===this.saveVersion) this.analysisSave.set('Analysis save failed. Change a field to retry.');
      this.store.notify(error,true);
    });
  }
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(event:BeforeUnloadEvent) {
    if(this.analysisSave()==='Saving analysis…' || this.analysisSave().startsWith('Analysis save failed'))event.preventDefault();
  }
  name(row:Entry){return enumValue(row.values['name'],'Untitled');}
  applyFee(id:string) {
    const preset=this.store.prefs().feePresets.find(item=>item.id===id);
    if(!preset)return;
    this.form.update(values=>({...values,...presetValues(preset)}));
    this.saveAnalysis();
  }
  change(key:string,value:string|number|null){
    this.form.update(values=>({...values,[key]:value}));
    this.saveAnalysis();
  }
  setScenario(key:string,value:number){
    if(!Number.isFinite(value))return;
    this.scenarioInputs.update(current=>({...current,[key]:value}));
    this.saveAnalysis();
  }
  selectProduct(id:string){
    this.compareProduct.set(id);
    this.selected.set([]);
    this.saveAnalysis();
  }
  selectCurrency(currency:string){
    this.targetCurrency.set(currency);
    this.saveAnalysis();
  }
  showDifferences(value:boolean){
    this.differences.set(value);
    this.saveAnalysis();
  }
  choose(id:string){
    const selected=this.selectedRows().map(row=>row.id);
    if(!selected.includes(id)&&selected.length>=5){this.store.notify('Compare up to five records at a time.',true);return;}
    this.selected.set(selected.includes(id)?selected.filter(item=>item!==id):[...selected,id]);
    this.saveAnalysis();
  }
  outcomes(result:NonNullable<ReturnType<typeof profit>>) {
    const currency=this.form()['currency'];
    const percent=(number:number|null)=>number==null?'Not evaluated':number.toFixed(2)+'%';
    return [['Revenue',amount(result.revenue,currency)],['Total cost',amount(result.totalCost,currency)],['Invested cost',amount(result.invested,currency)],
      ['Net profit',amount(result.net,currency)],['Profit per unit',amount(result.unit,currency)],['Profit margin',percent(result.margin)],['ROI',percent(result.roi)],
      ['Break-even price',amount(result.breakEven,currency)],['Target-margin price',amount(result.targetPrice,currency)],['Maximum sourcing cost',amount(result.maxCost,currency)]];
  }
  compareValue(row:Entry,key:string):string {
    const values=row.values;
    if(key==='converted'){
      const price=number(values['price']);
      const currency=values['currency'];
      if(price==null||!currency)return 'Not provided';
      if(currency===this.targetCurrency())return amount(price,currency)+' (original)';
      const asOf=enumValue(values['date'],row.created.slice(0,10));
      const rate=this.store.entries('exchange-rates').filter(rate=>rate.values['currency']===currency&&rate.values['target']===this.targetCurrency()&&enumValue(rate.values['date'])<=asOf)
        .sort((a,b)=>enumValue(b.values['date']).localeCompare(enumValue(a.values['date'])))[0];
      return rate?amount(new Decimal(price).times(Number(rate.values['rate'])).toNumber(),this.targetCurrency())+' · '+rate.values['rate']+' on '+rate.values['date']:'No applicable manual exchange rate';
    }
    if(key==='landed'){
      const cost=number(values['cost']),shipping=number(values['shipping']);
      return cost!=null&&shipping!=null?amount(new Decimal(cost).plus(shipping).toNumber(),values['currency']):'Not evaluated';
    }
    if(key==='score'){const result=score(values,this.store.prefs().score);return result.value===null?'Not evaluated':result.value+(result.coverage<100?' (provisional)':'');}
    if(key==='unit' && this.view()==='supplier-comparison'){
      const product=this.store.entries('products').find(item=>item.id===this.compareProduct());
      if(!product||product.values['currency']!==values['currency'])return 'Select a product with the same currency';
      return amount(profit({...product.values,cost:values['cost'],shipping:values['shipping']})?.unit??null,values['currency']);
    }
    if(key==='unit')return amount(profit(values)?.unit??null,values['currency']);
    if(key==='margin'||key==='roi'){const calculated=profit(values)?.[key];return calculated==null?'Not evaluated':calculated.toFixed(1)+'%';}
    if(key==='expectedMargin') return number(values['margin'])===null?'Not evaluated':Number(values['margin']).toFixed(1)+'%';
    if(['cost','price','shipping','tax','investment','storage'].includes(key))return amount(number(values[key]),values['currency']);
    return enumValue(values[key],'Not provided');
  }
  comparisonText(row:Entry) {
    const values=row.values;
    if(this.view()==='business-model-comparison') return 'Inventory: '+enumValue(values['inventory'],'unknown')+'. Fulfillment: '+enumValue(values['fulfillment'],'unknown')+'. Compliance: '+enumValue(values['compliance'],'unknown')+'.';
    if(this.view()==='supplier-comparison')return 'Delivery: '+enumValue(values['delivery'],'unknown')+' days. Verification: '+enumValue(values['verification'],'unknown')+'. Review price, reliability, and terms together.';
    return 'Demand: '+enumValue(values['sales'],'unknown')+' monthly sales. Compliance: '+enumValue(values['compliance'],'unknown')+'. Risk: '+enumValue(values['risk'],'unknown')+'.';
  }
  private within(row:Entry, linkedOrder?:Values){
    const date=enumValue(row.values['date'],row.created.slice(0,10));
    return (!this.from()||date>=this.from())&&(!this.until()||date<=this.until())&&(!this.market()||(row.values['market']||linkedOrder?.['market'])===this.market())&&(!this.client()||(row.values['client']||linkedOrder?.['client'])===this.client());
  }
  async export(format:'csv'|'excel'|'pdf'){
    const comparison=this.view().endsWith('-comparison');
    const columns=comparison?['Metric',...this.selectedRows().map(row=>this.name(row))]:this.reportColumns();
    const rows=comparison?this.comparisons().map(item=>[item.label,...item.values]):recordsTable(this.reportRows(),columns);
    const metadata=[new Date().toISOString(),this.store.demo()?'Demo data':'Workspace records','Original currencies unless noted',
      'Range '+(this.from()||'any')+' to '+(this.until()||'any'),'Market '+(this.market()||'any'),'Client '+(this.client()||'any')];
    try {
      const name=comparison?this.title():schemas[this.reportCollection()].title+' report';
      if(format==='csv') download(name+'.csv',toCsv(columns,rows),'text/csv;charset=utf-8');
      if(format==='excel') await excel(name,columns,rows,metadata);
      if(format==='pdf') await pdf(name,columns,rows,metadata);
    } catch(error){this.store.notify(error,true);}
  }
  print(){window.print();}
  text=enumValue;
}
