import { expect, test } from '@playwright/test';
import path from 'node:path';
import { readFile } from 'node:fs/promises';

test('guide leads to sample workbooks and imports stay in the demo workspace',async({page})=>{
  await page.goto('/');
  await expect(page).toHaveURL(/dashboard$/);
  await expect(page.getByRole('button',{name:'Workspace account'})).toHaveCount(0);
  await page.getByRole('link',{name:'User guide'}).click();
  await expect(page).toHaveURL(/\/guide$/);
  const guide=page.getByRole('main');
  await expect(guide.getByRole('heading',{name:'User Guide',exact:true})).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(guide.getByRole('heading',{name:'User Guide',exact:true})).toBeVisible();
  await expect(guide.getByRole('link',{name:'Download Inventory sample'})).toHaveAttribute('href','samples/demo-inventory.xlsx');
  await guide.getByRole('button',{name:'Glossary'}).click();
  await guide.getByRole('searchbox',{name:'Find a term'}).fill('MOQ');
  await expect(guide.getByText('Minimum order quantity required by a supplier.')).toBeVisible();
  await guide.getByRole('button',{name:'What you can do'}).click();
  await guide.getByRole('button',{name:'Enter demo mode'}).click();
  await expect(guide.getByText(/Demo mode is on/)).toBeVisible();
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
  await expect(page.getByRole('link',{name:'User guide'})).toBeVisible();
});

test('hunting sheet edits the product database and calculates in each selected currency',async({page})=>{
  await page.goto('/products/new');
  await page.getByLabel('Name',{exact:true}).fill('Existing hunting candidate');
  await page.getByLabel('Monthly sales',{exact:true}).fill('34');
  await page.getByRole('button',{name:'Save product',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Existing hunting candidate'})).toBeVisible();
  const productUrl=page.url();
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Hunting Sheet'}).click();
  const table=page.getByRole('region',{name:'Editable product table'});
  const row=table.locator('tbody tr').first();
  await row.getByRole('combobox',{name:'Currency'}).selectOption('GBP');
  await row.getByLabel('Source link',{exact:true}).fill('https://example.com/supplier');
  await row.getByLabel('eBay / listing link',{exact:true}).fill('https://example.com/listing');
  await row.getByLabel('Source price',{exact:true}).fill('3');
  await row.getByLabel('Sale price',{exact:true}).fill('15');
  await row.getByLabel('Marketplace fee (%)',{exact:true}).fill('10');
  await row.getByLabel('Ad rate (%)',{exact:true}).fill('5');
  await row.getByLabel('Notes',{exact:true}).fill('Check final shipping cost');
  await expect(table.getByText('£1.50',{exact:true})).toBeVisible();
  await expect(table.getByText('£9.75',{exact:true})).toBeVisible();
  await expect(table.getByText('325.00%',{exact:true})).toBeVisible();
  await table.getByRole('button',{name:'Save row',exact:true}).click();
  await expect(page.getByText('Product saved.',{exact:true})).toBeVisible();
  await page.reload();
  await expect(table.getByRole('combobox',{name:'Currency'})).toHaveValue('GBP');
  await expect(table.getByLabel('Notes',{exact:true})).toHaveValue('Check final shipping cost');
  await expect(table.getByText('£9.75',{exact:true})).toBeVisible();
  await table.getByRole('link',{name:'Open product'}).click();
  await expect(page).toHaveURL(productUrl);
  await expect(page.getByLabel('Monthly sales',{exact:true})).toHaveValue('34');
  await expect(page.getByLabel('Product link',{exact:true})).toHaveValue('https://example.com/listing');

  await page.goto('/hunting-sheet');
  await page.getByRole('button',{name:'Add row'}).click();
  await expect(table.getByLabel('Product name').first()).toBeFocused();
  await table.getByLabel('Product name').first().fill('New sheet candidate');
  await page.getByRole('button',{name:'Save changes'}).click();
  await expect(page.getByText('Product saved.',{exact:true})).toBeVisible();
  await page.goto('/products');
  await expect(page.getByRole('link',{name:'New sheet candidate',exact:true})).toBeVisible();

  await page.setViewportSize({width:390,height:844});
  await page.goto('/hunting-sheet');
  await expect(page.getByRole('heading',{name:'Hunting Sheet'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await table.evaluate(element=>element.scrollWidth)).toBeGreaterThan(390);
});

test('hunting sheet imports its Excel sample and exports a duplicate-safe workbook',async({page})=>{
  const filename='tradelens-hunting-sheet-sample.xlsx';
  await page.goto('/hunting-sheet');
  await page.getByRole('button',{name:'Export',exact:true}).click();
  await expect(page.getByRole('link',{name:'Download Excel sample'})).toHaveAttribute('href','samples/'+filename);
  const upload=page.getByLabel('Import Excel',{exact:true});
  await upload.setInputFiles(path.resolve('public/samples',filename));
  await expect(page.getByRole('heading',{name:'Excel import preview'})).toBeVisible();
  await expect(page.getByText(/3 valid rows · 0 with errors/)).toBeVisible();
  await page.getByRole('button',{name:'Import products'}).click();
  await expect(page.getByText('3 imported, 0 duplicates skipped.')).toBeVisible();
  await expect(page.getByText('£9.75',{exact:true})).toBeVisible();
  await expect(page.getByText('325.00%',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Product name',{exact:true})).toHaveCount(3);
  await page.getByRole('searchbox',{name:'Find products'}).fill('Travel pouch');
  await page.getByRole('button',{name:'Export',exact:true}).click();
  const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download export'}).click()]);
  expect(file.suggestedFilename()).toBe('tradelens-hunting-sheet.xlsx');
  await upload.setInputFiles({
    name:file.suggestedFilename(),
    mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:await readFile((await file.path())!),
  });
  await expect(page.getByText(/1 valid row · 0 with errors/)).toBeVisible();
  await page.getByRole('button',{name:'Import products'}).click();
  await expect(page.getByText('No records added. 1 duplicates skipped.')).toBeVisible();
  await page.getByRole('searchbox',{name:'Find products'}).fill('');
  await expect(page.getByLabel('Product name',{exact:true})).toHaveCount(3);
});
