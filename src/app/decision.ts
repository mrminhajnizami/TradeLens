import { Decimal } from 'decimal.js';
import { defaultTargetMargin, profit, score } from './finance.ts';
import { dateOnly, number, type Values } from './model.ts';

export function monthlySales(values: Values) {
  return number(values['sales']) ?? number(values['last30']);
}

export function costsReviewed(values:Values, estimate:ReturnType<typeof profit>) {
  return estimate!==null&&values['costingReviewed']===true&&!!values['currency']&&number(values['shipping'])!==null&&
    (number(values['expectedReturnRate'])===null||estimate.returnAllowance!==null)&&
    (number(values['marketplaceAmount'])!==null||number(values['marketRate'])!==null);
}

export function researchAssessment(values: Values, settings: Values={}, targetMargin=defaultTargetMargin, linkedRisk=false) {
  const estimate=profit(values,targetMargin);
  const quality=score(values,settings,targetMargin,estimate);
  const sales=monthlySales(values);
  const evidenceRecorded=!!(values['source']||values['evidence'])&&!!(values['date']||values['verified'])&&!!values['evidenceType'];
  const datesOrdered=!(values['periodStart']&&values['periodEnd']&&String(values['periodStart'])>String(values['periodEnd']));
  const listings=number(values['activeListings']);
  const demandRatio=sales!==null&&listings!==null&&listings>0?sales/listings:null;
  const costingComplete=costsReviewed(values,estimate);
  const supplierValidated=values['supplierValidated']===true&&number(values['supplierRating'])!==null;
  const compliancePassed=values['compliance']==='Passed';
  const riskKnown=['Low','Medium','High','Critical'].includes(String(values['risk']));
  const riskBlocked=linkedRisk||quality.blocked;
  const complianceRiskRecorded=['Low','Medium','High','Critical'].includes(String(values['productComplianceRisk']));
  const damage=number(values['damageAllowance']);
  const damageRecorded=damage!==null&&damage>=0;
  const missingFactors=quality.breakdown.filter(factor=>factor.points===null);
  const missing:string[]=missingFactors.map(factor=>factor.label);
  if(!costingComplete)missing.push('Reviewed costs, currency, shipping, marketplace fees and applicable return costs');
  if(!supplierValidated)missing.push('Supplier validation');
  if(!compliancePassed)missing.push('Passed compliance review');
  if(!riskKnown)missing.push('Risk assessment');
  if(!complianceRiskRecorded)missing.push('Product compliance risk');
  if(!damageRecorded)missing.push('Estimated damage allowance');
  if(!evidenceRecorded)missing.push('Dated source and evidence type');
  if(!datesOrdered)missing.push('Observation period dates in order');
  if(sales===null&&!missing.includes('Demand'))missing.push('Monthly or last 30-day sales');
  const gates=[costingComplete,supplierValidated,compliancePassed,riskKnown,complianceRiskRecorded,damageRecorded,evidenceRecorded&&datesOrdered&&sales!==null];
  const evidenceFraction=1-missingFactors.length/quality.breakdown.length;
  const completeness=Math.floor(50*(evidenceFraction+gates.filter(Boolean).length/gates.length));
  const complete=missing.length===0;
  const target=number(values['targetMargin'])??targetMargin;
  const lowMargin=estimate!==null&&(estimate.unit<=0||estimate.margin===null||estimate.margin<target);
  const profitable=estimate!==null&&estimate.unit>0&&estimate.margin!==null&&estimate.margin>=target;

  let verdict='Insufficient research', action='Enter the missing evidence before relying on this assessment.';
  if(values['status']==='Rejected'){
    verdict='Rejected'; action='Review the saved decision if the evidence changes.';
  }else if(riskBlocked){
    verdict='Compliance or risk review required'; action='Resolve the flagged compliance or risk issue before approval.';
  }else if(values['status']==='Approved'){
    verdict='Approved'; action=complete?'Monitor costs and availability.':'This record is marked approved. Review the missing evidence below.';
  }else if(lowMargin){
    verdict=costingComplete?'Low profitability':'Low estimated profitability';
    action=costingComplete?'Review supplier quotes and the selling price before committing.':'Verify shipping, fees and other costs before relying on the estimate.';
  }else if(!supplierValidated&&costingComplete&&quality.coverage>0&&sales!==null){
    verdict='Supplier validation required'; action='Check supplier performance, fulfilment and authorization, then record the validation.';
  }else if(!compliancePassed&&costingComplete&&supplierValidated&&sales!==null&&sales>0){
    verdict='Compliance review required'; action='Record the applicable marketplace and regulatory checks and their evidence.';
  }else if(profitable&&complete&&sales!==null&&sales>0){
    verdict='Ready for approval'; action='Review the recorded evidence and make the approval decision.';
  }else if(profitable&&costingComplete&&sales!==null&&sales>0){
    verdict='Promising product'; action='Complete the missing research before approval.';
  }else if(sales===0){
    action='Confirm the observation period and investigate the recorded zero sales before approval.';
  }
  return {estimate,quality,sales,demandRatio,costingComplete,supplierValidated,complete,completeness,missing,verdict,action,lowMargin,approvalBlocked:riskBlocked,
    confidence:values['confidence']||'Not recorded'};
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
