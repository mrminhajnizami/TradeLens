import type { Entry, Values } from './model';
import { Decimal } from 'decimal.js';

type MovementKey = 'price'|'cost';
interface PriceChange {row:Entry; previous:number; current:number; change:number|null;}

function positivePrice(value:Values[string]|undefined) {
  if (value===null || value===undefined || value==='' || typeof value==='boolean') return null;
  const parsed=Number(value);
  return Number.isFinite(parsed)&&parsed>=0 ? parsed : null;
}

export function priceSeries(rows:Entry[],key:MovementKey) {
  const groups=new Map<string,PriceChange[]>();
  for (const row of rows.slice().sort((left,right)=>String(left.values['date']??left.created).localeCompare(String(right.values['date']??right.created))||left.created.localeCompare(right.created))) {
    const product=row.values['product'];
    const currency=row.values['currency'];
    const supplier=row.values['supplier'];
    const market=row.values['market'];
    const current=positivePrice(row.values[key]);
    if (!product || !currency || current===null || (key==='cost'&&!supplier)) continue;
    const group=JSON.stringify([product,currency,market,key==='cost'?supplier:null]);
    const items=groups.get(group)??[];
    const previous=items.at(-1)?.current??current;
    items.push({row,current,previous,change:items.length&&previous>0?new Decimal(current).minus(previous).div(previous).times(100).toNumber():null});
    groups.set(group,items);
  }
  return groups;
}

export function priceMovements(rows:Entry[],minimumPercent:number,target:'up'|'all'='all') {
  return [...priceSeries(rows,'cost').values()].flatMap(items=>items.flatMap(item=>
    item.change!==null && (target==='all' || item.change>0) && Math.abs(item.change)>=minimumPercent?[item]:[],
  ));
}
