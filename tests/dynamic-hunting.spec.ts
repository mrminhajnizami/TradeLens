import { expect, test } from '@playwright/test';
import { utils, write } from 'xlsx';

function fixture(kind:'xlsx'|'xls'){
  const book=utils.book_new();
  utils.book_append_sheet(book,utils.aoa_to_sheet([['Summary'],['Notes only']]),'Instructions');
  const rows=utils.aoa_to_sheet([
    ['December product review'],
    ['PRODUCT_NAME','SOURCE LINK','EBAY LINK','COST_PRICE','SELLING PRICE','EBAY FEE','AD RATE','PROFIT','ROI','REMARKS'],
    ['Fixture pouch','Supplier page','Listing page','£3.00',15,1.5,.05,9.25,300,'GBP example'],
    ['Broken source','invalid url','https://example.com/listing',5,12,1,.1,0,0,'Fix this row'],
  ]);
  rows['B3'].l={Target:'https://example.com/supplier'};
  rows['C3'].l={Target:'https://example.com/listing'};
  rows['G3'].z='0%';
  utils.book_append_sheet(book,rows,'December');
  return {name:'supplier.'+kind,mimeType:'application/octet-stream',buffer:write(book,{type:'buffer',bookType:kind==='xls'?'biff8':'xlsx'})};
}

test('detects alternate headers, preserves hyperlinks, and imports valid rows from a mixed workbook',async({page})=>{
  await page.goto('/hunting-sheet');
  await page.getByLabel('Import Excel',{exact:true}).setInputFiles(fixture('xlsx'));
  await page.getByLabel('Worksheet',{exact:true}).selectOption({label:'December'});
  await expect(page.getByLabel('Header row',{exact:true})).toHaveValue('2');
  await expect(page.getByText('PRODUCT_NAME →',{exact:false})).toBeVisible();
  const grid=page.getByRole('region',{name:'Editable product table'});
  await expect(grid.getByText('1.5 (choose unit)',{exact:true})).toBeVisible();
  await expect(grid.getByText('Fixture pouch',{exact:true})).toBeVisible();
  await page.getByLabel('Marketplace fee format',{exact:true}).selectOption('amount');
  await expect(grid.getByText('£9.75',{exact:true})).toBeVisible();
  await expect(page.getByText('1 valid row · 1 with errors')).toBeVisible();
  await expect(page.getByText(/different profit or ROI/)).toBeVisible();
  await page.getByRole('button',{name:'Import valid rows',exact:true}).click();
  await expect(page.getByText(/1 imported, 0 duplicates skipped. 1 invalid rows skipped./)).toBeVisible();
  const link=page.getByRole('link',{name:'Open Source',exact:true});
  await expect(link).toHaveAttribute('href','https://example.com/supplier');
  await expect(link).toHaveAttribute('target','_blank');
  await expect(page.getByText('£9.75',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Ad rate (%)',{exact:true})).toHaveValue('5');
  await expect(page.getByLabel('Product name',{exact:true})).toHaveValue('Fixture pouch');
});

test('accepts legacy XLS and CSV with product-name aliases',async({page})=>{
  await page.goto('/hunting-sheet');
  const upload=page.getByLabel('Import Excel',{exact:true});
  await upload.setInputFiles(fixture('xls'));
  await expect(page.getByLabel('Worksheet',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel import'}).click();
  await upload.setInputFiles({name:'products.csv',mimeType:'text/csv',buffer:Buffer.from('NAME,COST PRICE,SALE PRICE,NOTE\nCSV product,4,10,For research\n')});
  await expect(page.getByText('1 valid row · 0 with errors')).toBeVisible();
  await page.getByRole('button',{name:'Import products'}).click();
  await expect(page.getByLabel('Product name',{exact:true})).toHaveValue('CSV product');
});

test('named Shopify sheets, defaults, and custom layouts persist without rewriting saved rows',async({page,browser,baseURL})=>{
  await page.goto('/hunting-sheet');
  await page.getByRole('button',{name:'New sheet',exact:true}).click();
  await page.getByLabel('Sheet name',{exact:true}).fill('Shopify Pakistan Research');
  await page.getByLabel('Template',{exact:true}).selectOption('shopify');
  await page.getByRole('button',{name:'Create sheet',exact:true}).click();
  await expect(page.getByLabel('Current sheet',{exact:true}).locator('option:checked')).toHaveText('Shopify Pakistan Research');
  await page.getByText('Sheet tools',{exact:true}).click();
  await page.getByRole('button',{name:'Sheet defaults',exact:true}).click();
  const defaults=page.getByRole('region',{name:'Sheet defaults'});
  await defaults.getByLabel('Field',{exact:true}).selectOption('currency');
  await defaults.getByLabel('Default value',{exact:true}).selectOption('PKR');
  await defaults.getByRole('button',{name:'Save default'}).click();
  await expect(page.getByText('Default saved for future entries.')).toBeVisible();
  await page.getByRole('button',{name:'Add row',exact:true}).click();
  await expect(page.getByLabel('Product name',{exact:true})).toBeFocused();
  await expect(page.getByLabel('Currency',{exact:true})).toHaveValue('PKR');
  await page.getByLabel('Product name',{exact:true}).fill('Pakistani Shopify product');
  await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await expect(page.getByText('Product saved.',{exact:true})).toBeVisible();
  await defaults.getByLabel('Default value',{exact:true}).selectOption('USD');
  await defaults.getByRole('button',{name:'Save default'}).click();
  await expect(page.getByText('Default saved for future entries.')).toBeVisible();
  await expect(page.getByLabel('Currency',{exact:true})).toHaveValue('PKR');

  await page.reload();
  await expect(page.getByLabel('Current sheet',{exact:true}).locator('option:checked')).toHaveText('Shopify Pakistan Research');
  await expect(page.getByLabel('Shopify product link',{exact:true})).toBeVisible();
  await page.getByText('Sheet tools',{exact:true}).click();
  await page.getByRole('button',{name:'Manage columns',exact:true}).click();
  await page.getByLabel('Custom column label').fill('Batch reference');
  await page.getByRole('button',{name:'Add field',exact:true}).click();
  await page.getByRole('button',{name:'Save layout',exact:true}).click();
  await expect(page.getByLabel('Batch reference',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Batch reference',{exact:true})).toBeVisible();
  await expect(page.getByLabel('Currency',{exact:true})).toHaveValue('PKR');
  await page.getByRole('checkbox',{name:'Select Pakistani Shopify product',exact:true}).check();
  await page.getByText('Sheet tools',{exact:true}).click();
  await page.getByRole('button',{name:'Bulk edit',exact:true}).click();
  await page.getByLabel('Bulk field',{exact:true}).selectOption({label:'Batch reference'});
  await page.getByLabel('Bulk value',{exact:true}).fill('PK-01');
  await page.getByRole('button',{name:'Review changes for 1 records'}).click();
  await expect(page.getByLabel('Batch reference',{exact:true})).toHaveValue('PK-01');
  await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await expect(page.getByText('Product saved.',{exact:true})).toBeVisible();
  await page.getByLabel('Current sheet',{exact:true}).selectOption('main');
  await expect(page.getByRole('columnheader',{name:'eBay / listing link',exact:true})).toBeVisible();
  await expect(page.getByLabel('Product name',{exact:true})).toHaveCount(0);
  await page.goto('/settings');
  const [archive]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download JSON backup'}).click()]);
  const context=await browser.newContext({baseURL});
  try {
    const restored=await context.newPage();
    await restored.goto('/settings');
    await restored.locator('input[type=file]').setInputFiles((await archive.path())!);
    await expect(restored.getByText('1 valid records in backup.')).toBeVisible();
    await restored.getByRole('checkbox',{name:'Restore saved preferences and theme'}).check();
    restored.once('dialog',dialog=>dialog.accept());
    await restored.getByRole('button',{name:'Merge records'}).click();
    await expect(restored.getByText(/1 records restored/)).toBeVisible();
    await restored.goto('/hunting-sheet');
    await restored.getByLabel('Current sheet',{exact:true}).selectOption({label:'Shopify Pakistan Research'});
    await expect(restored.getByLabel('Batch reference',{exact:true})).toHaveValue('PK-01');
    await restored.getByRole('button',{name:'Add row',exact:true}).click();
    await expect(restored.getByLabel('Currency',{exact:true}).first()).toHaveValue('USD');
  } finally {await context.close();}
});

test('sheet settings survive a full browser process restart',async({baseURL})=>{
  const {chromium}=await import('@playwright/test');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const profile=await mkdtemp(join(tmpdir(),'tradelens-sheet-profile-'));
  const launch=()=>chromium.launchPersistentContext(profile,{baseURL,executablePath:process.env.TRADELENS_CHROMIUM,args:['--no-sandbox']});
  try{
    const first=await launch();
    try {
      const page=first.pages()[0];
      await page.goto('/hunting-sheet');
      await page.getByRole('button',{name:'New sheet',exact:true}).click();
      await page.getByLabel('Sheet name',{exact:true}).fill('Saved across browser restart');
      await page.getByLabel('Template',{exact:true}).selectOption('blank');
      await page.getByRole('button',{name:'Create sheet',exact:true}).click();
      await expect(page.getByLabel('Current sheet',{exact:true}).locator('option:checked')).toHaveText('Saved across browser restart');
      await page.getByText('Sheet tools',{exact:true}).click();
      await page.getByRole('button',{name:'Manage columns',exact:true}).click();
      await page.getByLabel('Custom column label',{exact:true}).fill('Local code');
      await page.getByRole('button',{name:'Add field',exact:true}).click();
      await page.getByRole('button',{name:'Save layout',exact:true}).click();
      await expect(page.getByRole('columnheader',{name:'Local code',exact:true})).toBeVisible();
    } finally {await first.close();}
    const second=await launch();
    try {
      const page=second.pages()[0];
      await page.goto('/hunting-sheet');
      await expect(page.getByLabel('Current sheet',{exact:true}).locator('option:checked')).toHaveText('Saved across browser restart');
      await expect(page.getByRole('columnheader',{name:'Local code',exact:true})).toBeVisible();
    } finally {await second.close();}
  } finally {await rm(profile,{recursive:true,force:true});}
});

test('imports link-column titles and skips prefilled calculator rows',async({page})=>{
  const book=utils.book_new();
  const sheet=utils.aoa_to_sheet([
    ['Ali Express Link','Ali Express Price','ebay link','ebay price','listed price','Price with Delivery','Final Price After Tax','Ad Rate %','Ad Charges','ebay fee','PROFIT','Margin Percentage'],
    ['A synthetic source product title that is longer than eighty characters for testing the full title storage',14,'Listing',7.99,7.99,17.02,18.722,6,.52734,1.780185,-19.039525,-238.2919274],
    [null,null,null,null,null,3.02,3.322,6,0,.33,-3.652,'#DIV/0!'],
  ]);
  sheet['C2'].l={Target:'https://example.com/listing'};
  sheet['E2'].f='D2';
  sheet['J2'].f='(E2*13.5%)+((E2*13.5%)*10%)+0.33+(E2*3%+((E2*3%)*10%))';
  for(const key of ['F3','G3','I3','J3','K3'])sheet[key].f='0+0';
  utils.book_append_sheet(book,sheet,'Ali express AU');
  await page.goto('/hunting-sheet');
  await page.getByLabel('Import Excel',{exact:true}).setInputFiles({
    name:'link-titles.xlsx',mimeType:'application/octet-stream',buffer:write(book,{bookType:'xlsx',type:'buffer'}),
  });
  await expect(page.getByRole('checkbox',{name:'Fill missing product names from link text or item URLs'})).toBeChecked();
  await expect(page.getByLabel('Import currency',{exact:true})).toHaveValue('AUD');
  const preview=page.getByRole('region',{name:'Editable product table'});
  await expect(preview.getByText(/^A synthetic source product title/)).toBeVisible();
  await expect(preview.getByText(/13\.04/)).toBeVisible();
  await expect(preview.getByText('Ready to import',{exact:true})).toHaveCount(1);
  await expect(page.getByText('1 valid row · 0 with errors')).toBeVisible();
  await expect(page.getByText(/different profit or ROI estimate/)).toContainText(/19\.04 in the workbook.*13\.04 in TradeLens/);
  await page.getByRole('button',{name:'Import products'}).click();
  await expect(page.getByText('1 imported, 0 duplicates skipped.')).toBeVisible();
  await expect(page.getByLabel('Product name',{exact:true})).toHaveValue(/^A synthetic source product title/);
  await expect(page.getByLabel('Source link',{exact:true})).toHaveValue('');
  await expect(page.getByLabel('eBay / listing link',{exact:true})).toHaveValue('https://example.com/listing');
  await expect(page.getByLabel('Currency',{exact:true})).toHaveValue('AUD');
});
