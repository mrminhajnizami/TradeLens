import { Decimal } from 'decimal.js';
import { defaultTargetMargin, profit, score } from './finance.ts';
import { dateOnly, number, type Values } from './model.ts';

export function monthlySales(values: Values) {
  return number(values['sales']) ?? number(values['last30']);
}

const costGroups:readonly [string,...string[]][]=[
  ['Supplier shipping','shipping'],
  ['Customer shipping revenue','shippingRevenue'],
  ['Outbound fulfillment or courier cost','fulfillmentCost','courierCost'],
  ['Marketplace fees','marketplaceAmount','marketRate'],
  ['Advertising costs','acquisitionCost','adRate','adCost'],
  ['Packaging costs','packaging'],
  ['Taxes','tax','taxRate'],
  ['Damage allowance','damageAllowance'],
];

function missingCosts(values:Values,estimate:ReturnType<typeof profit>) {
  const missing=costGroups.filter(([, ...keys])=>!keys.some(key=>number(values[key])!==null)).map(([label])=>label);
  if(!estimate)missing.unshift('Valid selling price and source cost');
  if(!values['currency'])missing.push('Currency');
  if(estimate?.returnAllowance==null)missing.push('Return allowance or return rate and loss');
  if(values['costingReviewed']!==true)missing.push('Confirmation that all applicable costs were reviewed');
  return missing;
}

export function costsReviewed(values:Values, estimate:ReturnType<typeof profit>) {
  return missingCosts(values,estimate).length===0;
}

export function marketValidation(values:Values,targetMargin=defaultTargetMargin) {
  const shipping=number(values['shippingRevenue']);
  const planned=number(values['price']);
  const comparable=number(values['competitorDeliveredPrice']);
  const matched=values['exactSkuMatch']===true;
  const baseDelivered=shipping!==null&&planned!==null&&comparable!==null&&comparable>0&&matched
    ?Decimal.min(new Decimal(planned).plus(shipping),comparable):null;
  const downside=number(values['downsideDeliveredPrice']);
  const at=(delivered:Decimal)=>shipping===null||delivered.lt(shipping)?null:
    profit({...values,price:delivered.minus(shipping).toNumber()},targetMargin);
  const base=baseDelivered?at(baseDelivered):null;
  const downsideEstimate=baseDelivered&&downside!==null&&downside>0&&baseDelivered.gte(downside)?at(new Decimal(downside)):null;
  return {base,downside:downsideEstimate,baseDelivered:baseDelivered?.toNumber()??null};
}

function evidenceLink(value:Values[string]|undefined) {
  try {return ['http:','https:'].includes(new URL(String(value)).protocol);} catch {return false;}
}

export function researchAssessment(values: Values, settings: Values={}, targetMargin=defaultTargetMargin, linkedRisk=false) {
  const estimate=profit(values,targetMargin);
  const missingCostFields=missingCosts(values,estimate);
  const costingComplete=missingCostFields.length===0;
  const market=marketValidation(values,targetMargin);
  const quality=score(values,settings,targetMargin,costingComplete?market.base:null);
  const sales=monthlySales(values);
  const evidenceRecorded=(evidenceLink(values['source'])||evidenceLink(values['evidence']))&&
    [values['date'],values['verified']].some(date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date<=dateOnly()&&Number.isFinite(Date.parse(date)))&&
    ['Verified','Estimated','Mixed'].includes(String(values['evidenceType']));
  const datesOrdered=!(values['periodStart']&&values['periodEnd']&&String(values['periodStart'])>String(values['periodEnd']));
  const listings=number(values['activeListings']);
  const demandRatio=sales!==null&&listings!==null&&listings>0?sales/listings:null;
  const supplierValidated=values['supplierValidated']===true&&number(values['supplierRating'])!==null&&values['quotationConfirmed']===true;
  const compliancePassed=values['compliance']==='Passed';
  const riskKnown=['Low','Medium','High','Critical'].includes(String(values['risk']));
  const riskBlocked=linkedRisk||quality.blocked;
  const complianceRiskRecorded=['Low','Medium','High','Critical'].includes(String(values['productComplianceRisk']));
  const comparable=(number(values['competitorDeliveredPrice'])??0)>0;
  const missingFactors=quality.breakdown.filter(factor=>factor.points===null);
  const missing:string[]=missingFactors.map(factor=>factor.label);
  if(!costingComplete)missing.push(...missingCostFields);
  if(!supplierValidated)missing.push('Supplier validation and confirmed quotation');
  if(!compliancePassed)missing.push('Passed compliance review');
  if(!riskKnown)missing.push('Risk assessment');
  if(!complianceRiskRecorded)missing.push('Product compliance risk');
  if(!comparable)missing.push('Comparable competitor delivered price');
  if(values['exactSkuMatch']!==true)missing.push('Confirmed exact SKU match');
  if(comparable&&values['exactSkuMatch']===true&&costingComplete&&!market.base)missing.push('Delivered market price that covers customer shipping revenue');
  if(!market.downside)missing.push('Downside delivered price at or below the base delivered price');
  if(!evidenceRecorded)missing.push('Dated demand evidence link and evidence type');
  if(!datesOrdered)missing.push('Observation period dates in order');
  if(sales===null&&!missing.includes('Demand'))missing.push('Monthly or last 30-day sales');
  const gates=[costingComplete,supplierValidated,compliancePassed,riskKnown,complianceRiskRecorded,!!market.base,!!market.downside,evidenceRecorded&&datesOrdered&&sales!==null];
  const evidenceFraction=1-missingFactors.length/quality.breakdown.length;
  const completeness=Math.floor(50*(evidenceFraction+gates.filter(Boolean).length/gates.length));
  const complete=missing.length===0;
  const target=number(values['targetMargin'])??targetMargin;
  const lowMargin=costingComplete&&market.base!==null&&(market.base.unit<=0||market.base.margin===null||market.base.margin<target);
  const canApprove=complete&&!riskBlocked&&!lowMargin&&sales!==null&&sales>0;
  const reasons=[...(riskBlocked?['Resolve the serious compliance or risk issue']:[]),
    ...(lowMargin?['Margin at the comparable delivered price is below the target or has no positive profit']:[]),
    ...(sales!==null&&sales<=0?['Positive observed demand']:[]),...missing];

  let verdict='Insufficient research', action='Enter the missing evidence before relying on this assessment.';
  if(values['status']==='Rejected'){
    verdict='Rejected'; action=String(values['decision']||'Review the saved decision if the evidence changes.');
  }else if(riskBlocked){
    verdict='Compliance or risk review required'; action='Resolve the flagged compliance or risk issue before approval.';
  }else if(canApprove){
    verdict=values['status']==='Approved'?'Approved':'Ready for approval';
    action=values['status']==='Approved'?'Monitor costs and availability.':'Review the recorded evidence and make the approval decision.';
  }else if(lowMargin){
    verdict='Low profitability';
    action='Review the supplier quote or the comparable delivered price before committing.';
  }else if(!supplierValidated&&costingComplete&&sales!==null&&sales>0){
    verdict='Supplier validation required'; action='Record the confirmed supplier quotation and validate the supplier.';
  }else if(!compliancePassed&&costingComplete&&supplierValidated&&sales!==null&&sales>0){
    verdict='Compliance review required'; action='Record the applicable marketplace and regulatory checks and their evidence.';
  }else if(sales===0){
    action='Confirm the observation period and investigate the recorded zero sales before approval.';
  }
  return {estimate,market,quality,sales,demandRatio,costingComplete,supplierValidated,complete,completeness,missing,verdict,action,lowMargin,
    approvalBlocked:riskBlocked,canApprove,reasons,confidence:values['confidence']||'Not recorded'};
}

export function qualityLabel(quality: ReturnType<typeof score>, evidenceComplete=true) {
  if(quality.value===null)return 'Not evaluated';
  return quality.value+' / 100'+(quality.coverage<100||!evidenceComplete?' · Provisional':'');
}

export function storeAgeMonths(value: Values[string]|undefined, today=dateOnly()) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value>today)return null;
  const start=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(start.getTime())||start.toISOString().slice(0,10)!==value)return null;
  const [year,month,day]=today.split('-').map(Number);
  return (year-start.getUTCFullYear())*12+(month-1-start.getUTCMonth())-(day<start.getUTCDate()?1:0);
}

export function supplierAssessment(values: Values) {
  const checks=[
    ['Feedback',number(values['feedback'])!==null],
    ['Delivery estimate',number(values['delivery'])!==null],
    ['Stock availability',!!values['stock']],
    ['Return policy',!!values['returnPolicy']],
    ['Sample result',!!values['sample']],
  ] as const;
  return {age:storeAgeMonths(values['opened']),documented:checks.filter(check=>check[1]).length,total:checks.length,
    missing:checks.filter(check=>!check[1]).map(check=>check[0]), rating:number(values['rating']),verification:values['verification']||'Not recorded'};
}

export function competitorAssessment(values: Values) {
  const price=number(values['price']), shipping=number(values['shipping']), sales=number(values['sales']);
  return {age:storeAgeMonths(values['opened']), delivered:price!==null&&shipping!==null?new Decimal(price).plus(shipping).toNumber():null, sales};
}

const contextIndependent:Record<string,string[]>={
  research:['name'],
  listings:['name','description','category','image'],
};
const contextSensitive:Record<string,string[]>={
  research:['price','cost','shipping','marketRate','marketplaceAmount','url'],
  listings:['price'],
};

export function productPrefill(collection:string, product:Values, current:Values){
  const sameMarket=!!product['market']&&product['market']===current['market'];
  const sameCurrency=!!product['currency']&&product['currency']===current['currency'];
  const samePlatform=!!product['platform']&&product['platform']===current['platform'];
  const available=[...(contextIndependent[collection]??[]),
    ...(sameMarket&&sameCurrency&&samePlatform?contextSensitive[collection]??[]:[])];
  return Object.fromEntries(available.filter(key=>(current[key]==null||current[key]==='')&&product[key]!=null&&product[key]!=='')
    .map(key=>[key,product[key]]));
}
