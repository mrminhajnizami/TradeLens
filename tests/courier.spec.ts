import { expect, test, type Page } from '@playwright/test';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const field=(page:Page,name:string)=>page.getByLabel(name,{exact:true});

async function sheet(page:Page,name:string,template:string){
  await button(page,'New sheet').click();
  await field(page,'Sheet name').fill(name);
  await field(page,'Template').selectOption(template);
  await button(page,'Create sheet').click();
  await expect(field(page,'Current sheet').locator('option:checked')).toHaveText(name);
  await expect(page.getByText('Add a row to start this sheet.',{exact:true})).toBeVisible();
}
async function importCsv(page:Page,filename:string,csv:string){
  const target=field(page,'Import Excel');
  await expect(target).toBeEnabled();
  await target.setInputFiles({name:filename,mimeType:'text/csv',buffer:Buffer.from(csv)});
  await expect(page.getByRole('heading',{name:'Excel import preview'})).toBeVisible();
}
async function seedOrders(page:Page){
  await page.goto('/orders');
  await expect(page.getByRole('heading',{name:'Orders',exact:true})).toBeVisible();
  return page.evaluate(async()=>{
    const ids=[crypto.randomUUID(),crypto.randomUUID()];
    const now=new Date().toISOString();
    const database=await new Promise<IDBDatabase>((resolve,reject)=>{
      const request=indexedDB.open('tradelens');
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
    await new Promise<void>((resolve,reject)=>{
      const transaction=database.transaction('entries','readwrite');
      for(const [index,id] of ids.entries())transaction.objectStore('entries').add({id,collection:'orders',created:now,updated:now,values:{
        name:'COD order '+(index+1),tracking:'CN-'+(index+1),status:'Delivered',currency:'PKR',paymentMethod:'COD',collected:2500,
        orderAmount:2500,quantity:1,cost:1000,earnedOn:'2026-12-21',
      }});
      transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error);
    });
    database.close();return ids;
  });
}

test('Courier quote is editable and uses a custom volumetric tariff, with reusable empty sheet structures',async({page})=>{
  await page.goto('/courier-management');
  await expect(page.getByRole('heading',{name:'Courier Management & Performance',exact:true})).toBeVisible();
  await sheet(page,'Negotiated tariffs','courier-rate');
  await button(page,'Add row').click();
  for(const [label,value] of Object.entries({
    'Quotation name':'Rate card A','Courier name':'Courier A','250g rate':'100','500g rate':'150','1kg rate':'250',
    'Actual weight (g)':'1000','Quoted volumetric weight (g)':'1200','Weight increment (g)':'250','Additional weight charge per increment':'40',
    'COD amount':'2000','COD percentage charge (%)':'2','Minimum COD fee':'45',
  }))await field(page,label).fill(value);
  await field(page,'COD fee type').selectOption('Percentage');
  await expect(page.getByText('1,250',{exact:true})).toBeVisible();
  await expect(page.getByText(/335\.00/)).toBeVisible();
  await button(page,'Save changes').click();
  await expect(page.getByLabel('Select Rate card A')).toBeVisible();
  await page.reload();
  await expect(field(page,'500g rate')).toHaveValue('150');
  await button(page,'New sheet').click();
  await field(page,'Sheet name').fill('Empty tariff duplicate');
  await button(page,'Duplicate structure').click();
  await expect(page.getByText('Add a row to start this sheet.',{exact:true})).toBeVisible();
});

test('COD statement allocates one bank transfer to distinct orders and accepts a later partial payment',async({page})=>{
  const [first,second]=await seedOrders(page);
  await page.goto('/courier-management');
  await sheet(page,'COD statements','courier-remittance');
  const headers='Order ID,Courier company,COD amount,Courier charges,COD service fee,Applicable tax deductions,Charges paid separately,Actual received amount,Actual settlement date,Settlement batch ID,Bank transaction reference,Bank transfer total (optional)\n';
  await importCsv(page,'december.csv',headers+
    first+',Courier A,2500,250,40,50,250,1200,2026-12-23,batch-1,bank-1,2600\n'+
    second+',Courier A,2500,250,40,50,250,1400,2026-12-23,batch-1,bank-1,\n');
  await expect(page.getByText('2 valid rows · 0 with errors',{exact:true})).toBeVisible();
  await button(page,'Import products').click();
  await expect(page.getByText('2 imported, 0 duplicates skipped.',{exact:true})).toBeVisible();
  await importCsv(page,'partial.csv',headers+first+',Courier A,2500,250,40,50,250,500,2026-12-24,batch-2,bank-2,500\n');
  await button(page,'Import products').click();
  await expect(page.getByText('1 imported, 0 duplicates skipped.',{exact:true})).toBeVisible();
  await page.getByText('Courier comparison dashboard',{exact:true}).click();
  const transfer=page.getByRole('table',{name:'Bank transfer reconciliation'}).getByRole('row',{name:/batch-1 bank-1/});
  await expect(transfer).toContainText('2');
  await expect(transfer).toContainText('2,600.00');
  await expect(page.getByText('Outstanding COD by currency',{exact:true})).toBeVisible();
  await expect(page.locator('.metrics-list')).toContainText('1,720.00');
  const [download]=await Promise.all([page.waitForEvent('download'),(async()=>{
    await button(page,'Export').click();
    await field(page,'Export fields').selectOption('all');
    await button(page,'Download export').click();
  })()]);
  expect(download.suggestedFilename()).toContain('.xlsx');
});

test('Courier performance chart uses saved outcomes and displays comparable leaders',async({page})=>{
  await page.goto('/courier-management');
  await sheet(page,'Courier performance December','courier-performance');
  const headers='Observation name,Courier name,Destination city,Currency,Period start,Period end,Total dispatched orders,Delivered orders,Pending orders,Returned orders,Lost parcels,Damaged parcels,On-time deliveries,Late deliveries,Average delivery days,Outbound shipping expenditure,COD collection fees,Return shipping expenditure,Service surcharges,Additional courier expenses,Average settlement time (days)\n';
  await importCsv(page,'actual.csv',headers+
    'A December,A,Karachi,PKR,2026-12-01,2026-12-21,20,16,0,2,1,1,14,2,2,1600,200,300,0,0,4\n'+
    'B December,B,Karachi,PKR,2026-12-01,2026-12-21,20,12,0,6,1,1,10,2,4,1800,200,600,0,0,6\n');
  await expect(page.getByText('2 valid rows · 0 with errors',{exact:true})).toBeVisible();
  await button(page,'Import products').click();
  await expect(page.getByText('2 imported, 0 duplicates skipped.',{exact:true})).toBeVisible();
  await page.getByText('Courier comparison dashboard',{exact:true}).click();
  await expect(page.getByText('Highest delivery success',{exact:true})).toBeVisible();
  await expect(page.getByRole('img',{name:/2026-12 · A · Karachi 80.0%/})).toBeVisible();
  await field(page,'Filter destination city').selectOption('Karachi');
  await expect(page.getByText('Recorded performance',{exact:true})).toBeVisible();
});
