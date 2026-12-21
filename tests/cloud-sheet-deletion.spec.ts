import { expect, test, type BrowserContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { makeSheet } from '../src/app/sheet-config';
import type { Entry } from '../src/app/model';

test('cloud sheet deletion synchronizes the latest count and keeps the secondary account isolated',async({browser,baseURL})=>{
  test.setTimeout(60_000);
  const endpoint='https://tradelens-mock.invalid';
  const target=makeSheet('ebay','sheet-remove','Cloud sheet to remove');
  const keep=makeSheet('pakistan','sheet-keep','Cloud sheet to keep');
  const now=new Date().toISOString();
  const record=(name:string,sheet:string)=>({
    id:randomUUID(),collection:'products',created:now,updated:now,values:{name,huntingSheetId:sheet,status:'Draft'},
  });
  const removed=record('Cloud product to remove',target.id);
  const preserved=record('Cloud product to keep',keep.id);
  const isolated=record('Separate account product','main');
  const accounts=new Map([
    ['owner@example.invalid',{version:1,settings:{huntingSheets:[target,keep]},rows:new Map([[removed.id,removed],[preserved.id,preserved]]) as Map<string,Entry>}],
    ['other@example.invalid',{version:0,settings:{huntingSheets:[]},rows:new Map([[isolated.id,isolated]]) as Map<string,Entry>}],
  ]);
  const configure=async(context:BrowserContext)=>{
    await context.route('**/cloud.json',route=>route.fulfill({json:{url:endpoint,publishableKey:'sb_publishable_fixture'}}));
    await context.route(endpoint+'/**',async route=>{
      const request=route.request(), path=new URL(request.url()).pathname;
      const headers={'access-control-allow-origin':baseURL!,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
      const reply=(json:unknown,status=200)=>route.fulfill({headers,status,json});
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(path==='/auth/v1/settings')return reply({external:{}});
      if(path==='/auth/v1/token'){
        const {email}=request.postDataJSON();
        expect(accounts.has(email)).toBe(true);
        return reply({access_token:email,refresh_token:'fixture',token_type:'bearer',
          expires_in:3600,user:{id:email,email,role:'authenticated',app_metadata:{},user_metadata:{}}});
      }
      const account=accounts.get(String(request.headers().authorization).replace(/^Bearer /,''));
      if(!account)return reply({message:'Unauthorized'},401);
      if(path==='/rest/v1/workspace_entries')return reply([...account.rows.values()]);
      if(path==='/rest/v1/workspace_preferences')return reply(account.version?[{settings:account.settings,version:account.version}]:[]);
      if(path==='/rest/v1/rpc/update_hunting_sheet'){
        const payload=request.postDataJSON();
        expect(payload.expected_version).toBe(account.version);
        expect(payload.record_changes).toEqual([]);
        if(!payload.removed_records?.length){account.settings=payload.new_settings;return reply(++account.version);}
        expect(payload.removed_records).toEqual([{id:removed.id,updated:removed.updated}]);
        expect(payload.new_settings.huntingSheets.map((sheet:{id:string})=>sheet.id)).toEqual([keep.id]);
        account.rows.delete(removed.id);
        account.settings=payload.new_settings;
        return reply(++account.version);
      }
      throw new Error('Unexpected mock endpoint '+path);
    });
  };
  const contexts:BrowserContext[]=[];
  const login=async(email:string)=>{
    const context=await browser.newContext({baseURL,serviceWorkers:'block'});
    contexts.push(context);
    await configure(context);
    const page=await context.newPage();
    await page.goto('/hunting-sheet');
    await page.getByLabel('Email address',{exact:true}).fill(email);
    await page.getByLabel('Password',{exact:true}).fill('fixture-only');
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Hunting Sheet',exact:true})).toBeVisible();
    return {context,page};
  };
  try {
    const owner=await login('owner@example.invalid');
    const device=await login('owner@example.invalid');
    const sameBrowser=await owner.context.newPage();
    await sameBrowser.goto('/dashboard');
    const count=sameBrowser.locator('.kpi-card').filter({hasText:'Products Hunted'}).locator('strong');
    await expect(count).toHaveText('2');
    await owner.page.getByLabel('Current sheet').selectOption(target.id);
    await expect(owner.page.getByLabel('Product name',{exact:true})).toHaveValue('Cloud product to remove');
    await owner.page.getByText('Sheet tools',{exact:true}).click();
    await owner.page.getByRole('button',{name:'Delete sheet…',exact:true}).click();
    owner.page.once('dialog',dialog=>dialog.accept());
    await owner.page.getByRole('button',{name:'Delete sheet and records…',exact:true}).click();
    await expect(count).toHaveText('1');
    await device.page.goto('/settings');
    await device.page.getByRole('button',{name:'Synchronize now',exact:true}).click();
    await expect(device.page.getByText('Cloud workspace synchronized.',{exact:true})).toBeVisible();
    await device.page.goto('/dashboard');
    await device.page.reload();
    await expect(device.page.getByRole('link',{name:'Cloud product to keep',exact:true})).toBeVisible();
    await expect(device.page.getByRole('link',{name:'Cloud product to remove',exact:true})).toHaveCount(0);
    const other=await login('other@example.invalid');
    await other.page.goto('/dashboard');
    await expect(other.page.getByRole('link',{name:'Separate account product',exact:true})).toBeVisible();
    expect(accounts.get('other@example.invalid')!.rows.size).toBe(1);
    expect(accounts.get('owner@example.invalid')!.rows.size).toBe(1);
  } finally {await Promise.all(contexts.map(context=>context.close()));}
});
