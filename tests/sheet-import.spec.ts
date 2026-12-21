import { expect, test, type Page } from '@playwright/test';
import { utils, write } from 'xlsx';

const field=(page:Page,name:string)=>page.getByLabel(name,{exact:true});
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const csv=(name:string,contents:string)=>({name:name+'.csv',mimeType:'text/csv',buffer:Buffer.from(contents)});

test('appends multiple file formats in order, preserves values, and handles duplicates by SKU',async({page})=>{
  await page.goto('/hunting-sheet');
  const upload=field(page,'Import Excel');
  const headings='Product name,SKU,Sale price,Source price,Vendor code,Ad rate (%)\n';
  await upload.setInputFiles(csv('first',headings+'Existing item,A1,20,10,Vendor A,2\n'));
  await button(page,'Import products').click();
  await expect(field(page,'Product name')).toHaveValue('Existing item');

  const workbook=utils.book_new();
  utils.book_append_sheet(workbook,utils.aoa_to_sheet([
    headings.trim().split(','),['Second item','B1',25,11,'Vendor B',0],
  ]),'Products');
  await upload.setInputFiles([
    {name:'second.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:write(workbook,{type:'buffer',bookType:'xlsx'})},
    csv('third',headings.replace('Vendor code','Supplier reference')+'Third item,C1,30,12,Vendor C,5\n'),
  ]);
  await expect(page.getByText(/File 1 of 2/)).toBeVisible();
  await expect(field(page,'Import mode')).toHaveValue('append');
  await button(page,'Review next file').click();
  await expect(page.getByText(/File 2 of 2/)).toBeVisible();
  await page.getByText('Change mappings and create fields',{exact:true}).click();
  await field(page,'Map Supplier reference').selectOption({label:'Vendor code'});
  await expect(page.getByLabel('Import record counts')).toContainText('2 to add');
  await button(page,'Import files').click();
  await expect(field(page,'Product name')).toHaveCount(3);
  await expect(field(page,'Product name').nth(0)).toHaveValue('Existing item');
  await expect(field(page,'Product name').nth(1)).toHaveValue('Second item');
  await expect(field(page,'Product name').nth(2)).toHaveValue('Third item');
  await expect(field(page,'Vendor code').nth(0)).toHaveValue('Vendor A');

  await upload.setInputFiles(csv('update','SKU,Sale price\nA1,36\n'));
  await field(page,'Import mode').selectOption('merge');
  await field(page,'Match records by').selectOption({label:'SKU'});
  await expect(page.getByLabel('Import record counts')).toContainText('1 to update');
  await button(page,'Import products').click();
  await expect(field(page,'Sale price').first()).toHaveValue('36');
  await expect(field(page,'Source price').first()).toHaveValue('10');
  await expect(field(page,'Vendor code').first()).toHaveValue('Vendor A');

  const duplicate=csv('duplicate',headings+'Third item,C1,30,12,Vendor C,5\n');
  await upload.setInputFiles(duplicate);
  await expect(page.getByLabel('Import record counts')).toContainText('1 to skip');
  await button(page,'Import products').click();
  await expect(field(page,'Product name')).toHaveCount(3);
  await upload.setInputFiles(duplicate);
  await field(page,'Duplicates').selectOption('keep');
  await expect(page.getByLabel('Import record counts')).toContainText('1 to add');
  await button(page,'Import products').click();
  await expect(field(page,'Product name')).toHaveCount(4);
  await page.reload();
  await expect(field(page,'Product name')).toHaveCount(4);
  await expect(field(page,'Sale price').first()).toHaveValue('36');
  await expect(field(page,'Vendor code').last()).toHaveValue('Vendor C');
});

test('replacing a supplier sheet requires confirmation, and retains its defaults and columns',async({page})=>{
  await page.goto('/supplier-research');
  const upload=field(page,'Import Excel');
  const old=csv('original','Supplier name,Vendor reference\nSupplier A,Ref A\n');
  await upload.setInputFiles(old);
  await button(page,'Import products').click();
  await expect(field(page,'Supplier name')).toHaveValue('Supplier A');
  await page.getByText('Sheet tools',{exact:true}).click();
  await button(page,'Sheet defaults').click();
  await field(page,'Field').selectOption({label:'Vendor reference'});
  await field(page,'Default value').fill('Default reference');
  await button(page,'Save default').click();

  await upload.setInputFiles(csv('replacement','Supplier name\nSupplier B\n'));
  await field(page,'Import mode').selectOption('replace');
  await expect(page.getByLabel('Import record counts')).toContainText('1 to remove');
  page.once('dialog',dialog=>dialog.dismiss());
  await button(page,'Import products').click();
  await button(page,'Cancel import').click();
  await expect(field(page,'Supplier name')).toHaveValue('Supplier A');
  await expect(field(page,'Vendor reference')).toHaveValue('Ref A');
  await upload.setInputFiles(csv('replacement','Supplier name\nSupplier B\n'));
  await field(page,'Import mode').selectOption('replace');
  page.once('dialog',dialog=>dialog.accept());
  await button(page,'Import products').click();
  await expect(field(page,'Supplier name')).toHaveValue('Supplier B');
  await expect(field(page,'Vendor reference')).toHaveValue('Default reference');
  await page.reload();
  await expect(field(page,'Supplier name')).toHaveValue('Supplier B');
  await expect(field(page,'Vendor reference')).toHaveValue('Default reference');
});
