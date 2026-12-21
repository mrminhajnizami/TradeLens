import { expect, test, chromium, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { allFields, schemas } from '../src/app/schema';

const baseURL='http://localhost:'+(process.env.TRADELENS_PORT??'3000');
const upload=(name:string,content:string, mimeType='application/json')=>({name,mimeType,buffer:Buffer.from(content)});

async function create(page:Page, collection:string, name:string, fill?:()=>Promise<void>) {
  await page.goto('/'+collection+'/new');
  await page.getByLabel(allFields(collection).find(field=>field.key==='name')!.label,{exact:true}).fill(name);
  await fill?.();
  await page.getByRole('button',{name:'Save '+schemas[collection].singular,exact:true}).click();
  await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

test('business records survive a closed tab, browser process restart, edit, and delete',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'tradelens-profile-'));
  const open=()=>chromium.launchPersistentContext(folder,{baseURL,executablePath:process.env.TRADELENS_CHROMIUM,args:['--no-sandbox']});
  let profile=await open();
  try {
    const page=profile.pages()[0];
    const id=await create(page,'products','Restart item');
    const route='/products/'+id;
    await page.close();
    const tab=await profile.newPage();
    await tab.goto(route);
    await expect(tab.getByRole('heading',{name:'Restart item'})).toBeVisible();
    await profile.close();
    profile=await open();
    const reopened=profile.pages()[0];
    await reopened.goto(route);
    await expect(reopened.getByLabel('Name',{exact:true})).toHaveValue('Restart item');
    await reopened.getByLabel('Name',{exact:true}).fill('Edited restart item');
    await reopened.getByRole('button',{name:'Save product',exact:true}).click();
    await expect(reopened.getByText('Record saved.',{exact:true})).toBeVisible();
    await reopened.reload();
    await expect(reopened.getByLabel('Name',{exact:true})).toHaveValue('Edited restart item');
    reopened.once('dialog',dialog=>dialog.accept());
    await reopened.getByRole('button',{name:'Delete',exact:true}).click();
    await expect(reopened.getByText('No records yet')).toBeVisible();
    await reopened.goto(route);
    await expect(reopened.getByRole('heading',{name:'Record unavailable'})).toBeVisible();
  } finally {
    await profile.close();
    await rm(folder,{recursive:true,force:true});
  }
});

test('version 1 opens as version 2 with the original record and preferences',async({page})=>{
  await page.route('**/seed-v1',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto('/seed-v1');
  const id=await page.evaluate(async()=>{
    const id=crypto.randomUUID(), now=new Date().toISOString();
    await new Promise<void>((resolve,reject)=>{
      const request=indexedDB.open('tradelens',1);
      request.onupgradeneeded=()=>{
        request.result.createObjectStore('entries',{keyPath:'id'}).put({id,collection:'products',created:now,updated:now,values:{name:'Version one product'}});
        request.result.createObjectStore('prefs').put({currency:'GBP'},'settings');
      };
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{request.result.close();resolve();};
    });
    return id;
  });
  await page.goto('/products/'+id);
  await expect(page.getByRole('heading',{name:'Version one product'})).toBeVisible();
  expect(await page.evaluate(()=>new Promise(resolve=>{
    const request=indexedDB.open('tradelens');
    request.onsuccess=()=>{
      const database=request.result;
      const settings=database.transaction('prefs').objectStore('prefs').get('settings');
      settings.onsuccess=()=>{resolve([database.version,[...database.objectStoreNames],settings.result.currency]);database.close();};
    };
  }))).toEqual([2,['entries','files','prefs'],'GBP']);
});

test('all record collections persist and restore with links in an isolated profile',async({page,browser})=>{
  test.setTimeout(90_000);
  const ids:Record<string,string>={};
  const order=['products','suppliers','clients','inventory','movements','orders','expenses','research',
    ...Object.keys(schemas).filter(key=>!['products','suppliers','clients','inventory','movements','orders','expenses','research'].includes(key))];
  for(const collection of order) {
    ids[collection]=await create(page,collection,'Audit '+collection,async()=>{
      for(const field of allFields(collection)) {
        const value=field.relation && ids[field.relation];
        const input=page.getByLabel(field.label,{exact:true});
        if(value && await input.first().isVisible()) await input.first().selectOption(value);
      }
      if(collection==='movements'){
        await page.getByLabel('Movement type').selectOption('Stock in');
        await page.getByLabel('Units',{exact:true}).fill('5');
      }
      if(collection==='returns'){
        await page.getByLabel('Return date',{exact:true}).fill('2026-12-19');
        await page.getByLabel('Return type',{exact:true}).selectOption('Refund only');
        await page.getByLabel('Resolution status',{exact:true}).selectOption('Pending');
      }
      if(collection==='exchange-rates'){
        await page.getByLabel('Target currency').selectOption('GBP');
        await page.getByLabel('Target units per source unit').fill('0.8');
        await page.getByLabel('Effective date').fill('2025-01-10');
      }
    });
  }
  await page.goto('/settings');
  await page.getByRole('button',{name:'Change theme'}).click();
  await page.getByRole('banner').getByRole('button',{name:'Dark',exact:true}).click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download JSON backup'}).click()]);
  const content=await readFile((await download.path())!,'utf8');
  const archive=JSON.parse(content);
  expect(archive.version).toBe(2);
  expect(archive.theme).toBe('dark');
  expect(archive.databaseVersion).toBe(2);
  expect(archive.entries).toHaveLength(Object.keys(schemas).length);
  const destination=await browser.newContext({baseURL});
  try {
    const target=await destination.newPage();
    await target.goto('/settings');
    await target.locator('input[type=file]').setInputFiles(upload('data.json',content));
    await expect(target.getByText(archive.entries.length+' valid records in backup.')).toBeVisible();
    await target.getByRole('checkbox',{name:'Restore saved preferences and theme'}).check();
    target.once('dialog',dialog=>dialog.accept());
    await target.getByRole('button',{name:'Replace local records'}).click();
    await expect(target.getByText(archive.entries.length+' records restored.',{exact:false})).toBeVisible();
    for(const collection of order) {
      await target.goto('/'+collection+'/'+ids[collection]);
      await expect(target.getByRole('heading',{name:'Audit '+collection,exact:true})).toBeVisible();
    }
    await target.goto('/research/'+ids['research']);
    await expect(target.getByLabel('Product',{exact:true})).toHaveValue(ids['products']);
    await target.goto('/expenses/'+ids['expenses']);
    await expect(target.getByLabel('Order',{exact:true})).toHaveValue(ids['orders']);
    await expect(target.locator('html')).toHaveAttribute('data-theme','dark');
  } finally {await destination.close();}
});

test('duplicate spreadsheets and invalid backups leave the saved records intact',async({page})=>{
  await page.goto('/expenses');
  const csv='name,amount,currency\nAudit shipping,8,USD\n';
  for(let attempt=0;attempt<2;attempt++){
    await page.locator('input[type=file]').setInputFiles(upload('expenses.csv',csv,'text/csv'));
    await expect(page.getByRole('heading',{name:'Import preview'})).toBeVisible();
    await page.getByRole('button',{name:'Validate and import'}).click();
    await expect(page.getByRole('heading',{name:'Import preview'})).toHaveCount(0);
    await expect(page.getByRole('link',{name:'Audit shipping',exact:true})).toHaveCount(1);
  }
  await page.goto('/settings');
  await page.locator('input[type=file]').setInputFiles(upload('invalid.json','{"version":99,"entries":[]}'));
  await expect(page.getByText('Select a valid TradeLens version 1 or 2 backup.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Replace local records'})).toHaveCount(0);
  await page.goto('/expenses');
  await expect(page.getByRole('link',{name:'Audit shipping',exact:true})).toHaveCount(1);
});

test('failed write never shows success and preserves edits for retry',async({page})=>{
  await page.goto('/products/new');
  await page.getByLabel('Name',{exact:true}).fill('Retry item');
  await expect(page.getByText('Form draft saved on this device.')).toBeVisible();
  await page.evaluate(()=>{
    const original=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args:Parameters<typeof original>){
      if(args[1]==='readwrite' && Array.isArray(args[0]) && args[0].includes('entries')) {
        IDBDatabase.prototype.transaction=original;
        throw new DOMException('Test browser storage quota reached.','QuotaExceededError');
      }
      return original.apply(this,args);
    };
  });
  await page.getByRole('button',{name:'Save product',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('storage quota reached');
  await expect(page.getByText('Record saved.',{exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Retry item');
  await page.getByRole('button',{name:'Save product',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Retry item'})).toBeVisible();
});

test('second tab cannot silently replace a newer edit',async({page,context})=>{
  const id=await create(page,'products','Two editors');
  const other=await context.newPage();
  await other.goto('/products/'+id);
  await expect(other.getByLabel('Name',{exact:true})).toHaveValue('Two editors');
  await page.getByLabel('Name',{exact:true}).fill('First writer');
  await page.getByRole('button',{name:'Save product',exact:true}).click();
  await expect(page.getByText('Record saved.',{exact:true})).toBeVisible();
  await other.getByLabel('Name',{exact:true}).fill('Second writer');
  await other.getByRole('button',{name:'Save product',exact:true}).click();
  await expect(other.getByRole('alert')).toContainText('This record changed');
  await expect(other.getByLabel('Name',{exact:true})).toHaveValue('Second writer');
  await page.reload();
  await expect(page.getByRole('heading',{name:'First writer'})).toBeVisible();
});

test('calculator inputs and comparisons survive navigation and reload',async({page})=>{
  await create(page,'products','Compare saved choice');
  await page.goto('/product-comparison');
  await page.getByRole('checkbox',{name:'Compare saved choice'}).check();
  await expect(page.getByRole('columnheader',{name:'Compare saved choice'})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('columnheader',{name:'Compare saved choice'})).toBeVisible();
  await page.goto('/calculator');
  await page.getByLabel('Selling price',{exact:true}).fill('35');
  await page.getByLabel('Supplier cost',{exact:true}).fill('10');
  await expect(page.getByRole('status')).toHaveText('Analysis saved on this browser.');
  await page.reload();
  await expect(page.getByLabel('Selling price',{exact:true})).toHaveValue('35');
  await expect(page.getByLabel('Supplier cost',{exact:true})).toHaveValue('10');
});

test('same origin keeps records when production assets change',async({browser})=>{
  const previous=process.env.TRADELENS_PREVIOUS_BUILD;
  test.skip(!previous,'Set TRADELENS_PREVIOUS_BUILD to a previous production browser directory.');
  const context=await browser.newContext({baseURL,serviceWorkers:'block'});
  const mime:Record<string,string>={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};
  let usePrevious=true;
  const serve=async(route:import('@playwright/test').Route)=>{
    if(!usePrevious){await route.continue();return;}
    const file=new URL(route.request().url()).pathname;
    const asset=extname(file)?file:'index.html';
    await route.fulfill({path:join(previous!,asset),contentType:mime[extname(asset)]});
  };
  try {
    await context.route('**/*',serve);
    const page=await context.newPage();
    const id=await create(page,'products','Same origin update');
    usePrevious=false;
    await page.goto('/products/'+id);
    await expect(page.getByRole('heading',{name:'Same origin update'})).toBeVisible();
    await page.goto('/settings');
    await expect(page.getByRole('heading',{name:'Data management'})).toBeVisible();
  } finally {await context.close();}
});
