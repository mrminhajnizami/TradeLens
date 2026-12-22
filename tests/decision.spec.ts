import { approvedEvidence } from './reliability-fixtures';
import { expect, test, type Page } from '@playwright/test';

async function seed(page:Page, records: Array<{collection:string;id:string;values:Record<string,string|number|boolean>}>) {
  await page.goto('/dashboard');
  await expect(page.getByRole('heading',{name:'No products researched yet'})).toBeVisible();
  await page.evaluate(records=>new Promise<void>((resolve,reject)=>{
    const request=indexedDB.open('tradelens');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const database=request.result;
      const transaction=database.transaction('entries','readwrite');
      const now=new Date().toISOString();
      for(const record of records)transaction.objectStore('entries').add({...record,created:now,updated:now});
      transaction.oncomplete=()=>{database.close();resolve();};
      transaction.onerror=()=>reject(transaction.error);
    };
  }),records);
}

const product={name:'Travel pouch',platform:'eBay',market:'USA',currency:'USD',price:40,cost:12,shipping:3,marketRate:10,status:'Draft'};
const detailed={...product,...approvedEvidence,shipping:0,costingReviewed:true,sales:120,activeListings:40,delivery:5,supplierRating:100,
  productWeightG:200,productLengthCm:20,productWidthCm:12,productHeightCm:4,fragilityRisk:'Low',
  expectedReturnRate:2,returnLossPerUnit:5,damageAllowance:0,supplierStockStability:'Stable',
  videoAdPotential:'High',productComplexity:'Low',variationCount:2,seasonalDependency:'Low',productComplianceRisk:'Low',
  supplierValidated:true,risk:'Low',compliance:'Passed',priceStability:90,source:'https://example.com/evidence',date:'2026-06-01',evidenceType:'Verified'};

test('dashboard averages preliminary margins from the saved inputs and follows product filters',async({page})=>{
  await seed(page,[
    {collection:'products',id:'pk-jars',values:{name:'Dry-food jars',market:'Pakistan',currency:'PKR',price:2277,cost:768,otherCost:1221.08}},
    {collection:'products',id:'pk-hotpot',values:{name:'Roti hotpot',market:'Pakistan',currency:'PKR',price:3299,cost:2000,otherCost:1328.21}},
    {collection:'products',id:'us-rack',values:{name:'Sink sponge rack',market:'USA',currency:'USD',price:5.95,cost:1.09,otherCost:1.51}},
    {collection:'products',id:'pk-missing-cost',values:{name:'Item with unknown source cost',market:'Pakistan',currency:'PKR',price:100}},
  ]);
  await page.reload();
  const average=page.locator('.kpi-card').filter({hasText:'Estimated Average Margin'});
  const market=page.getByLabel('Filter by market',{exact:true});
  await market.selectOption('Pakistan');
  await expect(average.locator('strong')).toHaveText('5.9%');
  await expect(average.getByText('Preliminary',{exact:true})).toBeVisible();
  await market.selectOption('USA');
  await expect(average.locator('strong')).toHaveText('56.3%');
  await page.getByRole('searchbox',{name:'Search recent products'}).fill('No matching product');
  await expect(average.locator('strong')).toHaveText('—');
  await expect(average.getByText('Preliminary',{exact:true})).toHaveCount(0);
  await expect(page.locator('.kpi-card').filter({hasText:'Approved Products'}).locator('strong')).toHaveText('0');
});

test('dashboard counts drafts as hunted, scales activity, and distinguishes zero from unknown',async({page})=>{
  await page.addInitScript(()=>{
    const fillText=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,maxWidth){
      if(this.canvas.closest('.activity-card')&&/^\d+$/.test(text)){
        const ticks=this.canvas.dataset['numbers'];
        this.canvas.dataset['numbers']=ticks?ticks+','+text:text;
      }
      if(maxWidth===undefined)fillText.call(this,text,x,y);
      else fillText.call(this,text,x,y,maxWidth);
    };
  });
  await seed(page,[
    {collection:'products',id:'draft-one',values:product},
    {collection:'products',id:'draft-two',values:{...product,name:'Zero sales',sales:0}},
    {collection:'products',id:'draft-three',values:{...detailed,name:'Researched pouch',status:'Researching'}},
  ]);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Products Hunted'}).locator('..')).toContainText('3');
  await expect(page.getByText(/1 undergoing research · 1 fully researched/)).toBeVisible();
  const draft=page.getByRole('row',{name:/Travel pouch/});
  await expect(draft).toContainText('Not evaluated');
  await expect(draft).toContainText('Preliminary');
  await expect(draft.getByRole('cell',{name:'—',exact:true})).toBeVisible();
  await expect(page.getByRole('row',{name:/Zero sales/}).getByRole('cell',{name:'0',exact:true})).toBeVisible();
  const plot=page.locator('canvas[aria-label*="hunted"]');
  await expect(plot).toHaveAttribute('data-numbers',/\d/);
  const ticks=(await plot.getAttribute('data-numbers'))!.split(',').map(Number);
  expect(Math.max(...ticks)).toBeLessThanOrEqual(5);
  expect(Math.max(...ticks)).toBeGreaterThanOrEqual(3);
});

test('Research fills only matching blanks and retains separate market evidence',async({page})=>{
  await seed(page,[{collection:'products',id:'product-a',values:product}]);
  await page.goto('/research/new');
  await page.getByLabel('Product',{exact:true}).selectOption('product-a');
  await page.getByLabel('Selling price',{exact:true}).fill('42');
  await page.getByRole('button',{name:'Fill blanks from product'}).click();
  await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Travel pouch');
  await expect(page.getByLabel('Selling price',{exact:true})).toHaveValue('42');
  await expect(page.getByLabel('Supplier cost',{exact:true})).toHaveValue('12');
  await expect(page.getByText('Insufficient research',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Save research record',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Travel pouch',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Product',{exact:true})).toHaveValue('product-a');
  await page.goto('/research/new');
  await page.getByLabel('Product',{exact:true}).selectOption('product-a');
  await page.getByLabel('Target market',{exact:true}).selectOption('UK');
  await page.getByRole('button',{name:'Fill blanks from product'}).click();
  await expect(page.getByLabel('Currency',{exact:true})).toHaveValue('GBP');
  await expect(page.getByLabel('Supplier cost',{exact:true})).toHaveValue('');
  await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Travel pouch');
});

test('comparison and reports use shared evidence, product-specific quotes and dated FX',async({page})=>{
  await seed(page,[
    {collection:'products',id:'product-a',values:product},
    {collection:'products',id:'product-b',values:{...detailed,name:'Coated pouch'}},
    {collection:'suppliers',id:'supplier-a',values:{name:'First supplier',delivery:3,cost:100}},
    {collection:'suppliers',id:'supplier-b',values:{name:'Second supplier',delivery:5}},
    {collection:'quotes',id:'qa',values:{name:'First quote',supplier:'supplier-a',product:'product-a',currency:'USD',cost:11,shipping:2}},
    {collection:'quotes',id:'qb',values:{name:'Second quote',supplier:'supplier-b',product:'product-a',currency:'USD',cost:8,shipping:3}},
    {collection:'quotes',id:'qc',values:{name:'Other product quote',supplier:'supplier-b',product:'product-b',currency:'USD',cost:1,shipping:1}},
    {collection:'research',id:'ra',values:{...detailed,product:'product-a',name:'US study'}},
    {collection:'research',id:'rb',values:{...detailed,product:'product-a',name:'UK study',currency:'GBP',market:'UK',price:28}},
    {collection:'exchange-rates',id:'old-rate',values:{name:'May rate',currency:'GBP',target:'USD',date:'2026-05-01',rate:1.2}},
    {collection:'exchange-rates',id:'future-rate',values:{name:'July rate',currency:'GBP',target:'USD',date:'2026-07-01',rate:1.4}},
    {collection:'competitors',id:'comp-a',values:{...product,name:'Competing seller A',shipping:0}},
    {collection:'competitors',id:'comp-b',values:{...product,name:'Competing seller B',price:29,shipping:2}},
  ]);
  await page.goto('/supplier-comparison');
  await page.getByLabel('Product',{exact:true}).selectOption('product-a');
  const table=page.getByRole('table');
  await expect(table).toContainText('First quote');
  await expect(table).toContainText('Second quote');
  await expect(table).not.toContainText('Other product quote');
  await expect(table.getByRole('row',{name:/Landed cost/})).toContainText('$13.00');
  await expect(table.getByRole('row',{name:/Landed cost/})).toContainText('$11.00 Best available');
  await page.goto('/market-comparison');
  await page.getByLabel('Product',{exact:true}).selectOption('product-a');
  await expect(table.getByRole('row',{name:/Converted selling price/})).toContainText('$33.60 · 1.2 on 2026-05-01');
  await expect(table.getByRole('row',{name:/Estimated profit per unit/})).not.toContainText('Best available');
  await expect(table.getByRole('row',{name:/Research completeness/})).toContainText('100%');
  await page.goto('/competitor-comparison');
  await page.getByRole('checkbox',{name:/Competing seller A/}).check();
  await page.getByRole('checkbox',{name:/Competing seller B/}).check();
  await expect(table.getByRole('row',{name:/Price with shipping/})).toContainText('$31.00 Best available');
  await page.goto('/reports');
  await expect(table.getByRole('row',{name:/Travel pouch/})).toContainText('Preliminary estimate');
  await expect(table.getByRole('row',{name:/Coated pouch/})).toContainText('Ready for approval');
});
