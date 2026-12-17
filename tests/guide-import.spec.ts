import { expect, test } from '@playwright/test';
import path from 'node:path';

test('guide leads to sample workbooks and imports stay in the demo workspace',async({page})=>{
  await page.goto('/');
  await expect(page).toHaveURL(/dashboard$/);
  await expect(page.getByRole('button',{name:'Workspace account'})).toHaveCount(0);
  await page.getByRole('button',{name:'User guide'}).click();
  const guide=page.getByRole('dialog',{name:'User guide'});
  await expect(guide).toBeVisible();
  await expect(guide.getByRole('link',{name:'Download Inventory sample'})).toHaveAttribute('href','samples/demo-inventory.xlsx');
  await guide.getByRole('button',{name:'Glossary'}).click();
  await guide.getByRole('searchbox',{name:'Find a term'}).fill('MOQ');
  await expect(guide.getByText('Minimum order quantity required by a supplier.')).toBeVisible();
  await guide.getByRole('button',{name:'What you can do'}).click();
  await guide.getByRole('button',{name:'Enter demo mode'}).click();
  await expect(guide.getByText(/Demo mode is on/)).toBeVisible();
  await guide.getByRole('button',{name:'Close',exact:true}).click();
  for(const [route,filename,count] of [
    ['inventory','demo-inventory.xlsx',3], ['movements','demo-stock-movements.xlsx',4],
    ['orders','demo-orders.xlsx',4], ['expenses','demo-expenses.xlsx',4],
  ] as const){
    await page.goto('/'+route);
    await page.locator('input[type=file]').setInputFiles(path.resolve('public/samples',filename));
    await expect(page.getByText(filename,{exact:false})).toBeVisible();
    await page.getByRole('button',{name:'Validate and import'}).click();
    await expect(page.getByText(count+' imported, 0 duplicates skipped.')).toBeVisible();
  }
  await page.goto('/inventory');
  const pouch=page.getByRole('row').filter({hasText:'Demo · Travel pouch'});
  await expect(pouch.getByRole('cell',{name:'21',exact:true})).toBeVisible();
  await expect(pouch.getByRole('cell',{name:'3',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Exit demo'}).click();
  await expect(page.getByRole('link',{name:'Demo · Travel pouch',exact:true})).toHaveCount(0);
});

test('market comparison aligns controls on desktop and stays within the mobile viewport',async({page})=>{
  await page.setViewportSize({width:1400,height:900});
  await page.goto('/market-comparison');
  const toolbar=page.locator('.comparison-toolbar');
  const controls=toolbar.locator('select,input[type=search],.comparison-differences');
  await expect(controls).toHaveCount(4);
  const bottoms=await controls.evaluateAll(elements=>elements.map(element=>element.getBoundingClientRect().bottom));
  expect(Math.max(...bottoms)-Math.min(...bottoms)).toBeLessThan(2);
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole('button',{name:'User guide'})).toBeVisible();
});
