# TradeLens functional audit — before changes

Scope includes the Angular routes, all declared record schemas, the IndexedDB and Supabase workspace adapter, the finance and sales services, workbook import/export, and the existing regression suite. Production account data was not inspected or altered. Static findings are distinguished from integration tests.

| Module | Classification | Finding and planned scope |
| --- | --- | --- |
| Dashboard and activity | Confirmed bug | The researched count and chart count every product, including drafts. The chart imposes a minimum line scale of 60. Approval series uses creation dates and current approval status. Relabel the current-status series and derive research stages from actual evidence. |
| Product Database and Research | Confirmed bug / usability | Missing optional costs are zero in estimates without a costing label. A single high margin may normalize to 100 with only 25% of scoring weight assessed. Research forms link products but do not reuse saved values. Add coverage and an evidence-based verdict with explicit, safe reuse of saved details. |
| Hunting Sheet | Already implemented / missing mapping | Per-sheet defaults, row persistence, exports and independent sheets exist. Monthly sales imports need aliases that preserve the distinction between units and sold listings. |
| Product and Market Comparison | Confirmed bug / usability | Product scores use current scoring settings rather than the record's saved scoring version. Mixed currencies are displayed side by side, and existing manual FX only handles a selling-price row. Show coverage and compare money only after valid conversion. |
| Suppliers and Quotes | Missing functionality | Multiple supplier quotations already use stable product and supplier references. Product-scoped comparison uses supplier master values rather than its quotes. Add store age and transparent evidence checks using existing JSON record fields. |
| Competitors | Missing functionality | Existing fields cover observed pricing, stock-related data, sales and feedback. Separate seller age and customer shipping from listing date and own costs. Provide observations and compare same-market, same-currency totals. |
| Price History and FX | Already implemented | Recorded observations and manual quotes are grouped by product, supplier, market and currency. Exchange rates must be dated and positive for comparative money. No live feeds. |
| Calculator and scenarios | Already implemented / usability | Decimal math is shared across calculators. Existing monetary overrides replace their related rate and fixed component. Expose costing assumptions and distinguish break-even from strictly positive profit. |
| Business Models and comparison | Already implemented | It compares entered ownership, fulfillment, investment and risk. Expected margin here is user-entered. |
| Risks and Documents | Already implemented | Linked risk records already block approval for critical or failed compliance. Supplier documents are independent, optional private attachments. Avoid treating missing reviews as passed. |
| Inventory, Movements and Orders | Already implemented | Stock is derived from a movement ledger with availability checks. Dispatch links to orders. Existing actual order profit and returns are separate from research estimates. |
| Active Listings | Usability | Existing title checks, copy helpers and missing-field list are useful. Product reuse can prefill reusable listing fields without copying a competitor URL. Listing publication remains manual. |
| Expenses, Advertising, Account Health | Already implemented | Existing actual cost, advertising ratios, capacity checks and account snapshots remain separate from research estimates. |
| Reports and Sales Analytics | Already implemented / usability | Segregates actual order figures by currency. Product and research report previews lack contextual research outputs. Add computed fields without changing sales accounting. |
| Clients, Tasks, Notes | Already implemented | Organizes relationships, work queues and evidence. Findings and recommendations do not automatically create tasks. |
| Settings, Auth, Storage, imports and backup | Already implemented / verification needed | Existing IndexedDB and cloud configuration, import/export and backups remain the source of truth. Run isolated local and cloud contract checks without migration or user account access. |
| User Guide | Usability | Extend the existing searchable guide with formulas, sources, limitations and next steps. |

The planned changes reuse existing components, data relationships and JSON record storage. Live marketplace data, new tables, new paid services and redesigned screens are outside this implementation.
