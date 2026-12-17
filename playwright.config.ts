import { defineConfig } from '@playwright/test';
const baseURL='http://localhost:'+(process.env.TRADELENS_PRODUCTION ? process.env.TRADELENS_PORT || '3000' : '3000');
export default defineConfig({
  testDir:'./tests',
  testMatch:'*.spec.ts',
  testIgnore:process.env.TRADELENS_PRODUCTION ? [] : ['offline.spec.ts'],
  fullyParallel:true,
  timeout:35_000,
  use:{baseURL,launchOptions:{executablePath:process.env.TRADELENS_CHROMIUM,args:['--no-sandbox']}},
  webServer:{command:process.env.TRADELENS_PRODUCTION?'npm run preview':'npm start',url:baseURL,reuseExistingServer:true,timeout:120_000},
});
