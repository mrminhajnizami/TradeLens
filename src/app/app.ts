import { Component, DestroyRef, ElementRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { LucideAngularModule } from 'lucide-angular';
import { filter } from 'rxjs';
import { Workspace, type Theme } from './workspace';
import { dateOnly, enumValue, number, workspaceGroups, type Entry } from './model';
import { schemas } from './schema';
import { profit } from './finance';
import { priceMovements } from './price-history';
import { importSamples } from './import-samples';

const glossary:Record<string,string> = {
  'Product hunting':'Exploring potential products to sell. Product research evaluates a specific idea with evidence.',
  'Demand':'Observed interest or sales for an item over a specified period.',
  'Competition':'The sellers and listings vying for the same customers.',
  'Sell-through rate':'A metric whose denominator varies by data source. Sales divided by active listings is a demand-to-listing ratio in this workspace.',
  'BSR':'Best Sellers Rank is a relative sales rank within an Amazon category.',
  'Watchers':'Marketplace users tracking a listing where that metric is available.',
  'MOQ':'Minimum order quantity required by a supplier.',
  'Landed cost':'The total cost of acquiring and delivering an item to its intended destination.',
  'Gross profit':'Revenue less the cost of goods sold.',
  'Net profit':'Revenue less all applicable costs.',
  'Profit margin':'Profit divided by revenue, expressed as a percent.',
  'ROI':'Profit divided by invested costs, expressed as a percent.',
  'CTR':'Clicks divided by impressions, expressed as a percent.',
  'CPC':'Advertising spend divided by clicks.',
  'CPA':'Advertising spend divided by attributed conversions.',
  'ROAS':'Attributed revenue divided by advertising spend.',
  'ACoS':'Advertising spend divided by attributed revenue, expressed as a percent.',
  'AOV':'Average order value, or revenue divided by the number of orders.',
  'Market concentration':'How much of observed sales comes from a limited number of sellers.',
  'Arbitrage':'Buying an item in one market and reselling it in another for a potential profit.',
  'Wholesale':'Buying stock from a business supplier, often in quantity.',
  'Retail':'Selling goods to the end customer.',
  'Manufacturer':'A business that produces goods.',
  'Dropshipping':'Using a supplier to ship orders to customers after purchase, subject to marketplace sourcing rules.',
  'Fulfillment':'The process of storing, packing, and delivering an order.',
};
interface Alert {id:string; row:Entry; label:string;}
@Component({
  selector:'tl-root',imports:[RouterOutlet,RouterLink,RouterLinkActive,FormsModule,LucideAngularModule],
  templateUrl:'./app.html',
})
export class App {
  readonly store = inject(Workspace);
  private readonly router = inject(Router);
  readonly groups = workspaceGroups;
  readonly themes:Theme[] = ['light','dark','system'];
  readonly path = signal(this.router.url);
  readonly collapsed = signal(localStorage.getItem('tradelens-sidebar') === 'collapsed');
  readonly drawer = signal(false);
  readonly expanded = signal<Record<string,boolean>>({});
  readonly menu = signal<'theme'|null>(null);
  readonly welcome = signal(['/', '/dashboard', '/dashboard/'].includes(
    new URL(document.baseURI).pathname === '/' ? location.pathname : location.hash.slice(1).split('?')[0] || '/',
  ) && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  readonly guideTab = signal<'workflows'|'glossary'>('workflows');
  readonly samples = importSamples;
  readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  readonly panel = signal<'search'|'help'|'notifications'>('search');
  readonly query = signal('');
  readonly typed = signal('');
  readonly glossary = computed(() => Object.entries(glossary).filter(item => item.join(' ').toLowerCase().includes(this.query().toLowerCase())));
  readonly results = computed(() => {
    const query = this.typed().trim().toLowerCase();
    const all = this.store.visible();
    const recent = this.store.prefs().recent;
    const matches = query ? all.filter(row => Object.values(row.values).some(value => String(value ?? '').toLowerCase().includes(query))).slice(0,30) :
      recent.map(id => all.find(row => row.id === id)).filter((row):row is Entry => !!row).slice(0,8);
    const groups = new Map<string,Entry[]>();
    for (const row of matches) groups.set(row.collection,[...(groups.get(row.collection) ?? []),row]);
    return [...groups.entries()].map(([collection,rows]) => ({name:schemas[collection]?.title ?? collection,rows}));
  });
  readonly alerts = computed<Alert[]>(() => {
    const today = dateOnly();
    const deadline = new Date(); deadline.setDate(deadline.getDate()+14);
    const soon = dateOnly(deadline);
    const alerts:Alert[] = [];
    for (const row of this.store.visible()) {
      const values = row.values;
      const title = enumValue(values['name']);
      const due = enumValue(values['due']);
      const expiry = enumValue(values['expiry']);
      const append = (label:string) => alerts.push({id:row.id+':'+label,row,label});
      if (row.collection === 'tasks' && due && due <= today && values['status'] !== 'Completed') append((due < today ? 'Overdue task: ' : 'Task due today: ')+title);
      if (row.collection === 'orders' && due && due <= soon && !['Dispatched','In transit','Delivered','Cancelled','Returned','Refunded'].includes(enumValue(values['status']))) append('Dispatch deadline '+due+' · '+title);
      if (row.collection === 'documents' && expiry && expiry <= soon) append('Agreement expiry '+expiry+' · '+title);
      if (row.collection === 'account-health' && due && due <= soon) append('Account evaluation '+due+' · '+title);
      if (row.collection === 'inventory' && (this.store.stock(row.id)?.available ?? 0) <= (number(values['reorder']) ?? 0)) append('Low stock · '+title);
      if (row.collection === 'products' && values['status'] !== 'Archived' && values['status'] !== 'Draft') {
        const margin = profit(values)?.margin;
        if (margin != null && margin < this.store.prefs().targetMargin) append('Estimated margin below target · '+title);
        if (values['compliance'] === 'Failed') append('Compliance review required · '+title);
      }
    }
    for (const movement of priceMovements(this.store.entries('price-history'),this.store.prefs().priceAlert,'up')) {
      const label = 'Supplier price increased '+movement.change!.toFixed(1)+'% · '+this.label(movement.row);
      alerts.push({id:movement.row.id+':supplier-price',row:movement.row,label});
    }
    return alerts;
  });
  readonly unread = computed(() => this.alerts().filter(alert => !this.store.prefs().read.includes(alert.id)).length);
  readonly periods = ['Last 30 Days','Last 7 Days','Last 90 Days','All Time'];
  readonly period = this.store.dashboardPeriod;
  private searchTimer?:ReturnType<typeof setTimeout>;

  constructor() {
    if (this.welcome()) {
      const timer = setTimeout(() => this.welcome.set(false), 920);
      inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    }

    this.router.events.pipe(filter(event => event instanceof NavigationEnd)).subscribe(event => {
      this.path.set(event.urlAfterRedirects.split('?')[0]);
      this.drawer.set(false); this.menu.set(null);
      if (this.dialog()?.nativeElement.open) this.dialog()?.nativeElement.close();
      window.scrollTo(0,0);
    });
  }
  label(row:Entry) {return enumValue(row.values['name'],'Untitled');}
  active(path:string) {return this.path() === '/'+path || this.path().startsWith('/'+path+'/');}
  toggleSidebar() {
    if (matchMedia('(max-width: 760px)').matches) {this.drawer.update(value => !value); return;}
    this.collapsed.update(value => !value);
    localStorage.setItem('tradelens-sidebar',this.collapsed()?'collapsed':'open');
  }
  toggleGroup(name:string) {
    if (this.collapsed()) this.toggleSidebar();
    this.expanded.update(state => ({...state,[name]:!(state[name] ?? true)}));
  }
  groupOpen(name:string) {return this.expanded()[name] ?? true;}
  open(panel:'search'|'help'|'notifications') {
    this.menu.set(null);
    this.panel.set(panel);
    if (panel === 'help') this.guideTab.set('workflows');
    this.updateQuery('');
    this.typed.set('');
    const dialog = this.dialog()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
    if (panel === 'search') requestAnimationFrame(()=>dialog?.querySelector('input')?.focus());
  }
  updateQuery(query:string) {
    this.query.set(query);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(()=>this.typed.set(query),130);
  }
  setPeriod(period:string) {
    this.period.set(period);
  }
  backdrop(event:MouseEvent) {
    if (event.target === this.dialog()?.nativeElement) this.dialog()?.nativeElement.close();
  }
  alertIds() { return this.alerts().map(alert => alert.id); }
  async mark(ids:string[]) {
    try {await this.store.settings({read:[...new Set([...this.store.prefs().read,...ids])]});}
    catch (error) {this.store.notify(error,true);}
  }
  @HostListener('document:keydown',['$event'])
  keyboard(event:KeyboardEvent) {
    if (this.welcome()) {
      this.welcome.set(false);
      if (event.key === 'Tab') return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {event.preventDefault();this.open('search');}
    if (event.key === 'Escape') {this.menu.set(null);this.drawer.set(false);}
  }
}
