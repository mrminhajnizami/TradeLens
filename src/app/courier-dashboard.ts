import { Decimal } from 'decimal.js';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Workspace } from './workspace';
import { Plot } from './chart';
import { activeRemittances, courierPerformance, courierQuote, remittanceMetrics } from './courier';
import { amount, enumValue, number, type Entry } from './model';

@Component({selector:'tl-courier-dashboard',imports:[FormsModule,Plot],templateUrl:'./courier-dashboard.html'})
export class CourierDashboard {
  readonly store=inject(Workspace);
  readonly courier=signal('');
  readonly from=signal('');
  readonly to=signal('');
  readonly city=signal('');
  readonly product=signal('');
  readonly client=signal('');
  readonly account=signal('');
  readonly weight=signal<number|null>(null);
  readonly amount=amount;
  readonly name=(row:Entry)=>enumValue(row.values['courierName']||row.values['courierCode']||row.values['name']);
  private readonly source=computed(()=>this.store.entries('courier-records'));
  private readonly orders=computed(()=>new Map(this.store.entries('orders').map(row=>[row.id,row.values])));
  readonly couriers=computed(()=>[...new Set(this.source().map(this.name))].sort());
  readonly cities=computed(()=>[...new Set(this.source().map(row=>enumValue(row.values['destinationCity'])).filter(Boolean))].sort());
  readonly filtered=computed(()=>this.source().filter(row=>{
    const v=row.values,order=this.orders().get(String(v['order']));
    const date=enumValue(v['date']??v['receivedOn']);
    return v['status']!=='Archived'&&(!this.courier()||this.name(row)===this.courier())&&
      (!this.city()||v['destinationCity']===this.city())&&(!this.account()||v['accountType']===this.account())&&
      (!this.product()||(v['product']??order?.['product'])===this.product())&&(!this.client()||(v['client']??order?.['client'])===this.client())&&
      (!this.from()||!!date&&date>=this.from())&&(!this.to()||!!date&&date<=this.to());
  }));
  readonly quotes=computed(()=>this.filtered().filter(row=>['quote','agreement'].includes(String(row.values['courierKind'])))
    .map(row=>({row,...courierQuote(row.values,this.weight()??undefined)})));
  readonly observations=computed(()=>this.filtered().filter(row=>row.values['courierKind']==='performance')
    .map(row=>({row,...courierPerformance(row.values)})).sort((a,b)=>enumValue(b.row.values['date']).localeCompare(enumValue(a.row.values['date']))));
  readonly outstanding=computed(()=>{
    const ledger=activeRemittances(this.source());
    const matching=new Map(activeRemittances(this.filtered()).map(row=>[row.values['order'],row]));
    const totals=new Map<string,{amount:number;unknown:number}>();
    for(const row of matching.values()){
      const currency=enumValue(row.values['currency']);
      const value=remittanceMetrics(row.values,ledger,row.id).remittanceOutstanding;
      const total=totals.get(currency)??{amount:0,unknown:0};
      if(value===null)total.unknown++;else total.amount+=value;
      totals.set(currency,total);
    }
    return [...totals].map(([currency,value])=>({currency,...value}));
  });
  readonly batches=computed(()=>{
    const matched=new Set(activeRemittances(this.filtered()).map(row=>this.transferKey(row)));
    const result=new Map<string,{batch:string;bank:string;currency:string;allocated:Decimal;bankTotals:Set<number>;orders:Set<string>}>();
    for(const row of activeRemittances(this.source())){
      const key=this.transferKey(row), v=row.values;
      if(!matched.has(key)||!v['batch']||!v['bankRef'])continue;
      const batch=result.get(key)??{batch:String(v['batch']),bank:String(v['bankRef']),currency:enumValue(v['currency']),
        allocated:new Decimal(0),bankTotals:new Set<number>(),orders:new Set<string>()};
      batch.allocated=batch.allocated.plus(number(v['receivedAmount'])??0);
      const amount=number(v['bankAmount']);
      if(amount!==null)batch.bankTotals.add(amount);
      batch.orders.add(String(v['order']));
      result.set(key,batch);
    }
    return [...result.values()].map(batch=>{
      const bankTotal=batch.bankTotals.size===1?[...batch.bankTotals][0]:null;
      const difference=bankTotal===null?null:new Decimal(bankTotal).minus(batch.allocated).toNumber();
      return {...batch,bankTotal,difference,allocated:batch.allocated.toNumber(),conflict:batch.bankTotals.size>1};
    });
  });
  private transferKey(row:Entry){
    return JSON.stringify(['currency','batch','bankRef'].map(key=>enumValue(row.values[key]).trim().toLowerCase()));
  }
  readonly highlights=computed(()=>{
    const comparable=this.observations().filter(obs=>obs.courierRecommendation!=='Insufficient comparable observations');
    const keys=new Set(comparable.map(({row})=>JSON.stringify(['start','date','currency','destinationCity','product','client','accountType']
      .map(key=>row.values[key]??null))));
    if(keys.size!==1||new Set(comparable.map(obs=>this.name(obs.row))).size!==comparable.length||comparable.length<2)return [];
    return [
      {label:'Lowest effective delivery cost',key:'perDelivery',minimum:true},
      {label:'Highest delivery success',key:'deliverySuccess',minimum:false},
      {label:'Lowest RTO rate',key:'rtoRate',minimum:true},
      {label:'Fastest delivery',key:'averageDelivery',minimum:true},
      {label:'Fastest settlement',key:'averageSettlement',minimum:true},
    ].flatMap(metric=>{
      const samples=comparable.map(obs=>({obs,value:metric.key==='averageDelivery'||metric.key==='averageSettlement'?
        number(obs.row.values[metric.key]):obs[metric.key as 'rtoRate'|'deliverySuccess'|'perDelivery']}));
      if(samples.some(sample=>sample.value===null))return [];
      const result=(metric.minimum?Math.min:Math.max)(...samples.map(sample=>sample.value!));
      return [{label:metric.label,couriers:samples.filter(sample=>sample.value===result).map(sample=>this.name(sample.obs.row)).join(', ')}];
    });
  });
  readonly chart=computed(()=>{
    const observations=this.observations().filter(row=>row.deliverySuccess!==null&&row.row.values['date']).slice(0,16).reverse();
    const labels=observations.map(({row})=>enumValue(row.values['date']).slice(0,7)+' · '+this.name(row)+
      (row.values['destinationCity']?' · '+row.values['destinationCity']:''));
    return {labels,series:[{label:'Recorded delivery success (%)',data:observations.map(row=>row.deliverySuccess!),color:'#009d8e'}],
      summary:observations.map((item,index)=>labels[index]+' '+item.deliverySuccess!.toFixed(1)+'%').join('; ')};
  });
  pct(value:number|null){return value===null?'N/A':value.toFixed(1)+'%';}
}
