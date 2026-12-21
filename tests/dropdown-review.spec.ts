import { expect, test, type Page } from '@playwright/test';
import { utils, write } from 'xlsx';

const field=(page:Page,name:string)=>page.getByLabel(name,{exact:true});
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});

test('reviews 36 rows of product dropdown descriptions together and retains their original notes',async({page})=>{
  await page.goto('/hunting-sheet');
  const rows=Array.from({length:36},(_,index)=>[
    'Dropdown product '+(index+1),index===0?'invalid price':20,
    index<34?'Medium: rigid plastic can crack':'Low/Medium',
    'High: simple to demonstrate on video','Stable: inventory confirmed weekly',
  ]);
  const book=utils.book_new();
  utils.book_append_sheet(book,utils.aoa_to_sheet([
    ['Product name','Sale price','Fragility risk','Video advertising potential','Supplier stock stability'],
    ...rows,
  ]),'Research');
  await field(page,'Import Excel').setInputFiles({
    name:'dropdown-review.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:write(book,{type:'buffer',bookType:'xlsx'}),
  });
  const review=page.getByRole('region',{name:'Bulk dropdown value mapping'});
  await expect(review.getByText('Fragility risk · “Medium: rigid plastic can crack” · 34 rows')).toBeVisible();
  await expect(review.getByText('Fragility risk · “Low/Medium” · 2 rows')).toBeVisible();
  await expect(review.getByText('Video advertising potential · “High: simple to demonstrate on video” · 36 rows')).toBeVisible();
  await expect(review.getByText('Supplier stock stability · “Stable: inventory confirmed weekly” · 36 rows')).toBeVisible();
  await expect(review.getByText('Suggested → Medium · awaiting review',{exact:true})).toHaveCount(2);
  await expect(field(page,'Import validation totals')).toContainText('36 total rows · 0 valid · 36 invalid');
  await expect(button(page,'Import valid rows')).toBeDisabled();

  await button(page,'Apply all suggested corrections').click();
  await expect(field(page,'Dropdown correction summary')).toHaveText('108 dropdown values ready with your selected corrections.');
  await expect(review.getByText('Preview → Medium',{exact:true})).toHaveCount(2);
  await expect(field(page,'Import validation totals')).toContainText('36 total rows · 35 valid · 1 invalid');
  await page.getByText('Correct row 2',{exact:true}).click();
  const rowFix=page.locator('details').filter({has:page.getByText('Correct row 2',{exact:true})});
  await rowFix.getByRole('textbox',{name:'Sale price',exact:true}).fill('20');
  await rowFix.getByRole('textbox',{name:'Sale price',exact:true}).blur();
  await expect(field(page,'Import validation totals')).toContainText('36 total rows · 36 valid · 0 invalid');
  await button(page,'Import products').click();
  await expect(page.getByText('36 imported, 0 duplicates skipped.',{exact:true})).toBeVisible();
  await page.reload();
  await expect(field(page,'Original Fragility risk').first()).toHaveValue('Medium: rigid plastic can crack');
  await field(page,'Find products').fill('Dropdown product 36');
  await expect(field(page,'Fragility risk')).toHaveValue('Medium');
  await expect(field(page,'Original Fragility risk')).toHaveValue('Low/Medium');
  await expect(field(page,'Original Video advertising potential')).toHaveValue('High: simple to demonstrate on video');
  await expect(field(page,'Original Supplier stock stability')).toHaveValue('Stable: inventory confirmed weekly');
});

test('reviews descriptive order dropdowns and can redirect an entire column to text',async({page})=>{
  await page.goto('/orders-cod');
  await field(page,'Import Excel').setInputFiles({name:'order-dropdowns.csv',mimeType:'text/csv',buffer:Buffer.from(
    'Order reference,Payment method,Order status\nOrder ready,COD: payment at delivery,Pending: awaiting address\nOrder hold,Vendor handles payment,Confirmed: address verified\n',
  )});
  const review=page.getByRole('region',{name:'Bulk dropdown value mapping'});
  await expect(review.getByText('Suggested → COD · awaiting review')).toBeVisible();
  await expect(review.getByText('Suggested → Confirmed · awaiting review')).toBeVisible();
  await button(page,'Keep Payment method column as text').click();
  await expect(review.getByText('Suggested → COD · awaiting review')).toHaveCount(0);
  await button(page,'Apply all suggested corrections').click();
  await expect(field(page,'Import validation totals')).toContainText('2 total rows · 2 valid · 0 invalid');
  await button(page,'Import products').click();
  await expect(field(page,'Original Payment method').first()).toHaveValue('COD: payment at delivery');
  await expect(field(page,'Original Payment method').last()).toHaveValue('Vendor handles payment');
  await expect(field(page,'Order status').last()).toHaveValue('Confirmed');
  await expect(field(page,'Original Order status').last()).toHaveValue('Confirmed: address verified');
});
