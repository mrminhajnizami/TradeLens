import { Decimal } from 'decimal.js';
import { profit } from './finance.ts';
import type { Values } from './model';

function nonnegative(value:Values[string] | undefined):Decimal|null {
  if (typeof value!=='number' && (typeof value!=='string' || !value.trim())) return null;
  try {
    const parsed=new Decimal(value);
    return parsed.isFinite() && !parsed.isNegative() ? parsed : null;
  } catch {
    return null;
  }
}

export function salesByCurrency(orders:Values[], expenses:Values[]) {
  const currencies=new Set([...orders,...expenses].map(row=>String(row['currency']??'')).filter(currency=>/^[A-Z]{3}$/.test(currency)));
  return [...currencies].sort().map(currency=>{
    const matching=orders.filter(order=>order['currency']===currency);
    const delivered=matching.filter(order=>order['status']==='Delivered');
    const exceptions=matching.filter(order=>['Returned','Refunded','Cancelled'].includes(String(order['status'])));
    const operating=expenses.filter(expense=>expense['currency']===currency && !expense['included']);
    let revenue= new Decimal(0);
    let cost= new Decimal(0);
    let estimated= new Decimal(0);
    let recorded= new Decimal(0);
    let priced=0;
    let costed=0;
    let estimatedCount=0;
    let actualCount=0;
    let expenseCount=0;
    const operatingTotal=operating.reduce((sum,expense)=>{
      const amount=nonnegative(expense['amount']);
      if (amount===null) return sum;
      expenseCount++;
      return sum.plus(amount);
    },new Decimal(0));
    for(const order of delivered) {
      const price=nonnegative(order['price']);
      const supplier=nonnegative(order['cost']);
      const quantity=nonnegative(order['quantity']);
      if (quantity?.gt(0) && quantity.isInteger() && price!==null) {
        revenue=revenue.plus(price.times(quantity));
        priced++;
        if (supplier!==null) {
          cost=cost.plus(supplier.times(quantity));
          costed++;
        }
        const estimate=profit(order);
        if (estimate) {
          estimated=estimated.plus(estimate.net);
          estimatedCount++;
        }
      }
      if (order['actual']!==null && order['actual']!==undefined && order['actual']!=='' && typeof order['actual']!=='boolean') {
        const amount=Number(order['actual']);
        if (Number.isFinite(amount)) {
          recorded=recorded.plus(amount);
          actualCount++;
        }
      }
    }
    const completeSales = priced===delivered.length;
    const completeEstimates = estimatedCount===delivered.length && expenseCount===operating.length;
    const gross = costed===delivered.length ? revenue.minus(cost) : null;
    const net = completeEstimates ? estimated.minus(operatingTotal) : null;
    const numeric = (value:Decimal|null)=>value?.toNumber()??null;
    return {
      currency, orders:delivered.length, orderCount:matching.length, priced, actualCount,
      cancelled:exceptions.filter(order=>order['status']==='Cancelled').length,
      refunded:exceptions.filter(order=>order['status']==='Refunded').length,
      returned:exceptions.filter(order=>order['status']==='Returned').length,
      revenue:completeSales?revenue.toNumber():null,
      gross:numeric(gross),
      expenses:expenseCount===operating.length?operatingTotal.toNumber():null,
      estimated:numeric(net),
      actual:actualCount?recorded.toNumber():null,
      average:completeSales&&delivered.length?revenue.div(delivered.length).toNumber():null,
      margin:net&&revenue.gt(0)?net.div(revenue).times(100).toNumber():null,
    };
  });
}
