import { CanActivateChildFn, Router, Routes } from '@angular/router';
import { inject } from '@angular/core';
import { Workspace } from './workspace';
import type { HuntingSheet } from './hunting-sheet';
import type { Editor } from './editor';
import { schemas } from './schema';
import { sheetModules } from './sheet-modules';
const workspaceAccess:CanActivateChildFn=async (_route,state)=>{
  const store=inject(Workspace), router=inject(Router);
  await store.setupCloud();
  if(!store.cloudConfigured())return true;
  while(!store.ready())await new Promise(resolve=>setTimeout(resolve,20));
  if(store.recovery()||!store.localChosen()&&store.mode()!=='cloud')return router.createUrlTree(['/login'],{queryParams:{next:state.url}});
  return true;
};
export const routes:Routes = [
  {path:'login',title:'Sign in | TradeLens',loadComponent:()=>import('./auth').then(m=>m.Auth)},
  {path:'',canActivateChild:[workspaceAccess],children:[
  {path:'',pathMatch:'full',redirectTo:'dashboard'},
  {path:'dashboard',title:'Dashboard | TradeLens',loadComponent:()=>import('./dashboard').then(m=>m.Dashboard)},
  {path:'guide',title:'User Guide | TradeLens',loadComponent:()=>import('./guide').then(m=>m.Guide)},
  ...[{id:'hunting-sheet',title:'Hunting Sheet'},...sheetModules].map(module=>({
    path:module.id,title:module.title+' | TradeLens',data:{moduleId:module.id},
    canDeactivate:[(sheet:HuntingSheet)=>sheet.canLeave()],loadComponent:()=>import('./hunting-sheet').then(m=>m.HuntingSheet),
  })),
  {path:'settings',title:'Settings | TradeLens',loadComponent:()=>import('./settings').then(m=>m.Settings)},
  ...Object.keys(schemas).flatMap(collection => [
    {path:collection,data:{collection},title:schemas[collection].title+' | TradeLens',loadComponent:()=>import('./records').then(m=>m.Records)},
    {path:collection+'/new',data:{collection,id:'new'},canDeactivate:[(editor:Editor)=>editor.canLeave()],title:'New '+schemas[collection].singular+' | TradeLens',loadComponent:()=>import('./editor').then(m=>m.Editor)},
    {path:collection+'/:id',data:{collection},canDeactivate:[(editor:Editor)=>editor.canLeave()],title:schemas[collection].title+' | TradeLens',loadComponent:()=>import('./editor').then(m=>m.Editor)},
  ]),
  ...['calculator','product-comparison','supplier-comparison','competitor-comparison','market-comparison','business-model-comparison','sales','reports'].map(view => (
    {path:view,data:{view},loadComponent:()=>import('./analysis').then(m=>m.Analysis)}
  )),
  {path:'**',redirectTo:'dashboard'},
  ]},
];
