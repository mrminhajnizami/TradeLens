export type Value = string | number | boolean | null;
export type Values = Record<string, Value>;
export interface Entry {
  id: string;
  collection: string;
  created: string;
  updated: string;
  values: Values;
  demo?: boolean;
}
export const statuses = ['Draft', 'Researching', 'Needs more information', 'Shortlisted', 'Approved', 'Rejected', 'On hold', 'Listed', 'Archived'];
export const markets = ['USA', 'UK', 'AUS', 'Germany', 'Spain', 'France', 'Italy', 'Canada', 'UAE', 'Pakistan', 'Poland'];
export const platforms = ['eBay', 'Amazon', 'Etsy', 'Shopify', 'Walmart', 'WooCommerce', 'Own Website', 'Custom Web Store', 'Meta'];
export const currencies = ['USD', 'GBP', 'AUD', 'EUR', 'CAD', 'AED', 'PKR', 'PLN'];
export const flags: Record<string, string> = {USA:'🇺🇸', UK:'🇬🇧', AUS:'🇦🇺', Germany:'🇩🇪', Spain:'🇪🇸', France:'🇫🇷', Italy:'🇮🇹', Canada:'🇨🇦', UAE:'🇦🇪', Pakistan:'🇵🇰', Poland:'🇵🇱'};
export const currencyFor: Record<string, string> = {USA:'USD', UK:'GBP', AUS:'AUD', Germany:'EUR', Spain:'EUR', France:'EUR', Italy:'EUR', Canada:'CAD', UAE:'AED', Pakistan:'PKR', Poland:'PLN'};
export const workspaceGroups = [
  {name:'Research',primary:6,links:[
    ['hunting-sheet','Hunting Sheet','list'],['products','Product Database','layers'],['research','Product Research','search'],
    ['competitor-research','Competitor Research','chart-no-axes-column-increasing'],['approved-products','Approved Products','circle-check'],
    ['rejected-products','Rejected Products','x'],['product-comparison','Product Comparison','arrow-right-left'],
    ['competitors','Competitor Analysis','chart-no-axes-column-increasing'],['market-comparison','Market Comparison','globe'],
    ['business-models','Business Models','briefcase-business'],['risks','Risk Assessments','shield-alert'],['notes','Research Notes','notebook-pen'],
  ]},
  {name:'Sourcing and Costing',primary:3,links:[
    ['supplier-research','Supplier Research','truck'],['product-costing','Product Costing','calculator'],['suppliers','Suppliers','users'],
    ['quotes','Supplier Quotations','receipt'],['supplier-comparison','Supplier Comparison','arrow-right-left'],['price-history','Price History','chart-line'],
    ['documents','Agreements and Documents','files'],
  ]},
  {name:'Inventory',primary:2,links:[
    ['inventory-sheets','Inventory Management','package'],['inventory','Inventory','box'],['movements','Stock Movements','arrow-right-left'],
  ]},
  {name:'Marketing',primary:2,links:[
    ['meta-ads-testing','Meta Ads Testing','megaphone'],['advertising','Advertising Analytics','chart-column'],['listings','Listings','list'],
    ['account-health','Account Health','heart-pulse'],
  ]},
  {name:'Orders and Fulfillment',primary:4,links:[
    ['orders-cod','Orders and COD Tracking','shopping-bag'],['returns-refunds','Returns and Refunds','arrow-right-left'],['courier-management','Courier Management & Performance','truck'],['orders','Orders','clipboard-list'],
    ['clients','Clients and Stores','store'],['tasks','Tasks and Reminders','list-todo'],
  ]},
  {name:'Finance',primary:3,links:[
    ['profit-loss','Profit and Loss','chart-line'],['expenses','Expenses','receipt'],['reports','Reports','clipboard-list'],
    ['calculator','Profit Calculator','calculator'],['sales','Sales Analytics','chart-column'],['exchange-rates','Exchange Rates','globe'],
  ]},
];
export function number(value: Value | undefined): number | null {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
export function amount(value: number | null, currency: Value | undefined): string {
  if (value === null) return 'Not provided';
  try {
    return new Intl.NumberFormat('en', {style: 'currency', currency: String(currency || 'USD'), currencyDisplay: 'narrowSymbol',...(currency==='PKR'?{minimumFractionDigits:2,maximumFractionDigits:2}:{})}).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency || ''}`.trim();
  }
}
export function enumValue(value: Value | undefined, fallback = ''): string {
  return value == null || value === '' ? fallback : String(value);
}
export function dateOnly(date = new Date()): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}
export function createEntry(collection: string, values: Values, previous?: Entry): Entry {
  const now = new Date().toISOString();
  return { id: previous?.id ?? crypto.randomUUID(), collection, created: previous?.created ?? now, updated: now, values, demo: previous?.demo };
}
