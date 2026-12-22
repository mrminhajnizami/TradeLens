import { test, expect, chromium, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeSheet } from '../src/app/sheet-config';
import { validatedProduct } from './reliability-fixtures';

const baseURL='http://localhost:'+(process.env.TRADELENS_PORT??'3000');
const exact=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const count=(page:Page)=>page.locator('.kpi-card').filter({hasText:'Products Hunted'}).locator('strong');

async function storedRecordCount(page:Page) {
  return page.evaluate(()=>new Promise<number>((resolve,reject)=>{
    const open=indexedDB.open('tradelens');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const database=open.result, request=database.transaction('entries').objectStore('entries').count();
      request.onsuccess=()=>{database.close();resolve(request.result);};
      request.onerror=()=>{database.close();reject(request.error);};
    };
  }));
}

test('draft writes recover from a closing connection and a version upgrade in another tab',async({page,context})=>{
  await page.goto('/products/new');
  await expect(page.getByLabel('Name',{exact:true})).toBeVisible();
  await page.evaluate(()=>{
    const original=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args:Parameters<typeof original>){
      if(args[0]==='prefs'&&args[1]==='readwrite'){
        IDBDatabase.prototype.transaction=original;
        this.close();
        document.body.dataset['closedConnection']='true';
      }
      return original.apply(this,args);
    };
  });
  await page.getByLabel('Name',{exact:true}).fill('Recovered closing connection draft');
  await expect(page.locator('body')).toHaveAttribute('data-closed-connection','true');
  await expect(page.getByText('Form draft saved on this device.')).toBeVisible();
  const second=await context.newPage();
  await second.goto('/hunting-sheet');
  await expect(second.getByRole('heading',{name:'Hunting Sheet',exact:true})).toBeVisible();
  await second.evaluate(()=>new Promise<void>((resolve,reject)=>{
    const request=indexedDB.open('tradelens',3);
    request.onupgradeneeded=()=>request.result.createObjectStore('future-test-store');
    request.onsuccess=()=>{request.result.close();resolve();};
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('The previous tab failed to release its connection.'));
  }));
  await page.getByLabel('Name',{exact:true}).fill('Recovered after database upgrade');
  await expect(page.getByText('Form draft saved on this device.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Recovered after database upgrade');
  await exact(page,'Save product').click();
  await expect(page.getByRole('heading',{name:'Recovered after database upgrade',exact:true})).toBeVisible();
  await second.goto('/dashboard');
  await expect(second.getByRole('link',{name:'Recovered after database upgrade',exact:true})).toBeVisible();
});

test('recoverable sheet and editor drafts survive offline reloads',async({page,context})=>{
  test.skip(!process.env.TRADELENS_PRODUCTION,'Production service worker required.');
  await page.goto('/hunting-sheet');
  await expect(page.getByRole('heading',{name:'Hunting Sheet',exact:true})).toBeVisible();
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  await page.waitForFunction(async()=>Boolean(await caches.match('/index.html')));
  expect((await page.reload())?.fromServiceWorker()).toBe(true);
  await context.setOffline(true);
  await exact(page,'Add row').click();
  await page.getByLabel('Product name',{exact:true}).fill('Offline sheet draft');
  await page.reload();
  await expect(page.getByLabel('Product name',{exact:true})).toHaveValue('Offline sheet draft');
  await page.goto('/products/new');
  await page.getByLabel('Name',{exact:true}).fill('Offline form draft');
  await page.reload();
  await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Offline form draft');
  await exact(page,'Save product').click();
  await expect(page.getByRole('heading',{name:'Offline form draft',exact:true})).toBeVisible();
});

test('review and remove orphan records while preserving the 9 live products, across tabs and browser restart',async()=>{
  test.setTimeout(70_000);
  const folder=await mkdtemp(join(tmpdir(),'tradelens-deletion-'));
  const open=()=>chromium.launchPersistentContext(folder,{baseURL,executablePath:process.env.TRADELENS_CHROMIUM,args:['--no-sandbox']});
  let profile=await open();
  try {
    const page=profile.pages()[0];
    await page.goto('/dashboard');
    await expect(count(page)).toHaveText('0');
    const sheets=[makeSheet('pakistan','pk-live','Pakistan fixture'),makeSheet('ebay','delete-fixture','Remove this fixture')];
    await page.evaluate(({sheets,validated})=>new Promise<void>((resolve,reject)=>{
      const open=indexedDB.open('tradelens');
      open.onsuccess=()=>{
        const database=open.result, now=new Date().toISOString();
        const tx=database.transaction(['entries','prefs'],'readwrite');
        tx.objectStore('prefs').put({huntingSheets:sheets},'settings');
        for(const [id,market,label,total] of [
          ['pk-live','Pakistan','Pakistan fixture',6],['main','USA','eBay fixture',3],['old-deleted','UK','Orphan fixture',55],
        ] as const)for(let index=1;index<=total;index++){
          const verified=index===1&&id==='pk-live';
          tx.objectStore('entries').add({id:crypto.randomUUID(),collection:'products',created:now,updated:now,
            values:{...(verified?validated:{}),name:label+' '+index,huntingSheetId:id,market,status:verified?'Approved':'Draft'}});
        }
        tx.oncomplete=()=>{database.close();resolve();};
        tx.onabort=()=>reject(tx.error);
      };
      open.onerror=()=>reject(open.error);
    }),{sheets,validated:validatedProduct});
    await page.reload();
    const dashboard=await profile.newPage();
    await dashboard.goto('/dashboard');
    await expect(count(dashboard)).toHaveText('9');
    await expect(dashboard.locator('.kpi-card').filter({hasText:'Approved Products'}).locator('strong')).toHaveText('1');
    await expect(dashboard.locator('canvas[aria-label*="Pakistan 6"]')).toHaveAttribute('aria-label',/USA 3/);
    await expect(dashboard.getByLabel('Filter by market').getByRole('option',{name:'UK',exact:true})).toHaveCount(0);
    expect(await storedRecordCount(page)).toBe(64);

    await page.goto('/products');
    await expect(page.getByText('9 results',{exact:true})).toBeVisible();
    await page.getByRole('searchbox',{name:'Search records'}).fill('Orphan fixture');
    await expect(page.getByText('0 results',{exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByText('9 results',{exact:true})).toBeVisible();
    expect(await storedRecordCount(page)).toBe(64);

    await page.goto('/hunting-sheet');
    await page.getByText('Sheet tools',{exact:true}).click();
    await exact(page,'Review orphaned records…').click();
    await page.getByText('Review all 55 record names',{exact:true}).click();
    await expect(page.getByText('Orphan fixture 55',{exact:false})).toBeVisible();
    page.once('dialog',dialog=>dialog.dismiss());
    await exact(page,'Permanently delete 55 records…').click();
    expect(await storedRecordCount(page)).toBe(64);
    page.once('dialog',dialog=>dialog.accept());
    await exact(page,'Permanently delete 55 records…').click();
    await expect(page.getByText('55 orphaned records deleted.',{exact:true})).toBeVisible();
    expect(await storedRecordCount(page)).toBe(9);

    await page.getByLabel('Current sheet').selectOption({label:'Remove this fixture'});
    await exact(page,'Add row').click();
    await page.getByLabel('Product name',{exact:true}).fill('Delete only this product');
    await exact(page,'Save changes').click();
    await expect(count(dashboard)).toHaveText('10');
    await dashboard.getByRole('combobox',{name:'Hunting sheet',exact:true}).selectOption({label:'Remove this fixture'});
    await expect(count(dashboard)).toHaveText('1');
    await page.getByText('Sheet tools',{exact:true}).click();
    await exact(page,'Delete sheet…').click();
    page.once('dialog',dialog=>dialog.accept());
    await exact(page,'Delete sheet and records…').click();
    await expect(count(dashboard)).toHaveText('9');
    await expect(dashboard.getByRole('link',{name:'Delete only this product',exact:true})).toHaveCount(0);
    await dashboard.reload();
    await expect(count(dashboard)).toHaveText('9');
    await profile.close();
    profile=await open();
    const reopened=profile.pages()[0];
    await reopened.goto('/dashboard');
    await expect(count(reopened)).toHaveText('9');
    await reopened.goto('/products');
    await expect(reopened.getByText('9 results',{exact:true})).toBeVisible();
    expect(await storedRecordCount(reopened)).toBe(9);
  } finally {
    await profile.close();
    await rm(folder,{recursive:true,force:true});
  }
});

test('legacy eBay sheets show shipping controls and incomplete costs cannot approve a draft',async({page})=>{
  await page.goto('/hunting-sheet');
  const headers=page.getByRole('region',{name:'Editable product table'});
  for(const title of ['Supplier shipping','Customer shipping revenue','Fulfillment cost','Total landed cost']){
    await expect(headers.getByRole('columnheader',{name:title,exact:true})).toBeVisible();
  }
  await exact(page,'Add row').click();
  await headers.getByLabel('Product name',{exact:true}).fill('Shipping validation fixture');
  await headers.getByLabel('Source price',{exact:true}).fill('10');
  await headers.getByLabel('Sale price',{exact:true}).fill('20');
  await headers.getByLabel('Supplier shipping',{exact:true}).fill('3');
  await headers.getByLabel('Customer shipping revenue',{exact:true}).fill('5');
  await headers.getByLabel('Fulfillment cost',{exact:true}).fill('4');
  await expect(headers.getByRole('cell',{name:'$13.00',exact:true})).toBeVisible();
  await expect(headers.getByRole('cell',{name:'$8.00',exact:true})).toBeVisible();
  await exact(page,'Save changes').click();
  await expect(page.getByLabel('Select Shipping validation fixture')).toBeVisible();
  await exact(page,'More row actions').click();
  page.once('dialog',dialog=>dialog.accept());
  await exact(page,'Approve product').click();
  await expect(page.getByText(/Approval on hold.*Marketplace fees/)).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.locator('.kpi-card').filter({hasText:'Approved Products'}).locator('strong')).toHaveText('0');
});
