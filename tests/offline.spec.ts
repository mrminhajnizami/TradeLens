import { test, expect } from '@playwright/test';

test('production workspace can create and reload a record while offline',async({page,context})=>{
  const manifest=await page.request.get('/ngsw.json');
  expect(manifest.headers()['content-type']).toContain('application/json');
  await page.goto('/dashboard');
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null,{},{timeout:15000});
  await page.waitForFunction(async()=>Boolean(await caches.match('/index.html')),{},{timeout:15000});
  const controlled=await page.reload();
  expect(controlled?.fromServiceWorker()).toBe(true);
  await context.setOffline(true);
  await page.goto('/products/new');
  await page.getByLabel('Name',{exact:true}).fill('Offline test product');
  await page.getByRole('button',{name:'Save product',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Offline test product',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:'Offline test product',exact:true})).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('link',{name:'Offline test product',exact:true})).toBeVisible();
});
