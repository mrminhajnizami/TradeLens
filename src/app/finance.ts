import { Decimal } from 'decimal.js';
import type { Values } from './model';

function decimal(value: unknown): Decimal | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return null;
  try {
    const parsed = new Decimal(value);
    return parsed.isFinite() ? parsed : null;
  } catch {
    return null;
  }
}

export function profit(values: Values) {
  const price = decimal(values['price']);
  const sourcing = decimal(values['cost']);
  const quantity = decimal(values['quantity']) ?? new Decimal(1);
  if (!price || !sourcing || price.isNegative() || sourcing.isNegative() || !quantity.isInteger() || quantity.lte(0)) return null;
  const expenseKeys=['shippingRevenue','marketRate','paymentRate','adRate','shipping','fixedFee','paymentFixed','adCost','packaging','tax','conversion','returns','otherCost','targetMargin','marketplaceAmount','internationalRate','taxRate','platformCost','acquisitionCost','codFee','rtoCost','inboundDuty','inboundClearance','courierCost','handlingCost'];
  const percentKeys=['marketRate','paymentRate','adRate','targetMargin','internationalRate','taxRate'];
  const invalid=(key:string)=>{
    const raw=values[key];
    if(raw===undefined||raw===null||raw==='')return false;
    const value=decimal(raw);
    return !value||value.isNegative()||percentKeys.includes(key)&&value.gt(100);
  };
  if(expenseKeys.some(invalid)||invalid('quantity'))return null;
  const get = (key: string) => decimal(values[key]) ?? new Decimal(0);
  const shippingRevenue = get('shippingRevenue');
  const has=(key:string)=>decimal(values[key])!==null;
  const marketplaceRate=has('marketplaceAmount')?new Decimal(0):get('marketRate');
  const marketplaceFixed=has('marketplaceAmount')?get('marketplaceAmount'):get('fixedFee');
  const advertisingRate=has('acquisitionCost')?new Decimal(0):get('adRate');
  const advertisingFixed=has('acquisitionCost')?get('acquisitionCost'):get('adCost');
  const feeRate=marketplaceRate.plus(get('paymentRate')).plus(advertisingRate)
    .plus(get('internationalRate')).plus(get('taxRate')).div(100);
  const priceOnly=values['feeBase']==='Item price';
  const landed=sourcing.plus(get('shipping')).plus(get('tax')).plus(get('inboundDuty')).plus(get('inboundClearance'));
  const otherCosts=['shipping','paymentFixed','packaging','tax','conversion','returns','otherCost','platformCost','codFee','rtoCost','inboundDuty','inboundClearance','courierCost','handlingCost']
    .reduce((sum,field)=>sum.plus(get(field)),marketplaceFixed.plus(advertisingFixed));
  const fixedCosts=sourcing.plus(otherCosts);
  const revenue=price.plus(shippingRevenue).times(quantity);
  const feeBase=priceOnly?price:price.plus(shippingRevenue);
  const fees=feeBase.times(quantity).times(feeRate);
  const totalCost = fixedCosts.times(quantity).plus(fees);
  const net = revenue.minus(totalCost);
  const investedCost=values['investmentBasis']==='Total cost'?totalCost:(values['investmentBasis']==='Landed cost'?landed:fixedCosts).times(quantity);
  const advertisingPerUnit=feeBase.times(advertisingRate).div(100).plus(advertisingFixed);
  const shippingNet = priceOnly ? shippingRevenue : shippingRevenue.times(new Decimal(1).minus(feeRate));
  const target = get('targetMargin').div(100);
  const breakEvenBase = new Decimal(1).minus(feeRate);
  const targetBase = breakEvenBase.minus(target);
  return {
    revenue: revenue.toNumber(), totalCost: totalCost.toNumber(), invested: investedCost.toNumber(),
    net: net.toNumber(), unit: net.div(quantity).toNumber(),
    marketplaceFeePerUnit:feeBase.times(marketplaceRate).div(100).plus(marketplaceFixed).toNumber(),
    advertisingPerUnit:advertisingPerUnit.toNumber(),
    landedPerUnit:landed.toNumber(), expensesPerUnit:totalCost.div(quantity).toNumber(),
    margin: revenue.isZero() ? null : net.div(revenue).times(100).toNumber(),
    roi: investedCost.isZero() ? null : net.div(investedCost).times(100).toNumber(),
    breakEven: breakEvenBase.lte(0) ? null : Decimal.max(0, fixedCosts.minus(shippingNet).div(breakEvenBase)).toDecimalPlaces(2, Decimal.ROUND_CEIL).toNumber(),
    minimumProfitPrice:breakEvenBase.lte(0)?null:Decimal.max(0,fixedCosts.minus(shippingNet).div(breakEvenBase)
      .times(100).floor().plus(1).div(100)).toNumber(),
    targetPrice: targetBase.lte(0) ? null : Decimal.max(0, fixedCosts.minus(shippingNet).plus(shippingRevenue.times(target)).div(targetBase)).toDecimalPlaces(2, Decimal.ROUND_UP).toNumber(),
    maxAcquisition:revenue.times(new Decimal(1).minus(target)).minus(totalCost).div(quantity).plus(advertisingPerUnit).toNumber(),
    estimatedRoas:advertisingPerUnit.gt(0)?revenue.div(quantity).div(advertisingPerUnit).toNumber():null,
    maxCost: revenue.times(new Decimal(1).minus(target)).minus(fees).div(quantity).minus(otherCosts).toNumber(),
  };
}

export const factors = [
  {key:'demand', label:'Market demand', weight:25, target:300, source:'sales'},
  {key:'profit', label:'Profitability', weight:25, target:40, source:'margin'},
  {key:'competition', label:'Competition opportunity', weight:20, target:50, source:'activeListings', inverse:true},
  {key:'supplier', label:'Supplier reliability', weight:15, target:100, source:'supplierRating'},
  {key:'delivery', label:'Delivery performance', weight:10, target:5, source:'delivery', inverse:true},
  {key:'stability', label:'Price stability', weight:5, target:100, source:'priceStability'},
] as const;
export function score(values: Values, config: Values = {}) {
  const breakdown = factors.map(factor => {
    const input=factor.source==='sales'?decimal(values['sales'])??decimal(values['last30']):decimal(values[factor.source]);
    const raw=factor.source==='margin'?profit(values)?.margin:input?.gte(0)?input.toNumber():null;
    const weight = decimal(config[factor.key])?.toNumber() ?? factor.weight;
    const target = decimal(config[factor.key + 'Target'])?.toNumber() || factor.target;
    const ratio = raw == null ? null : Math.max(0, Math.min(1, 'inverse' in factor ? target / Math.max(target, raw) : raw / target));
    return {...factor, target, weight, raw, points:ratio === null ? null : ratio * weight};
  });
  const assessed = breakdown.filter(item => item.points !== null);
  const weightAssessed = assessed.reduce((sum,item) => sum + item.weight, 0);
  const coverage=Number(weightAssessed.toFixed(1));
  return {
    value: weightAssessed ? Math.round(assessed.reduce((sum,item) => sum + (item.points ?? 0), 0) / weightAssessed * 100) : null,
    coverage, breakdown,
    blocked: values['compliance'] === 'Failed' || values['risk'] === 'Critical',
  };
}
export function adMetrics(values: Values) {
  const get = (key: string) => decimal(values[key]);
  const impressions = get('impressions'), clicks = get('clicks'), spend = get('spend'), sales = get('revenue'), conversions = get('conversions');
  const ratio = (a: Decimal | null, b: Decimal | null, scale = 1) => a && b?.gt(0) ? a.div(b).times(scale).toNumber() : null;
  return {CTR:ratio(clicks, impressions, 100), CPC:ratio(spend, clicks), 'Conversion rate':ratio(conversions, clicks, 100),
    ROAS:ratio(sales, spend), CPA:ratio(spend, conversions), ACoS:ratio(spend, sales, 100)};
}
export function inventoryBalance(movements: Values[]) {
  let available = 0;
  let reserved = 0;
  for (const movement of movements) {
    const quantity = Number(movement['quantity']);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return null;
    switch (movement['type']) {
      case 'Stock in': case 'Return': case 'Adjustment in': available += quantity; break;
      case 'Stock out': case 'Adjustment out': available -= quantity; break;
      case 'Reserve': available -= quantity; reserved += quantity; break;
      case 'Release': reserved -= quantity; available += quantity; break;
      case 'Dispatch reserved': reserved -= quantity; break;
      default: return null;
    }
    if (available < 0 || reserved < 0) return null;
  }
  return {available, reserved};
}
