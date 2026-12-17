import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceMovements } from '../src/app/price-history.ts';
import type { Entry } from '../src/app/model.ts';

const rows=(prices:[string,string,string,number][]):Entry[]=>prices.map(([date,supplier,currency,cost],index)=>({
  id:String(index),collection:'price-history',created:date,updated:date,values:{name:String(index),date,supplier,currency,cost,product:'p',market:'USA'},
}));

test('price alerts use chronological observations with equal currency and supplier',()=>{
  const changes=priceMovements(rows([
    ['2026-12-10','a','USD',13],['2026-12-01','a','USD',10],['2026-12-02','b','USD',4],['2026-12-04','a','EUR',30],
    ['2026-12-11','a','USD',12],
  ]),10,'up');
  assert.equal(changes.length,1);
  assert.equal(changes[0].change,30);
  assert.equal(changes[0].previous,10);
});
test('a zero prior cost yields no percent change',()=>{
  const changes=priceMovements(rows([['2026-12-01','a','USD',0],['2026-12-02','a','USD',14]]),0);
  assert.deepEqual(changes,[]);
});
