import { test, expect } from '@playwright/test';

test('root, charts, product CRUD, search, theme, and refresh',async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveURL(/dashboard$/);
  await expect(page.getByText('No products researched yet')).toBeVisible();
  await page.getByRole('link',{name:'Add Product',exact:true}).click();
  await page.getByLabel('Name',{exact:true}).fill('Travel pouch');
  await page.getByLabel('Target market', {exact:true}).selectOption('UK');
  await page.getByLabel('Selling price',{exact:true}).fill('25');
  await page.getByLabel('Supplier cost',{exact:true}).fill('10');
  await page.getByLabel('Monthly sales',{exact:true}).fill('90');
  await expect(page.getByText('£15.00').first()).toBeVisible();
  await page.getByRole('button',{name:'Save product',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Travel pouch',exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Selling price',{exact:true})).toHaveValue('25');
  await page.getByRole('link',{name:'Dashboard',exact:true}).click();
  await expect(page.getByRole('link',{name:'Travel pouch',exact:true})).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(3);
  await page.keyboard.press('Control+k');
  await page.getByRole('searchbox',{name:'Search records'}).fill('pouch');
  await page.getByRole('link',{name:'Travel pouch',exact:true}).last().click();
  await expect(page.getByLabel('Selling price',{exact:true})).toHaveValue('25');
  await page.getByRole('button',{name:'Change theme'}).click();
  await page.getByRole('button',{name:'Dark',exact:true}).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(page.getByText('No records yet')).toBeVisible();
  expect(errors).toEqual([]);
});

test('demo is isolated, filterable, and responsive',async({page})=>{
  await page.goto('/dashboard');
  await page.getByRole('button',{name:'Explore demo data'}).click();
  await expect(page.getByRole('button',{name:'Exit demo data'})).toBeVisible();
  await expect(page.locator('.kpi-card').first()).toContainText('148');
  await page.getByLabel('Filter by market').selectOption('UK');
  await expect(page.getByRole('link',{name:'Adjustable Laptop Stand'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Wireless Over-Ear Headphones'})).toHaveCount(0);
  for(const width of [1920,1440,1366,1280,1024,768,390,360,320]){
    await page.setViewportSize({width,height:840});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole('button',{name:'Open navigation'}).click();
  await expect(page.getByRole('link',{name:'Product Database'})).toBeVisible();
  await page.getByRole('button',{name:'Close navigation',exact:true}).click({position:{x:312,y:10}});
  await page.getByRole('button',{name:'Exit demo data'}).click();
  await expect(page.getByText('No products researched yet')).toBeVisible();
});

test('draft, supplier, competitor, and product CSV import',async({page})=>{
  await page.goto('/suppliers/new');
  await page.getByLabel('Name',{exact:true}).fill('Warehouse partner');
  await expect(page.getByText('Form draft saved on this device.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Name',{exact:true})).toHaveValue('Warehouse partner');
  await page.getByRole('button',{name:'Save supplier',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Warehouse partner'})).toBeVisible();
  await page.goto('/competitors/new');
  await page.getByLabel('Name',{exact:true}).fill('Sampled seller');
  await page.getByLabel('Recent sales',{exact:true}).fill('33');
  await page.getByRole('button',{name:'Save competitor',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Sampled seller'})).toBeVisible();
  await page.goto('/products');
  await page.locator('input[type=file]').setInputFiles({name:'research.csv',mimeType:'text/csv',buffer:Buffer.from('name,market,price,cost\nTesting item,UK,28,7\n')});
  await expect(page.getByRole('heading',{name:'Import preview'})).toBeVisible();
  await page.getByRole('button',{name:'Validate and import'}).click();
  await expect(page.getByRole('link',{name:'Testing item',exact:true})).toBeVisible();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'Settings',exact:true}).click().then(()=>page.getByRole('button',{name:'Download JSON backup'}).click())]);
  expect(download.suggestedFilename()).toBe('tradelens-backup.json');
});

test('stock ledger rejects insufficient stock',async({page})=>{
  await page.goto('/inventory/new');
  await page.getByLabel('Name',{exact:true}).fill('Stock test');
  await page.getByRole('button',{name:'Save stock item',exact:true}).click();
  await page.getByRole('link',{name:'Record movement'}).click();
  await expect(page.getByRole('heading',{name:'Add stock movement',exact:true})).toBeVisible();
  await page.getByLabel('Name',{exact:true}).fill('Invalid issue');
  await page.getByLabel('Movement type',{exact:true}).selectOption('Stock out');
  await page.getByLabel('Units',{exact:true}).fill('2');
  await page.getByRole('button',{name:'Save stock movement',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('invalid available or reserved stock');
  await page.getByLabel('Movement type',{exact:true}).selectOption('Stock in');
  await page.getByRole('button',{name:'Save stock movement',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Invalid issue'})).toBeVisible();
  await page.goto('/inventory');
  await expect(page.getByRole('row',{name:/Stock test/})).toContainText('2');
});

test('local document attachment survives backup restoration',async({page})=>{
  await page.goto('/documents/new');
  await page.getByLabel('Name',{exact:true}).fill('Sourcing quotation');
  await page.getByRole('button',{name:'Save document',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Sourcing quotation',exact:true})).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({name:'quote.txt',mimeType:'text/plain',buffer:Buffer.from('Quoted cost: 30.00')});
  await expect(page.getByRole('button',{name:'Download quote.txt'})).toBeVisible();
  await page.goto('/settings');
  const [archive]=await Promise.all([page.waitForEvent('download'), page.getByRole('button',{name:'Download JSON backup'}).click()]);
  const path=await archive.path();
  expect(path).not.toBeNull();
  await page.locator('input[type=file]').setInputFiles(path!);
  await expect(page.getByText('1 valid records in backup.')).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Replace local records'}).click();
  await expect(page.getByText('1 records restored.',{exact:false})).toBeVisible();
  await page.goto('/documents');
  await page.getByRole('link',{name:'Sourcing quotation',exact:true}).click();
  const [attachment]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download quote.txt'}).click()]);
  expect(attachment.suggestedFilename()).toBe('quote.txt');
});

test('reports export CSV, XLSX and PDF',async({page})=>{
  await page.goto('/dashboard');
  await page.getByRole('button',{name:'Explore demo data'}).click();
  await expect(page.getByRole('button',{name:'Exit demo data'})).toBeVisible();
  await page.goto('/reports');
  await expect(page.getByRole('heading',{name:/Report preview/})).toContainText('257 records');
  for (const [label,suffix] of [['CSV','.csv'],['Excel','.xlsx'],['PDF','.pdf']]) {
    const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:label,exact:true}).click()]);
    expect(file.suggestedFilename()).toContain(suffix);
    expect(await file.failure()).toBeNull();
  }
});

test('calculator and product comparison use saved research',async({page})=>{
  await page.goto('/calculator');
  await page.getByLabel('Selling price',{exact:true}).fill('50');
  await page.getByLabel('Supplier cost',{exact:true}).fill('30');
  await expect(page.getByText('$20.00',{exact:true}).first()).toBeVisible();
  await page.goto('/dashboard');
  await page.getByRole('button',{name:'Explore demo data'}).click();
  await expect(page.getByRole('button',{name:'Exit demo data'})).toBeVisible();
  await page.goto('/product-comparison');
  await page.getByLabel('Find records').fill('Wireless Over-Ear');
  await page.getByRole('checkbox',{name:/Wireless Over-Ear Headphones/}).check();
  await expect(page.getByRole('table')).toContainText('$59.99');
  await expect(page.getByRole('table')).toContainText('$22.49');
});

test('imports XLSX with mapped columns',async({page})=>{
  const {default:writeXlsx}=await import('write-excel-file/node');
  const file=await writeXlsx([['Product names','Market','Unit price'],['XLSX research item','AUS',45]]).toBuffer();
  await page.goto('/products');
  await page.locator('input[type=file]').setInputFiles({name:'products.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:file});
  await expect(page.getByRole('heading',{name:'Import preview'})).toBeVisible();
  const preview=page.locator('.import-panel');
  await preview.locator('label').filter({hasText:/^Name/}).locator('select').selectOption('0');
  await preview.getByText('More fields',{exact:true}).click();
  await preview.locator('label').filter({hasText:/^Selling price/}).locator('select').selectOption('2');
  await page.getByRole('button',{name:'Validate and import'}).click();
  await expect(page.getByRole('link',{name:'XLSX research item',exact:true})).toBeVisible();
});

test('sales view distinguishes delivered revenue, operating expenses, and refunds',async({page})=>{
  await page.goto('/orders/new');
  await page.getByLabel('Order reference',{exact:true}).fill('Delivered test order');
  await page.getByLabel('Quantity',{exact:true}).fill('2');
  await page.getByLabel('Selling price',{exact:true}).fill('35');
  await page.getByLabel('Supplier cost',{exact:true}).fill('12');
  await page.getByLabel('Order status',{exact:true}).selectOption('Delivered');
  await page.getByRole('button',{name:'Save order',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Delivered test order',exact:true})).toBeVisible();
  await page.goto('/expenses/new');
  await page.getByLabel('Name',{exact:true}).fill('Operating expense');
  await page.getByLabel('Amount',{exact:true}).fill('9');
  await page.getByRole('button',{name:'Save expense',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Operating expense',exact:true})).toBeVisible();
  await page.goto('/orders/new');
  await page.getByLabel('Order reference',{exact:true}).fill('Refunded test order');
  await page.getByLabel('Selling price',{exact:true}).fill('100');
  await page.getByLabel('Order status',{exact:true}).selectOption('Refunded');
  await page.getByRole('button',{name:'Save order',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Refunded test order',exact:true})).toBeVisible();
  await page.goto('/sales');
  await expect(page.getByText('$70.00',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('$37.00',{exact:true})).toBeVisible();
  await expect(page.getByText('0 · 1 · 0',{exact:true})).toBeVisible();
});

test('user-entered fee presets apply to calculator and research',async({page})=>{
  await page.goto('/settings');
  await page.getByLabel('Preset name',{exact:true}).fill('Example fees');
  await page.getByLabel('Marketplace fee (%)',{exact:true}).fill('10');
  await page.getByLabel('Marketplace fixed fee',{exact:true}).fill('2');
  await page.getByRole('button',{name:'Save fee preset'}).click();
  await expect(page.getByText('Fee preset saved.')).toBeVisible();
  await page.goto('/calculator');
  await page.getByLabel('Apply fee preset',{exact:true}).selectOption({label:'Example fees'});
  await page.getByLabel('Selling price',{exact:true}).fill('50');
  await page.getByLabel('Supplier cost',{exact:true}).fill('30');
  await expect(page.getByText('$13.00',{exact:true}).first()).toBeVisible();
  await page.goto('/products/new');
  await page.getByLabel('Apply fee preset',{exact:true}).selectOption({label:'Example fees'});
  await expect(page.getByLabel('Marketplace fee (%)',{exact:true})).toHaveValue('10');
});

test('business model comparison preserves a selection while finding another option',async({page})=>{
  for (const [name,model,investment] of [['Wholesale strategy','Wholesale dropshipping','50'],['Private-label strategy','Private label','500']]) {
    await page.goto('/business-models/new');
    await page.getByLabel('Name',{exact:true}).fill(name);
    await page.getByLabel('Model',{exact:true}).selectOption(model);
    await page.getByLabel('Initial investment',{exact:true}).fill(investment);
    await page.getByRole('button',{name:'Save business model',exact:true}).click();
    await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  }
  await page.goto('/business-model-comparison');
  await page.getByLabel('Find records').fill('Wholesale');
  await page.getByRole('checkbox',{name:'Wholesale strategy'}).check();
  await page.getByLabel('Find records').fill('Private');
  await page.getByRole('checkbox',{name:'Private-label strategy'}).check();
  const table=page.getByRole('table');
  await expect(table).toContainText('$50.00');
  await expect(table).toContainText('$500.00');
});
