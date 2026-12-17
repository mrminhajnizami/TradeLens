import { test } from 'node:test';
import assert from 'node:assert/strict';
import { salesByCurrency } from '../src/app/sales.ts';

test('sales totals separate currencies and superseded order statuses',()=>{
  const rows=salesByCurrency([
    {currency:'USD',status:'Delivered',price:35,quantity:2,cost:12,shipping:3,actual:35},
    {currency:'USD',status:'Refunded',price:25,quantity:1,cost:12},
    {currency:'USD',status:'Cancelled'},
    {currency:'EUR',status:'Delivered',price:40,quantity:1,cost:16},
  ],[{currency:'USD',amount:9},{currency:'USD',amount:4,included:true}]);
  assert.equal(rows[0].currency,'EUR');
  assert.equal(rows[0].revenue,40);
  assert.deepEqual(rows[1],{currency:'USD',orders:1,orderCount:3,priced:1,actualCount:1,cancelled:1,refunded:1,returned:0,
    revenue:70,gross:46,expenses:9,estimated:31,actual:35,average:70,margin:44.285714285714285});
});
test('missing costs do not erase revenue or become zero-cost profit',()=>{
  const [row]=salesByCurrency([{currency:'USD',status:'Delivered',quantity:2,price:15}],[{currency:'USD',amount:3}]);
  assert.equal(row.revenue,30);
  assert.equal(row.gross,null);
  assert.equal(row.estimated,null);
  assert.equal(row.actual,null);
});
test('missing quantity does not become one in sales reports',()=>{
  const [row]=salesByCurrency([{currency:'USD',status:'Delivered',price:15,cost:5}],[]);
  assert.equal(row.revenue,null);
  assert.equal(row.average,null);
});
