import { expect, test } from '@playwright/test';
import { utils, write } from 'xlsx';

test('filters dashboard totals and products by sheet, and safely removes a sheet',async({page})=>{
  const book=utils.book_new();
  const columns=['PRODUCT NAME','SOURCE PRICE','SALE PRICE'];
  for(const [name,count] of [['eBay USA One',20],['eBay USA Two',3]] as const){
    utils.book_append_sheet(book,utils.aoa_to_sheet([columns,...Array.from({length:count},(_,index)=>[name+' product '+(index+1),count===20?4:6,13])]),name);
  }
  await page.goto('/hunting-sheet');
  await page.getByLabel('Import Excel',{exact:true}).setInputFiles({
    name:'dashboard-sheets.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:write(book,{type:'buffer',bookType:'xlsx'}),
  });
  await page.getByText('Import worksheets into separate sheets',{exact:true}).click();
  await page.getByRole('button',{name:'Select all worksheets'}).click();
  await page.getByRole('button',{name:'Import selected worksheets'}).click();
  await expect(page.getByLabel('Current sheet').locator('option')).toHaveCount(3);

  await page.getByRole('link',{name:'Dashboard',exact:true}).click();
  const filter=page.getByRole('combobox',{name:'Hunting sheet',exact:true});
  const hunted=page.locator('.kpi-card').filter({has:page.getByRole('heading',{name:'Products Hunted',exact:true})}).locator('strong');
  const average=page.locator('.kpi-card').filter({hasText:'Estimated Average Margin'}).locator('strong');
  const recent=page.getByRole('table').filter({has:page.getByRole('columnheader',{name:'Selling Price'})});
  await expect(hunted).toHaveText('23');
  await filter.selectOption({label:'eBay USA One'});
  await expect(hunted).toHaveText('20');
  await expect(average).toHaveText('69.2%');
  await expect(recent.getByRole('link',{name:/eBay USA One product/})).toHaveCount(5);
  await expect(recent.getByRole('link',{name:/eBay USA Two product/})).toHaveCount(0);
  await page.getByRole('button',{name:'Next page'}).click();
  await filter.selectOption({label:'eBay USA Two'});
  await expect(hunted).toHaveText('3');
  await expect(average).toHaveText('53.8%');
  await expect(recent.getByRole('link',{name:/eBay USA Two product/})).toHaveCount(3);
  await expect(recent.getByRole('link',{name:/eBay USA One product/})).toHaveCount(0);
  await filter.selectOption({label:'All sheets'});
  await expect(hunted).toHaveText('23');

  await page.getByRole('link',{name:'Hunting Sheet',exact:true}).click();
  const current=page.getByLabel('Current sheet');
  await current.selectOption({label:'eBay USA Two'});
  const remove=page.getByRole('button',{name:'Delete sheet…',exact:true});
  await page.getByText('Sheet tools',{exact:true}).click();
  await remove.click();
  const keep=page.getByRole('button',{name:'Delete sheet only and keep records'});
  page.once('dialog',dialog=>dialog.dismiss());
  await keep.click();
  await expect(current.locator('option:checked')).toHaveText('eBay USA Two');
  page.once('dialog',dialog=>dialog.accept());
  await keep.click();
  await expect(current.locator('option:checked')).toHaveText('eBay Product Hunting');
  await page.getByRole('link',{name:'Dashboard',exact:true}).click();
  await expect(filter.getByRole('option',{name:'eBay USA Two'})).toHaveCount(0);
  await expect(hunted).toHaveText('20');
  await page.getByRole('link',{name:'Product Database',exact:true}).click();
  await page.getByRole('searchbox',{name:'Search records',exact:true}).fill('eBay USA Two');
  await expect(page.getByRole('link',{name:'eBay USA Two product 1',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Filters',exact:true}).click();
  await page.getByLabel('Hunting sheet',{exact:true}).selectOption({label:'Kept without a sheet'});
  await expect(page.getByRole('link',{name:'eBay USA Two product 1',exact:true})).toBeVisible();
});

test('isolates sheet records, inherits research rates and keeps records on sheet deletion',async({page})=>{
  await page.goto('/hunting-sheet');
  const sheet=page.getByLabel('Current sheet');
  const grid=page.getByRole('region',{name:'Editable product table'});
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const createSheet=async(name:string,buttonName='Create sheet')=>{
    await button('New sheet').click();
    await page.getByLabel('Sheet name',{exact:true}).fill(name);
    await button(buttonName).click();
    await expect(sheet.locator('option:checked')).toHaveText(name);
  };
  const saveRow=async(name:string)=>{
    await button('Add row').click();
    const draft=grid.locator('tr.hunting-dirty');
    await draft.getByLabel('Product name',{exact:true}).fill(name);
    await draft.getByRole('button',{name:'Save row',exact:true}).click();
    await expect(grid.getByLabel('Select '+name,{exact:true})).toBeVisible();
  };
  await createSheet('eBay USA estimates');
  await saveRow('First estimate');
  await page.getByText('Sheet tools',{exact:true}).click();
  await button('Sheet defaults').click();
  const defaults=page.getByRole('region',{name:'Sheet defaults',exact:true});
  await defaults.getByLabel('Field',{exact:true}).selectOption('marketRate');
  await defaults.getByLabel('Default value',{exact:true}).fill('13.6');
  await button('Save default').click();
  await expect(grid.getByLabel('Marketplace fee (%)',{exact:true})).toHaveValue('13.6');
  await saveRow('Override estimate');
  await grid.getByRole('row').filter({has:page.getByLabel('Select Override estimate')}).getByLabel('Marketplace fee (%)',{exact:true}).fill('9');
  await button('Save row').click();
  await expect(grid.getByLabel('Marketplace fee (%)',{exact:true}).first()).toHaveValue('9');
  await defaults.getByLabel('Default value',{exact:true}).fill('15');
  await button('Save default').click();
  await expect(grid.getByLabel('Marketplace fee (%)',{exact:true}).last()).toHaveValue('15');
  await expect(grid.getByLabel('Marketplace fee (%)',{exact:true}).first()).toHaveValue('9');
  await createSheet('eBay Australia estimates','Duplicate structure');
  await expect(grid.getByLabel('Product name',{exact:true})).toHaveCount(0);
  await saveRow('Australian estimate');
  await sheet.selectOption({label:'eBay USA estimates'});
  await expect(grid.getByLabel('Product name',{exact:true})).toHaveCount(2);
  await grid.getByLabel('Select First estimate',{exact:true}).check();
  const menu=page.getByText('Sheet tools',{exact:true});
  if(!await button('Bulk edit').isVisible())await menu.click();
  await button('Bulk edit').click();
  await page.getByLabel('Destination sheet').selectOption({label:'eBay Australia estimates'});
  await button('Copy selected records').click();
  await expect(grid.getByLabel('Product name',{exact:true})).toHaveCount(2);
  await expect(button('Move selected records')).toHaveCount(0);
  await grid.getByLabel('Select First estimate',{exact:true}).check();
  await button('Move selected records').click();
  await expect(grid.getByLabel('Product name',{exact:true})).toHaveCount(1);
  await sheet.selectOption({label:'eBay Australia estimates'});
  await expect(grid.getByLabel('Product name',{exact:true})).toHaveCount(3);
  await createSheet('Archive fixture','Duplicate with records');
  await expect(grid.getByLabel('Product name',{exact:true})).toHaveCount(3);
  await button('New sheet').click();
  await button('Archive current sheet').click();
  await expect(sheet.locator('option:checked')).toHaveText('eBay Product Hunting');
  await button('New sheet').click();
  await page.getByText('Archived sheets',{exact:true}).click();
  await button('Restore Archive fixture').click();
  await sheet.selectOption({label:'Archive fixture'});
  await button('New sheet').click();
  await button('Delete current sheet').click();
  page.once('dialog',dialog=>dialog.accept());
  await button('Delete sheet only and keep records').click();
  await expect(sheet.locator('option:checked')).toHaveText('eBay Product Hunting');
  await page.goto('/products');
  await expect(page.getByText('Australian estimate',{exact:true})).toHaveCount(1);
  await button('Filters').click();
  await page.getByLabel('Hunting sheet',{exact:true}).selectOption({label:'Kept without a sheet'});
  await expect(page.getByText('Australian estimate',{exact:true})).toHaveCount(1);
});

test('imports selected workbook tabs into separate sheets and supports searchable guide topics',async({page})=>{
  const book=utils.book_new();
  const headings=['PRODUCT NAME','SOURCE LINK','SOURCE PRICE','SALE PRICE'];
  utils.book_append_sheet(book,utils.aoa_to_sheet([headings,['Phone stand','https://example.com/supplier',4,13]]),'eBay UK');
  utils.book_append_sheet(book,utils.aoa_to_sheet([headings,['Desk tray','https://example.com/tray',5,14]]),'eBay Australia');
  await page.goto('/hunting-sheet');
  await page.getByLabel('Import Excel',{exact:true}).setInputFiles({
    name:'selected-sheets.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:write(book,{type:'buffer',bookType:'xlsx'}),
  });
  await page.getByText('Import worksheets into separate sheets',{exact:true}).click();
  await page.getByRole('button',{name:'Select all worksheets'}).click();
  await page.getByRole('button',{name:'Import selected worksheets'}).click();
  const current=page.getByLabel('Current sheet');
  await expect(current.locator('option:checked')).toHaveText('eBay UK');
  await expect(page.getByLabel('Product name',{exact:true})).toHaveValue('Phone stand');
  await expect(page.getByLabel('Currency',{exact:true})).toHaveValue('GBP');
  await current.selectOption({label:'eBay Australia'});
  await expect(page.getByLabel('Product name',{exact:true})).toHaveValue('Desk tray');
  await expect(page.getByLabel('Currency',{exact:true})).toHaveValue('AUD');
  await page.goto('/guide');
  await page.getByLabel('Search guide',{exact:true}).fill('Stock Movements');
  await expect(page.getByRole('heading',{name:'Stock Movements',exact:true})).toBeVisible();
});
