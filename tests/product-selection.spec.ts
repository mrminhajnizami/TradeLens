import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { read, utils } from 'xlsx';

const field=(page:Page,name:string)=>page.getByLabel(name,{exact:true});
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const csv=(body:string)=>({name:'selection.csv',mimeType:'text/csv',buffer:Buffer.from(body)});

test('product criteria import, filter, persist and export, and serious compliance blocks approval',async({page})=>{
  await page.goto('/hunting-sheet');
  const upload=field(page,'Import Excel');
  const headings='Product name,Sale price,Source price,Weight (g),Length (cm),Width (cm),Height (cm),Fragility risk,Estimated damage allowance,Number of variations,Expected return rate (%),Net loss per return,Supplier stock stability,Seasonal dependency,Video advertising potential,Product complexity,Product compliance risk,Packaging cost per sale,Outbound courier charge per sale,Meta Ads cost per sale,Tax rate (%),Other cost per sale';
  await upload.setInputFiles(csv(headings+'\nLight product,100,30,400,20,12,5,Low,1.5,2,10,25,Stable,Low,High,Low,Low,2,5,8,5,3\nBulky product,100,30,2500,60,40,30,High,3,8,15,20,Variable,High,Low,High,High,3,10,10,5,5\n'));
  await expect(page.getByText('2 valid rows · 0 with errors')).toBeVisible();
  await button(page,'Import products').click();
  await expect(field(page,'Product weight (g)').first()).toHaveValue('400');
  await expect(field(page,'Product complexity').first()).toHaveValue('Low');
  await expect(page.getByRole('columnheader',{name:'Product score (0–100)'})).toBeVisible();
  await expect(page.getByRole('columnheader',{name:'Research completeness (%)'})).toBeVisible();
  await page.reload();
  await expect(field(page,'Product compliance risk').last()).toHaveValue('High');

  await page.getByText('Sheet tools',{exact:true}).click();
  await button(page,'Filters').click();
  await field(page,'Filter column').selectOption({label:'Product weight (g)'});
  await field(page,'Advanced filter operator').selectOption('lte');
  await field(page,'Filter contains').fill('500');
  await button(page,'Add filter condition').click();
  await expect(field(page,'Product name')).toHaveCount(1);
  await expect(field(page,'Product name')).toHaveValue('Light product');

  await button(page,'Export').click();
  const [download]=await Promise.all([page.waitForEvent('download'),button(page,'Download export').click()]);
  const book=read(await readFile((await download.path())!));
  const rows=utils.sheet_to_json<Record<string,unknown>>(book.Sheets[book.SheetNames[0]]);
  expect(rows[0]['Product weight (g)']).toBe(400);
  expect(rows[0]['Product compliance risk']).toBe('Low');

  await page.goto('/products');
  await button(page,'Filters').click();
  await page.getByRole('combobox',{name:'Product compliance risk',exact:true}).selectOption('High');
  await expect(page.getByRole('link',{name:'Bulky product',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Light product',exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'Bulky product',exact:true}).click();
  await expect(page.getByText('Approval blocked by a serious product risk or failed compliance review.')).toBeVisible();

  await page.goto('/hunting-sheet');
  await upload.setInputFiles(csv('Product name,Research status,Product compliance risk\nBlocked import,Approved,Critical\n'));
  await expect(page.getByText(/Resolve the serious product risk or failed compliance review before approving/)).toBeVisible();
  await expect(button(page,'Import valid rows')).toBeDisabled();
  await button(page,'Cancel import').click();
  await page.goto('/products');
  await expect(page.getByRole('link',{name:'Blocked import',exact:true})).toHaveCount(0);
  await page.goto('/dashboard');
  await button(page,'Actions for Bulky product').click();
  await page.locator('label').filter({hasText:'Update status'}).getByRole('combobox').selectOption('Approved');
  await expect(page.getByText('Resolve the serious product risk or failed compliance review before approving.')).toBeVisible();
});

test('settings expose and save the eight scoring weights',async({page})=>{
  await page.goto('/settings');
  for(const [label,weight] of [
    ['Demand',25],['Net profit margin',25],['Competition',15],['Supplier reliability',10],
    ['Shipping efficiency',8],['Fragility and return risk',7],['Video advertising potential',5],['Complexity, variations and seasonality',5],
  ] as const)await expect(field(page,label+' weight')).toHaveValue(String(weight));
  await expect(field(page,'Target margin (%)')).toHaveValue('20');
  await field(page,'Demand weight').fill('20');
  await field(page,'Video advertising potential weight').fill('10');
  await button(page,'Save scoring configuration').click();
  await expect(page.getByText('Scoring configuration saved.')).toBeVisible();
  await page.reload();
  await expect(field(page,'Demand weight')).toHaveValue('20');
  await expect(field(page,'Video advertising potential weight')).toHaveValue('10');
});
