import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Workspace } from './workspace';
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

@Component({selector:'tl-guide',imports:[RouterLink,FormsModule,LucideAngularModule],templateUrl:'./guide.html'})
export class Guide {
  readonly store=inject(Workspace);
  readonly samples=importSamples;
  readonly guideTab=signal<'workflows'|'glossary'>('workflows');
  readonly query=signal('');
  readonly glossary=computed(()=>{
    const query=this.query().trim().toLowerCase();
    return Object.entries(glossary).filter(entry=>entry.join(' ').toLowerCase().includes(query));
  });
}
