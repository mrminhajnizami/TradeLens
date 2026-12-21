import { Component, HostListener, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Decimal } from 'decimal.js';
import { Workspace } from './workspace';
import { Plot, type Series } from './chart';
import { amount, currencies, dateOnly, enumValue, markets, number, type Entry, type Values } from './model';
import { financialFields, schemas } from './schema';
import { profit } from './finance';
import { competitorAssessment, monthlySales, qualityLabel, supplierAssessment } from './decision';
import { presetValues } from './fee-presets';
import { salesByCurrency } from './sales';
import { download, excel, pdf, recordsTable, toCsv } from './files';

const titles:Record<string,string> = {calculator:'Profit Calculator','product-comparison':'Product Comparison','supplier-comparison':'Supplier Comparison','market-comparison':'Market Comparison','business-model-comparison':'Business Model Comparison','competitor-comparison':'Competitor Comparison',sales:'Sales Analytics',reports:'Reports'};
const compare:Record<string,string[][]> = {
  'product-comparison':[['market','Target market'],['currency','Currency'],['price','Selling price'],['cost','Supplier cost'],['sales','Monthly sales'],
    ['unit','Profit per unit'],['margin','Margin (%)'],['roi','ROI (%)'],['activeListings','Active listings'],['supplierRating','Supplier reliability'],['delivery','Delivery days'],
    ['trend','Demand trend'],['priceStability','Price stability'],['risk','Risk'],['score','Product score'],['compliance','Compliance'],['completeness','Research completeness'],['costing','Costing'],['verdict','Assessment']],
  'market-comparison':[['platform','Marketplace'],['market','Target market'],['currency','Original currency'],['price','Selling price'],['converted','Converted selling price'],
    ['sales','Recent sales'],['activeListings','Active listings'],['cost','Supplier cost'],['shipping','Shipping'],['delivery','Delivery days'],['unit','Estimated profit per unit'],
    ['margin','Margin (%)'],['roi','ROI (%)'],['tax','Taxes and duties'],['regulation','Regulatory risk'],['confidence','Research confidence'],
    ['supplierRating','Supplier reliability'],['trend','Demand trend'],['priceStability','Price stability'],['risk','Risk'],['compliance','Compliance'],
    ['completeness','Research completeness'],['costing','Costing'],['verdict','Assessment']],
  'business-model-comparison':[['model','Business model'],['investment','Initial investment'],['currency','Currency'],
    ['inventory','Inventory ownership'],['fulfillment','Fulfillment responsibility'],['agreement','Supplier agreement'],['moq','Minimum order quantity'],
    ['storage','Storage cost'],['shipping','Shipping cost'],['expectedMargin','Expected margin (%)'],['complexity','Operational complexity'],
    ['risk','Risk'],['compliance','Compliance'],['requirements','Compliance requirements']],
  'supplier-comparison':[['currency','Currency'],['cost','Supplier cost'],['shipping','Shipping'],['landed','Landed cost'],['moq','Minimum order quantity'],['discounts','Bulk pricing'],
    ['rating','Rating'],['feedback','Positive feedback (%)'],['delivery','Delivery days'],['handling','Handling days'],['stability','Price stability'],
    ['quality','Product quality'],['sample','Sample verification'],['agreement','Agreement status'],['returnPolicy','Return policy'],['verification','Supplier verification'],['age','Store age'],['unit','Estimated quote profit / unit']],
  'competitor-comparison':[['market','Target market'],['platform','Marketplace'],['currency','Currency'],['price','Selling price'],['shipping','Customer shipping'],
    ['delivered','Price with shipping'],['sales','Recent sales'],['lifetime','Lifetime sales'],['feedback','Positive feedback (%)'],['age','Seller account age'],
    ['delivery','Delivery days'],['returnPolicy','Return policy'],['activeListings','Active listings'],['specifications','Product specifications'],['date','Observation date']],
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
    'supplier-comparison':'suppliers','market-comparison':'research','business-model-comparison':'business-models','competitor-comparison':'competitors',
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
  readonly comparisonRecords = computed(()=>{
    const product=this.compareProduct();
    const collection=this.view()==='supplier-comparison'&&product?'quotes':this.comparisonCollection();
    return this.store.entries(collection).filter(row=>row.values['status']!=='Archived'&&(!product||row.values['product']===product));
  });
  readonly available = computed(()=>this.comparisonRecords().filter(row=>!this.search()||enumValue(row.values['name']).toLowerCase().includes(this.search().toLowerCase())));
  readonly selectedRows = computed(()=>{
    const rows=this.comparisonRecords();
    return rows.filter(row=>this.selected().includes(row.id));
  });
  readonly comparisons = computed(()=>(compare[this.view()]??[]).map(([key,label])=> {
    const values=this.selectedRows().map(row=>this.compareValue(row,key));
    return {key,label,values,best:this.bestValues(key)};
  }).filter(row=>!this.differences()||new Set(row.values).size>1));
  readonly reportRows = computed(()=>this.store.entries(this.reportCollection()).filter(row=>this.within(row)));
  readonly reportColumns = computed(()=>[...schemas[this.reportCollection()].columns,
    ...(['products','research'].includes(this.reportCollection())?['Estimated profit / unit','Costing','Research completeness','Assessment']:[])]);
  readonly reportData = computed(()=>{
    const rows=this.reportRows();
    const fields=schemas[this.reportCollection()].columns;
    const table=recordsTable(rows,fields);
    if(fields.length===this.reportColumns().length)return table;
    return table.map((cells,index)=>{
      const row=rows[index], assessment=this.assess(row);
      return [...cells,amount(assessment.estimate?.unit??null,row.values['currency']),this.costingText(assessment),assessment.completeness+'%',assessment.verdict];
    });
  });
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
        const source=this.route.snapshot.queryParamMap.get('fromRecord');
        const record=['products','research'].flatMap(key=>this.store.entries(key)).find(row=>row.id===source);
        if(record){
          for(const field of [...this.fields.map(field=>field.key),'currency']){
            if(record.values[field]!==undefined)values[field]=record.values[field];
            else if(!['currency','quantity','targetMargin','feeBase'].includes(field))delete values[field];
          }
        }
        this.form.set(values);
        this.scenarioInputs.set(Object.fromEntries(scenarios.map(([field,,value])=>[field,Number(saved?.['scenario.'+field]??value)])));
      }
      if(view.endsWith('-comparison')){
        const ids=this.route.snapshot.queryParamMap.get('ids')??String(saved?.['selected']??'');
        this.selected.set(ids?ids.split(',').slice(0,5):[]);
        const product=this.route.snapshot.queryParamMap.get('product')??String(saved?.['product']??'');
        this.compareProduct.set(product);
        if(product&&!ids)this.selectRelated();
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
    this.selectRelated();
    this.saveAnalysis();
  }
  private selectRelated(){
    this.selected.set(this.compareProduct()?this.comparisonRecords().slice(0,5).map(row=>row.id):[]);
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
      ['Damage allowance per sale',amount(result.damageAllowance,currency)],['Return allowance per sale',amount(result.returnAllowance,currency)],
      ['Net profit',amount(result.net,currency)],['Profit per unit',amount(result.unit,currency)],['Profit margin',percent(result.margin)],['ROI',percent(result.roi)],
      ['Break-even price',amount(result.breakEven,currency)],['Minimum profitable price',amount(result.minimumProfitPrice,currency)],['Target-margin price',amount(result.targetPrice,currency)],['Maximum sourcing cost',amount(result.maxCost,currency)]];
  }
  private assess(row:Entry){
    return this.store.assessResearch(row.values,row.collection==='products'?row.id:undefined);
  }
  private costingText(assessment:ReturnType<Workspace['assessResearch']>){
    return assessment.estimate?(assessment.costingComplete?'Costs reviewed':'Preliminary estimate'):'Not evaluated';
  }
  private supplierValues(row:Entry):Values{
    if(row.collection!=='quotes')return row.values;
    const supplier=this.store.entries('suppliers').find(item=>item.id===row.values['supplier']);
    return {...supplier?.values,...row.values,currency:row.values['currency']??null,cost:row.values['cost']??null,shipping:row.values['shipping']??null};
  }
  private rate(row:Entry){
    const currency=row.values['currency'];
    if(!currency)return null;
    if(currency===this.targetCurrency())return {multiplier:1,date:''};
    const asOf=enumValue(row.values['date'],row.created.slice(0,10));
    const rate=this.store.entries('exchange-rates').filter(item=>item.values['currency']===currency&&item.values['target']===this.targetCurrency()&&
      !!item.values['date']&&enumValue(item.values['date'])<=asOf&&(number(item.values['rate'])??0)>0)
      .sort((a,b)=>enumValue(b.values['date']).localeCompare(enumValue(a.values['date'])))[0];
    return rate?{multiplier:Number(rate.values['rate']),date:enumValue(rate.values['date'])}:null;
  }
  private bestValues(key:string){
    const rows=this.selectedRows();
    if(rows.length<2)return [];
    const research=['product-comparison','market-comparison'].includes(this.view());
    const monetary=['unit','delivered','landed','converted'].includes(key);
    if(monetary&&key!=='converted'&&(!rows[0].values['currency']||rows.some(row=>row.values['currency']!==rows[0].values['currency'])))return [];
    const values=rows.map(row=>{
      const data=this.supplierValues(row);
      if(key==='converted'){
        const rate=this.rate(row), price=number(data['price']);
        return rate&&price!==null?new Decimal(price).times(rate.multiplier).toNumber():null;
      }
      if(key==='delivered')return competitorAssessment(data).delivered;
      if(key==='landed'){
        const cost=number(data['cost']), shipping=number(data['shipping']);
        return cost!==null&&shipping!==null?new Decimal(cost).plus(shipping).toNumber():null;
      }
      if(research&&(key==='unit'||key==='margin'||key==='roi')){
        const assessment=this.assess(row);
        return assessment.costingComplete?assessment.estimate?.[key]??null:null;
      }
      if(research&&key==='completeness')return this.assess(row).completeness;
      if(research&&key==='priceStability')return number(data[key]);
      if(this.view()!=='competitor-comparison'&&['delivery','supplierRating','feedback'].includes(key))return number(data[key]);
      return null;
    });
    const comparable=values.filter((value):value is number=>value!==null);
    if(comparable.length<2||new Set(comparable).size<2||monetary&&comparable.length!==rows.length)return [];
    const best=['delivery','landed','delivered'].includes(key)?Math.min(...comparable):Math.max(...comparable);
    return values.flatMap((value,index)=>value===best?[index]:[]);
  }
  compareValue(row:Entry,key:string):string {
    const values=this.supplierValues(row);
    if(key==='converted'){
      const price=number(values['price']);
      const currency=values['currency'];
      if(price==null||!currency)return 'Not provided';
      const rate=this.rate(row);
      if(!rate)return 'No applicable manual exchange rate';
      const converted=amount(new Decimal(price).times(rate.multiplier).toNumber(),this.targetCurrency());
      return rate.date?converted+' · '+rate.multiplier+' on '+rate.date:converted+' (original)';
    }
    if(key==='landed'){
      const cost=number(values['cost']),shipping=number(values['shipping']);
      return cost!=null&&shipping!=null?amount(new Decimal(cost).plus(shipping).toNumber(),values['currency']):'Not evaluated';
    }
    if(key==='score'){const assessment=this.assess(row);return qualityLabel(assessment.quality,assessment.complete);}
    if(key==='completeness')return this.assess(row).completeness+'%';
    if(key==='costing')return this.costingText(this.assess(row));
    if(key==='verdict')return this.assess(row).verdict;
    if(key==='sales'&&['products','research'].includes(row.collection))return enumValue(monthlySales(values),'Not provided');
    if(key==='delivered')return amount(competitorAssessment(values).delivered,values['currency']);
    if(key==='age'){
      const age=row.collection==='competitors'?competitorAssessment(values).age:supplierAssessment(values).age;
      return age===null?'Not provided':age+' months';
    }
    if(key==='unit' && this.view()==='supplier-comparison'){
      const product=this.store.entries('products').find(item=>item.id===this.compareProduct());
      if(!product||!values['currency']||product.values['currency']!==values['currency'])return 'Select a product with the same currency';
      if(number(values['cost'])===null||number(values['shipping'])===null)return 'Enter quote cost and shipping';
      return amount(profit({...product.values,cost:values['cost'],shipping:values['shipping']})?.unit??null,values['currency']);
    }
    if(key==='unit')return amount(profit(values)?.unit??null,values['currency']);
    if(key==='margin'||key==='roi'){const calculated=profit(values)?.[key];return calculated==null?'Not evaluated':calculated.toFixed(1)+'%';}
    if(key==='expectedMargin') return number(values['margin'])===null?'Not evaluated':Number(values['margin']).toFixed(1)+'%';
    if(['cost','price','shipping','tax','investment','storage'].includes(key))return amount(number(values[key]),values['currency']);
    return enumValue(values[key],'Not provided');
  }
  comparisonText(row:Entry) {
    const values=this.supplierValues(row);
    if(this.view()==='competitor-comparison')return 'Compare recorded sales over matching periods. Check delivered price, delivery days and return terms together.';
    if(this.view()==='business-model-comparison') return 'Inventory: '+enumValue(values['inventory'],'unknown')+'. Fulfillment: '+enumValue(values['fulfillment'],'unknown')+'. Compliance: '+enumValue(values['compliance'],'unknown')+'.';
    if(this.view()==='supplier-comparison')return 'Delivery: '+enumValue(values['delivery'],'unknown')+' days. Verification: '+enumValue(values['verification'],'unknown')+'. Review price, reliability, and terms together.';
    const assessment=this.assess(row);
    return 'Demand: '+enumValue(assessment.sales,'unknown')+' monthly sales. Compliance: '+enumValue(values['compliance'],'unknown')+
      '. Risk: '+enumValue(values['risk'],'unknown')+'. '+assessment.action;
  }
  private within(row:Entry, linkedOrder?:Values){
    const date=enumValue(row.values['date'],row.created.slice(0,10));
    return (!this.from()||date>=this.from())&&(!this.until()||date<=this.until())&&(!this.market()||(row.values['market']||linkedOrder?.['market'])===this.market())&&(!this.client()||(row.values['client']||linkedOrder?.['client'])===this.client());
  }
  async export(format:'csv'|'excel'|'pdf'){
    const comparison=this.view().endsWith('-comparison');
    const columns=comparison?['Metric',...this.selectedRows().map(row=>this.name(row))]:this.reportColumns();
    const rows=comparison?this.comparisons().map(item=>[item.label,...item.values]):this.reportData();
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
