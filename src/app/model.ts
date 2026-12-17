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
export const platforms = ['eBay', 'Amazon', 'Etsy', 'Shopify', 'Walmart'];
export const currencies = ['USD', 'GBP', 'AUD', 'EUR', 'CAD', 'AED', 'PKR', 'PLN'];
export const flags: Record<string, string> = {USA:'🇺🇸', UK:'🇬🇧', AUS:'🇦🇺', Germany:'🇩🇪', Spain:'🇪🇸', France:'🇫🇷', Italy:'🇮🇹', Canada:'🇨🇦', UAE:'🇦🇪', Pakistan:'🇵🇰', Poland:'🇵🇱'};
export const currencyFor: Record<string, string> = {USA:'USD', UK:'GBP', AUS:'AUD', Germany:'EUR', Spain:'EUR', France:'EUR', Italy:'EUR', Canada:'CAD', UAE:'AED', Pakistan:'PKR', Poland:'PLN'};
export const workspaceGroups = [
  {name: 'Product Intelligence', links: [
    ['products','Product Database','layers'],['hunting-sheet','Hunting Sheet','list'],['research','Product Research','search'],['product-comparison','Product Comparison','arrow-right-left'],
    ['competitors','Competitor Analysis','chart-no-axes-column-increasing'],['market-comparison','Market Comparison','globe'],['calculator','Profit Calculator','calculator'],
    ['business-models','Business Models','briefcase-business'],['risks','Risk Assessments','shield-alert'],
  ]},
  {name: 'Sourcing', links: [
    ['suppliers','Suppliers','truck'],['supplier-comparison','Supplier Comparison','arrow-right-left'],['price-history','Price History','chart-line'],
    ['documents','Agreements and Documents','files'],
  ]},
  {name: 'Operations', links: [
    ['inventory','Inventory','package'],['orders','Orders','shopping-bag'],['expenses','Expenses','receipt'],['listings','Listings','list'],
    ['sales','Sales Analytics','chart-column'],['advertising','Advertising Analytics','megaphone'],['account-health','Account Health','heart-pulse'],
  ]},
  {name: 'Management', links: [
    ['reports','Reports','clipboard-list'],['tasks','Tasks and Reminders','list-todo'],['clients','Clients and Stores','store'],['notes','Research Notes','notebook-pen'],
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
    return new Intl.NumberFormat('en', {style: 'currency', currency: String(currency || 'USD'), currencyDisplay: 'narrowSymbol'}).format(value);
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
