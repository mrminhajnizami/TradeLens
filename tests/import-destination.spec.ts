import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { utils, write } from 'xlsx';

const field=(page:Page,name:string)=>page.getByLabel(name,{exact:true});
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const csv=(contents:string)=>({name:'sample.csv',mimeType:'text/csv',buffer:Buffer.from(contents)});
function excel(tabs:Record<string,(string|number)[][]>){
  const book=utils.book_new();
  for(const [name,rows] of Object.entries(tabs))utils.book_append_sheet(book,utils.aoa_to_sheet(rows),name);
  return {name:'products.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:write(book,{type:'buffer',bookType:'xlsx'})};
}

test('maps 35 product statuses in bulk, creates an independent sheet and skips repeat rows',async({page})=>{
  await page.goto('/hunting-sheet');
  const upload=field(page,'Import Excel'), sheet=field(page,'Current sheet');
  const data=excel({Products:[
    ['Product ID','Product name','Research status','Source link','Forecast'],
    ...Array.from({length:35},(_,index)=>[
      'REF-'+(index+1),'Selection '+(index+1),index<30?(index%2?' IN   REVIEW ':'In Review'):' needs   MORE information ',
      'https://example.com/source/'+(index+1),index+0.5,
    ]),
  ]});
  await upload.setInputFiles(csv('Product ID,Product name\nSTART,Original record\n'));
  await button(page,'Import products').click();
  await expect(field(page,'Product name')).toHaveValue('Original record');

  await upload.setInputFiles(data);
  await field(page,'Import destination').selectOption('new');
  await field(page,'New sheet name').fill('Research Import 35');
  await field(page,'New sheet template').selectOption('shopify');
  await field(page,'New sheet marketplace').selectOption('Shopify');
  await field(page,'New sheet target country').selectOption('Canada');
  await field(page,'New sheet currency').selectOption('CAD');
  await expect(page.getByLabel('Import validation totals')).toContainText('35 total rows · 5 valid · 30 invalid');
  await expect(page.getByText(/Research status · “In Review” · 30 rows/)).toBeVisible();
  await field(page,'Map value In Review for Research status').selectOption('value:Researching');
  await expect(page.getByLabel('Import validation totals')).toContainText('35 total rows · 35 valid · 0 invalid');
  await expect(page.getByText('30 non-blocking warnings')).toBeVisible();
  await page.getByText('Change mappings and create fields',{exact:true}).click();
  const forecast=page.locator('.inline-actions').filter({has:field(page,'Map Forecast')});
  await field(page,'Custom field type for Forecast').selectOption('percentage');
  await forecast.getByRole('button',{name:'Use custom field',exact:true}).click();
  await expect(sheet.getByRole('option',{name:'Research Import 35'})).toHaveCount(0);

  const other=await page.context().newPage();
  await other.goto('/hunting-sheet');
  await expect(field(other,'Product name')).toHaveValue('Original record');
  await expect(field(other,'Current sheet').getByRole('option',{name:'Research Import 35'})).toHaveCount(0);
  await other.close();
  await button(page,'Import products').click();
  await expect(sheet.locator('option:checked')).toHaveText('Research Import 35');
  await expect(field(page,'Product name').first()).toHaveValue('Selection 1');
  await expect(field(page,'Currency').first()).toHaveValue('CAD');
  await expect(field(page,'Original Research status').first()).toHaveValue('In Review');
  await page.reload();
  await expect(sheet.locator('option:checked')).toHaveText('Research Import 35');
  await expect(field(page,'Product name').first()).toHaveValue('Selection 1');
  await field(page,'Find products').fill('Selection 35');
  await expect(field(page,'Product name')).toHaveValue('Selection 35');
  await field(page,'Find products').fill('');

  await sheet.selectOption({label:'eBay Product Hunting'});
  await expect(field(page,'Product name')).toHaveCount(1);
  await expect(field(page,'Product name')).toHaveValue('Original record');
  await upload.setInputFiles(data);
  await field(page,'Existing destination sheet').selectOption({label:'Research Import 35'});
  await field(page,'Map value In Review for Research status').selectOption('value:Researching');
  await expect(page.getByLabel('Import record counts')).toContainText('35 duplicates found');
  await button(page,'Import products').click();
  await expect(page.getByText('No records added. 35 duplicates skipped.',{exact:true})).toBeVisible();

  await upload.setInputFiles(csv('Product ID,Sale price\nREF-35,49.95\n'));
  await field(page,'Existing destination sheet').selectOption({label:'Research Import 35'});
  await field(page,'Import mode').selectOption('merge');
  await field(page,'Match records by').selectOption({label:'Product ID'});
  await expect(page.getByLabel('Import record counts')).toContainText('1 to update');
  await button(page,'Import products').click();
  await expect(page.getByText('1 updated, 0 duplicates skipped.',{exact:true})).toBeVisible();
  await field(page,'Find products').fill('Selection 35');
  await expect(field(page,'Sale price')).toHaveValue('49.95');
});

test('downloads a backup before replacement and creates only selected worksheets',async({page})=>{
  await page.goto('/hunting-sheet');
  const upload=field(page,'Import Excel');
  await upload.setInputFiles(csv('Product name\nExisting before backup\n'));
  await button(page,'Import products').click();
  await expect(field(page,'Product name')).toHaveValue('Existing before backup');
  await upload.setInputFiles(csv('Product name\nReplacement product\n'));
  await field(page,'Import mode').selectOption('replace');
  const [backup]=await Promise.all([page.waitForEvent('download'),button(page,'Download workspace backup').click()]);
  const saved=JSON.parse(await readFile((await backup.path())!,'utf8'));
  expect(saved.entries.some((row:{values:{name:string}})=>row.values.name==='Existing before backup')).toBeTruthy();
  page.once('dialog',dialog=>dialog.dismiss());
  await button(page,'Import products').click();
  await button(page,'Cancel import').click();
  await expect(field(page,'Product name')).toHaveValue('Existing before backup');

  await upload.setInputFiles(excel({
    'First worksheet':[['Product name','Research status'],['Worksheet A product','Needs Review']],
    'Second worksheet':[['Product name','Research status'],['Worksheet B product','needs review']],
    'Leave out':[['Product name'],['Unselected product']],
  }));
  await page.getByText('Import worksheets into separate sheets',{exact:true}).click();
  await page.getByRole('checkbox',{name:'First worksheet',exact:true}).check();
  await page.getByRole('checkbox',{name:'Second worksheet',exact:true}).check();
  await expect(button(page,'Import selected worksheets')).toBeDisabled();
  await field(page,'Map value Needs Review for Research status').selectOption('default');
  await button(page,'Import selected worksheets').click();
  const sheet=field(page,'Current sheet');
  await expect(sheet.locator('option:checked')).toHaveText('First worksheet');
  await expect(field(page,'Product name')).toHaveValue('Worksheet A product');
  await sheet.selectOption({label:'Second worksheet'});
  await expect(field(page,'Product name')).toHaveValue('Worksheet B product');
  await expect(sheet.getByRole('option',{name:'Leave out'})).toHaveCount(0);
  await sheet.selectOption({label:'eBay Product Hunting'});
  await expect(field(page,'Product name')).toHaveValue('Existing before backup');
});

test('keeps the import controls usable on a narrow screen and preserves unsupported text without approval',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/hunting-sheet');
  await button(page,'Change theme').click();
  await button(page,'Dark').click();
  const upload=field(page,'Import Excel');
  await upload.setInputFiles(csv('Product name,Research status\nKeep original,Ready to list\nSkip optional,Vendor hold\n'));
  await field(page,'Map value Ready to list for Research status').selectOption('preserve');
  await field(page,'Map value Vendor hold for Research status').selectOption('skip');
  await expect(page.getByLabel('Import validation totals')).toContainText('2 total rows · 2 valid · 0 invalid');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await button(page,'Import products').click();
  await expect(field(page,'Original Research status').first()).toHaveValue('Ready to list');
  await expect(field(page,'Original Research status').last()).toHaveValue('');
  await page.goto('/dashboard');
  await expect(page.locator('.kpi-card').filter({hasText:'Approved Products'}).locator('strong')).toHaveText('0');
});
