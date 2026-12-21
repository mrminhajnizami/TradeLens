# TradeLens business sheets

Open **Hunting Sheet → New sheet → Own Website — Pakistan**. The starting model uses PKR, a zero marketplace fee, Rs. 300 for Meta ads per delivered order, Rs. 250 for outbound courier, Rs. 35 for packaging, Rs. 50 for inbound freight, Rs. 65 for RTO and Rs. 25 for overhead. The 4% reserve is an editable modeling assumption. The target margin starts at 20%.

## Research and operating records

- **Research.** Enter sourcing cost, selling price and demand evidence. Choose the fields you need in Manage columns. Estimated results and evidence completeness are assessed separately. Use a saved row’s **More row actions** to link supplier research, competitor observations, a costing scenario or a Meta test. Approval and rejection are explicit. The corresponding board retains a linked decision, and Return to research reopens the source.
- **Sourcing and costing.** Record each offer as a separate scenario linked to the same product. Compare offers in Supplier Comparison. PKR and sourcing templates use profit divided by all modeled costs for ROI. Rates use selling revenue. A marketplace amount override replaces its rate and fixed fee. A delivered-order acquisition cost replaces the estimate’s other ad costs.
- **Inventory.** Create a stock item from an approved product, then record purchases and receipts in Inventory Management. Its movement ledger supplies the stock register. Date, unit cost and purchase reason make a receipt eligible for recorded cash outflows. Stock value uses the item's recorded unit landed cost for available and reserved units.
- **Meta Ads Testing.** Enter observed counts and actual spend. Delivered CAC uses delivered orders, and delivered ROAS uses delivery-attributed revenue. Review overlapping campaign and creative observations separately. Enter each observation’s spend once when using Dashboard totals.
- **Orders and COD Tracking.** Keep one order record when its delivery or settlement changes. Use **Record COD settlement** to record the collected value, settled value, date and reference. The courier template can hold orders moved from another sheet. Each order supports one consolidated settlement. Store customer details only where needed. Local browsers and exported files keep any customer information outside Supabase.
- **Returns and Refunds.** Start a linked return and enter recovered and damaged units separately. Resolve the return to post recoverable units to stock. Each order supports one return record. Resolved amounts and stock quantities are locked. Record necessary corrections separately. A legacy order marked Returned can already have a stock return. TradeLens guards against restoring it again.
- **Profit and Loss.** Add a period and reporting currency. Sales are earned on delivery and refunds are recognized on the recorded return date. Only delivered units contribute to COGS, with sellable returns reversing their recorded cost. Inventory purchases are tracked as cash outflows. COD settlements and outstanding amounts are separate from revenue. Use Expenses for actual advertising costs and mark amounts already included in order costs. Optional expense fields contribute no recorded amount when blank. Recorded cash flow covers entered amounts and does not reconcile bank deposits.

## Sheet tools and spreadsheet files

The modules use one sheet editor. Save the layout and defaults as a template. New sheets and structure duplicates start empty. Copies of orders, movements, returns and ad observations are reference snapshots excluded from operational totals. Review inherited defaults or apply a new value to selected rows after confirmation. Zero is a valid override. Changing a row’s currency removes inherited amounts from the previous currency.

Imports show the selected worksheet, mapping, values and errors. Unmatched headers are kept as custom fields by default. The Pakistan template treats a raw value of 4 as 4 percentage points, including when its Excel cell is percentage-formatted. Fractional percentage-formatted cells use normal Excel conversion. Imported costing figures are kept for comparison with calculated results.

Append skips exact duplicates. Merge updates matching SKUs or names within the current sheet and protects fields absent from the mapping. Replace is confirmed, limited to the current sheet, and blocked when linked records would be removed. Use append for movements, orders and returns. Import stock-linked orders or returns as Pending, then post the status after review.

Cloud sheet drafts are stored in the current browser, scoped by account and sheet. When connectivity returns, use **Save changes** to synchronize. Revisions are checked before saving. Opening a cloud workspace in a fresh offline browser still requires an online sign-in.

## Deploy and configure Supabase

1. Export a JSON backup. For Supabase, back up the database and exercise the migration in a disposable project first.
2. Projects with migrations 0001 through 0003 applied need only **0004_business_sheets.sql**. Fresh projects apply all four in order. Migration 0004 keeps the existing IDs and rows, extends the collection constraint, adds owner-scoped ledger checks and updates the sheet transaction function. The previous three-argument calls still work.
3. Run **npm ci** and **npm run build**. Netlify uses the existing configuration and publishes **dist/tradelens/browser**. For a manual deploy, upload the contents of that directory to the existing site. Verify deep URLs after publishing.
4. Use your project URL and publishable key in **public/cloud.json** for cloud mode. An empty configuration starts a local workspace. Keep service-role keys server-side. Verify login, password reset and cross-device sync using a test account.
5. The core tools use manual inputs and require no paid API. See the deployment guide for the documented free-plan quota snapshot and provider links. [Deployment and free-plan limits](deployment.md)

Offline data still uses IndexedDB version 2. Backups carry the original IDs, new collections, sheet definitions and custom templates.

## Verification and rollout status

- The Netlify production build and ZIP integrity check passed. The full browser suite passed 40 tests, and all 19 calculation tests passed.
- Browser checks covered named sheet isolation across eleven modules, light and dark themes, structure and record copies, default inheritance and explicit zero, worksheet mapping and export, confirmed merge and replace, approval and return to research, and duplicate stock and refund prevention.
- An isolated browser profile created, backed up and restored all 22 collections. Same-origin upgrade checks confirmed that an existing record remained available.
- The earlier DS Product Research workbook passed its Australian and USA import checks. A separate generated Pakistan workbook verified 20 rows, links, custom data, calculation discrepancies and a rate of 4 percentage points. The Pakistan workbook mentioned in the brief was unavailable for testing.
- The SQL migration passed owner isolation, relationship, conflict, stock and duplicate-return checks in a test database. A simulated Supabase API verified sign-in, cross-device reload and reconnection of an offline draft. Signed-in writes against the production Supabase project were outside this verification.
- The code is on the business-sheets branch. The production database migration and Netlify publication are pending. The release requires no paid service.
