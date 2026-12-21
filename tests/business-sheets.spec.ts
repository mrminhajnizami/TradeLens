import { validatedProduct } from './reliability-fixtures';
import { test, expect, type Page } from '@playwright/test';
import { utils, write } from 'xlsx';
import { sheetModules } from '../src/app/sheet-modules';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const field=(page:Page,name:string)=>page.getByLabel(name,{exact:true});
async function newSheet(page:Page,name:string,template?:string){
  await button(page,'New sheet').click();
  await field(page,'Sheet name').fill(name);
  if(template)await field(page,'Template').selectOption(template);
  await button(page,'Create sheet').click();
  await expect(field(page,'Current sheet').locator('option:checked')).toHaveText(name);
}
async function record(page:Page,collection:string,name:string,singular:string,fill:()=>Promise<void>){
  await page.goto('/'+collection+'/new');
  await field(page,collection==='orders'?'Order reference':'Name').fill(name);
  await fill();
  await button(page,'Save '+singular).click();
  await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

test('all sheet modules have independent named sheets in light and dark themes',async({page})=>{
  test.setTimeout(110000);
  const modules=[{id:'hunting-sheet',title:'Hunting Sheet'},...sheetModules];
  for(const module of modules){
    await page.goto('/'+module.id);
    await expect(page.getByRole('heading',{name:module.title,exact:true})).toBeVisible();
    await newSheet(page,'Business '+module.id);
    await expect(page.getByText('Add a row to start this sheet.',{exact:true})).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme','dark');
  }
  await button(page,'Change theme').click();
  await button(page,'Dark').click();
  for(const module of modules){
    await page.goto('/'+module.id);
    await expect(field(page,'Current sheet').locator('option:checked')).toHaveText('Business '+module.id);
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  }
});
test('Pakistan workbook preserves 20 fixtures, unknown headers, links and percentage points',async({page})=>{
  await page.goto('/hunting-sheet');
  await newSheet(page,'Pakistan testing','pakistan');
  const file=utils.book_new();
  utils.book_append_sheet(file,utils.aoa_to_sheet([['Readme'],['Fixture data']]),'Readme');
  const sheet=utils.aoa_to_sheet([
    ['Product Name','Source Link','Source price','Sale price','Tax reserve (%)','Estimated profit per unit','Supplier note (custom)'],
    ...Array.from({length:20},(_,index)=>['PK fixture '+(index+1),'Supplier',1000,2500,4,300,'Wholesale quote '+(index+1)]),
  ]);
  sheet['E2'].z='0%';
  for(let index=2;index<=21;index++)sheet['B'+index].l={Target:'https://example.com/long-original/source?ref='+index+'&item=pkr'};
  utils.book_append_sheet(file,sheet,'Pakistan');
  await field(page,'Import Excel').setInputFiles({name:'pakistan-20-fixture.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:write(file,{type:'buffer',bookType:'xlsx'})});
  await expect(field(page,'Worksheet').locator('option:checked')).toHaveText('Pakistan');
  await page.getByLabel('Fill missing values from sheet defaults').check();
  await expect(page.getByText('20 valid rows · 0 with errors',{exact:true})).toBeVisible();
  await expect(page.getByText('20 non-blocking warnings',{exact:true})).toBeVisible();
  await button(page,'Import products').click();
  await expect(page.getByText('20 imported, 0 duplicates skipped.',{exact:true})).toBeVisible();
  await page.reload();
  await expect(field(page,'Product name')).toHaveCount(20);
  await expect(field(page,'Currency').first()).toHaveValue('PKR');
  for(const input of await field(page,'Tax reserve (%)').all())await expect(input).toHaveValue('4');
  await expect(field(page,'Supplier note (custom)').first()).toHaveValue(/Wholesale quote/);
  const source=page.getByRole('link',{name:'Open Source',exact:true}).first();
  await expect(source).toHaveAttribute('href',/https:\/\/example\.com\/long-original\/source\?ref=\d+&item=pkr/);
  await expect(source).toHaveAttribute('target','_blank');
  await expect(page.getByText(/Costing incomplete/).first()).toBeVisible();
});
test('copies named sheet structure or rows explicitly and keeps zero-valued overrides',async({page})=>{
  await page.goto('/hunting-sheet');
  await newSheet(page,'PK originals','pakistan');
  for(const name of ['Inherited courier','Individual courier']){
    await button(page,'Add row').click();
    const draft=page.locator('tr.hunting-dirty');
    await draft.getByLabel('Product name',{exact:true}).fill(name);
    await expect(draft.getByLabel('Courier charge',{exact:true})).toHaveValue('250');
    if(name.startsWith('Individual'))await draft.getByLabel('Courier charge',{exact:true}).fill('0');
    await button(page,'Save changes').click();
    await expect(draft).toHaveCount(0);
  }
  await page.getByText('Sheet tools',{exact:true}).click();
  await button(page,'Sheet defaults').click();
  await field(page,'Field').selectOption('courierCost');
  await expect(field(page,'Apply default to')).toHaveValue('matching');
  await field(page,'Default value').fill('200');
  await button(page,'Save default').click();
  await expect(page.getByRole('row').filter({has:field(page,'Product name')}).filter({has:page.getByLabel('Select Inherited courier')})
    .getByLabel('Courier charge',{exact:true})).toHaveValue('200');
  await expect(page.getByRole('row').filter({has:page.getByLabel('Select Individual courier')}).getByLabel('Courier charge',{exact:true})).toHaveValue('0');
  await button(page,'New sheet').click();
  await field(page,'Sheet name').fill('Empty copy');
  await button(page,'Duplicate structure').click();
  await expect(field(page,'Current sheet').locator('option:checked')).toHaveText('Empty copy');
  await expect(field(page,'Product name')).toHaveCount(0);
  await field(page,'Current sheet').selectOption({label:'PK originals'});
  await button(page,'New sheet').click();
  await field(page,'Sheet name').fill('Copy with rows');
  await button(page,'Duplicate with records').click();
  await expect(field(page,'Current sheet').locator('option:checked')).toHaveText('Copy with rows');
  await expect(field(page,'Product name')).toHaveCount(2);
  await page.reload();
  await expect(field(page,'Current sheet').locator('option:checked')).toHaveText('Copy with rows');
  await expect(field(page,'Product name')).toHaveCount(2);
});
test('order dispatch and resolved return post stock once and reject duplicate refunds',async({page})=>{
  const product=await record(page,'products','Stock fixture','product',async()=>{});
  const stock=await record(page,'inventory','Fixture stock','stock item',async()=>{
    await field(page,'Product').selectOption(product);
    await field(page,'Currency').selectOption('PKR');
  });
  await record(page,'movements','Fixture receipt','stock movement',async()=>{
    await field(page,'Stock item').selectOption(stock);
    await field(page,'Movement type').selectOption('Stock in');
    await field(page,'Units').fill('5');
  });
  const order=await record(page,'orders','Fixture order','order',async()=>{
    await field(page,'Product').selectOption(product);
    await field(page,'Inventory item').selectOption(stock);
    await field(page,'Quantity').fill('2');
    await field(page,'Currency').selectOption('PKR');
    await field(page,'Order status').selectOption('Dispatched');
  });
  await field(page,'Order status').selectOption('Delivered');
  await button(page,'Save order').click();
  await expect(page.getByText('Record saved.',{exact:true})).toBeVisible();
  await page.goto('/returns-refunds?order='+order);
  await button(page,'Add row linked to Fixture order').click();
  await field(page,'Return reference').fill('Fixture refund');
  await field(page,'Refund amount').fill('500');
  await field(page,'Recovered stock quantity').fill('1');
  await field(page,'Resolution status').selectOption('Resolved');
  await button(page,'Save changes').click();
  await expect(page.getByText('Record saved.',{exact:true})).toBeVisible();
  await button(page,'Add row linked to Fixture order').click();
  await page.locator('tr.hunting-dirty').getByLabel('Return reference',{exact:true}).fill('Duplicate refund');
  await button(page,'Save changes').click();
  await expect(page.locator('.form-error[role=alert]').filter({hasText:'already has a return or refund record'})).toBeVisible();
  await page.goto('/inventory/'+stock);
  await expect(page.locator('.metrics-list').filter({hasText:'Available'}).getByText('4',{exact:true})).toBeVisible();
});

test('explicit approval retains the original product and reopens its evidence',async({page})=>{
  await page.goto('/hunting-sheet');
  await expect(page.getByText('Add a row to start this sheet.',{exact:true})).toBeVisible();
  await page.evaluate(values=>new Promise<void>((resolve,reject)=>{
    const request=indexedDB.open('tradelens');
    request.onsuccess=()=>{
      const database=request.result, now=new Date().toISOString();
      const transaction=database.transaction('entries','readwrite');
      transaction.objectStore('entries').add({id:crypto.randomUUID(),collection:'products',values,created:now,updated:now});
      transaction.oncomplete=()=>{database.close();resolve();};
      transaction.onabort=()=>reject(transaction.error);
    };
    request.onerror=()=>reject(request.error);
  }),{...validatedProduct,name:'Approval fixture',platform:'eBay',market:'USA',status:'Draft'});
  await page.reload();
  await expect(page.getByLabel('Select Approval fixture')).toBeVisible();
  await button(page,'More row actions').click();
  page.once('dialog',dialog=>dialog.accept());
  await button(page,'Approve product').click();
  await expect(page.getByText('Approved decision saved.',{exact:true})).toBeVisible();
  const original=await page.getByRole('link',{name:'Open product',exact:true}).getAttribute('href');
  await page.goto('/approved-products');
  await expect(field(page,'Product name')).toHaveValue('Approval fixture');
  await expect(field(page,'Research product')).toHaveValue(original!.split('/').at(-1)!);
  await button(page,'More row actions').click();
  page.once('dialog',dialog=>dialog.accept());
  await button(page,'Return to research').click();
  await expect(page.getByText('Add a row to start this sheet.',{exact:true})).toBeVisible();
  await page.goto(original!);
  await expect(page.getByRole('heading',{name:'Approval fixture',exact:true})).toBeVisible();
});
test('confirmed merge and replacement stay in their selected sheet',async({page})=>{
  await page.goto('/hunting-sheet');
  await newSheet(page,'Existing sheet','pakistan');
  let fileNumber=0;
  const upload=async(text:string)=>{
    const input=field(page,'Import Excel');
    await expect(input).toBeEnabled();
    await input.setInputFiles({name:'merge-'+(++fileNumber)+'.csv',mimeType:'text/csv',buffer:Buffer.from(text)});
    await expect(field(page,'Import mode')).toBeVisible();
  };
  await upload('Product name,Sale price,Source price\nStable item,2000,1000\n');
  await button(page,'Import products').click();
  await expect(field(page,'Product name')).toHaveValue('Stable item');
  const original=await page.getByRole('link',{name:'Open product',exact:true}).getAttribute('href');
  await upload('Product name,Sale price\nStable item,3000\n');
  await field(page,'Import mode').selectOption('merge');
  await button(page,'Import products').click();
  await expect(field(page,'Sale price')).toHaveValue('3000');
  await expect(field(page,'Source price')).toHaveValue('1000');
  await expect(page.getByRole('link',{name:'Open product',exact:true})).toHaveAttribute('href',original!);
  await newSheet(page,'Replacement sheet','pakistan');
  await upload('Product name,Sale price\nTo be replaced,2000\n');
  await button(page,'Import products').click();
  await expect(field(page,'Product name')).toHaveValue('To be replaced');
  await upload('Product name,Sale price\nReplacement,2500\n');
  await field(page,'Import mode').selectOption('replace');
  page.once('dialog',dialog=>dialog.accept());
  await button(page,'Import products').click();
  await expect(field(page,'Product name')).toHaveValue('Replacement');
  await field(page,'Current sheet').selectOption({label:'Existing sheet'});
  await expect(field(page,'Product name')).toHaveValue('Stable item');
  await expect(field(page,'Sale price')).toHaveValue('3000');
});

test('the attached Pakistan workbook imports all 20 products in rank order',async({page})=>{
  const file=process.env.TRADELENS_PAKISTAN_WORKBOOK;
  test.skip(!file,'Set TRADELENS_PAKISTAN_WORKBOOK to the original Pakistan workbook file.');
  const {readFile}=await import('node:fs/promises');
  const {read,utils}=await import('xlsx');
  const book=read(await readFile(file!));
  const expected=utils.sheet_to_json<Record<string,string>>(book.Sheets[book.SheetNames[0]]);
  expect(expected).toHaveLength(20);
  await page.goto('/hunting-sheet');
  await field(page,'Import Excel').setInputFiles(file!);
  await expect(page.getByText('20 valid rows · 0 with errors',{exact:true})).toBeVisible({timeout:20_000});
  await expect(page.locator('.hunting-preview-row')).toHaveCount(20);
  await button(page,'Import products').click();
  await expect(page.getByText('20 imported, 0 duplicates skipped.',{exact:true})).toBeVisible();
  await expect(field(page,'Current sheet').locator('option:checked')).toHaveText('Pakistan Product Hunting');
  const values=(label:string)=>field(page,label).evaluateAll(inputs=>inputs.map(input=>(input as HTMLInputElement).value));
  expect(await values('Product name')).toEqual(expected.map(row=>row['Product name']));
  expect(await values('Product ID')).toEqual(expected.map(row=>row['Product ID']));
  expect(await values('Monthly sales')).toEqual(Array.from({length:20},()=>''));
  await page.reload();
  await expect(field(page,'Product name')).toHaveCount(20);
});
