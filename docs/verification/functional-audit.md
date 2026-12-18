# TradeLens functional audit and verification

Read the [initial findings](functional-audit-before.md) for the review completed before implementation. This audit covers the Angular routes, all 20 record collections, financial and decision computations, relational data, IndexedDB, Supabase, spreadsheet portability and the guide. CRUD and restoration coverage includes all 20 collections. Workflow and calculation checks are identified separately below.

## Findings and delivered changes

| Module | Issue and classification | Root cause | Change and verification | Remaining limitation |
| --- | --- | --- | --- | --- |
| Dashboard | **Confirmed bug** · Drafts counted as researched. Small volumes used a chart scale of 60. **Usability** · Partial scores and costs appeared final. | Headline used all catalog records. Chart imposed a static minimum. The table discarded scoring coverage and cost review state. | Count products hunted, show research stages and status, use integer scales from the actual series, mark preliminary estimates and show provisional coverage. Browser test used three products, checked numeric chart ticks and distinguished zero sales from unknown. | Charts bucket by addition date. The approved series uses current status for each cohort. A product with one complete market study can still need research in another market. |
| Product Database and Research | **Confirmed usability issue** · A score of 100 could reflect profitability alone. A selected product left reusable fields blank. | Weights were normalized against assessed factors. The relation selected an ID only. | Show quality, evaluated weights, completeness, manual confidence, evidence type/dates, separate risk checks, ratio, verdict and next action. Add explicit fill of blank fields from a linked product with same-context checks for pricing. Unit and browser tests cover incomplete, complete, zero, low-margin, negative and different-market cases. | A suggested decision is advisory. Existing recorded approvals and the existing approval action are retained. Seller data and evidence quality depend on the user. |
| Hunting Sheet | **Missing functionality** · Distinct sales and count headers could be confused. **Already implemented** · Independent tabs, templates, defaults and workbook preview. | Sales windows and sold listing counts are separate measurements. Old sheet column sets may predate the new fields. | Recognize monthly sales, last 30-day sales and sold listing counts separately. Make them available in Manage Columns, plus cost review and minimum profitable price. Check old sheets, defaults, formulas, import modes, links, browser restarts and workbook exports. | Exact workbook duplicates are skipped. Excel prices, calculated values and imported source notes reflect the worksheet. Supplier delivery/tax totals retained as reference fields require review before using them as costs. |
| Product Comparison | **Confirmed bug** · Score could use current settings rather than the record’s saved score version. **Usability** · Missing evidence was hard to judge. | The comparison calculated independently from the editor. | Use the saved scoring version when available and the common research assessment. Display missing evidence, assessed metrics and costing state. Verified comparison against seeded product and research records. | No overall winner. Ratios and percentages remain in their original research context. |
| Market Comparison and Exchange Rates | **Usability** · Original prices can look comparable across currencies. | Original values have distinct units. The manual conversion row relied on dated inputs. | Highlight monetary values only within one currency or on the converted selling-price row with applicable rates. Select latest positive rate on or before the observation date. Tested USD and GBP with a future rate ignored. | Rates are manually supplied and directional. Other monetary rows retain original currency. No live rates. |
| Suppliers and Quotations | **Confirmed bug** · Selecting a product used supplier master costs. **Missing functionality** · Store age and evidence coverage. | Selection did not change the source collection. Supplier inputs lacked a registration date and several evidence fields. | Use product-specific quotations, with separately recorded currency, item cost and shipping. Display whole months since opening, manual reliability and five documented checks. Tests include two quotes for one product and an unrelated quote, zero values and date boundaries. | Supplier ratings, stock, agreement status and authorization are entered manually. A product-specific quote does not certify a supplier. |
| Competitor Analysis | **Missing functionality** · Limited side-by-side observations. | Existing records focused on sampled listing prices and sales plots. | Add registration date, listing count and specifications. Reuse the comparison table for delivered price, sales, feedback, delivery and returns. Tests verify delivered price with zero shipping, missing shipping and comparable highlights. | Use matching observation windows and product specifications. Competitor records are sampled observations. |
| Profit Calculator | **Usability** · Break-even and first positive-profit price were indistinguishable. | Break-even is the zero-profit threshold. | Reuse Decimal calculations, expose minimum profitable price and open saved costs through the editor. Tests cover fees, shipping revenue, fixed fees, overrides, ROI and edge cases. | Estimates depend on applicable costs and configured fee bases. Higher-percentage totals can make a target unattainable. |
| Price History | **Already implemented** · Dated observations and change alerts. | The price series partitions by product, market, currency and supplier for sourcing cost. | Reviewed calculation and existing tests for chronological trends, zero baseline and independent suppliers/currencies. | Sparse or missing price history limits trend evidence. |
| Business Models and Comparison | **Already implemented** · Records and side-by-side operational choices. | Investment and expected margin are manual assumptions. | Verified record persistence and retention of a selected model while searching for another. | Business models do not calculate sales or certifications. Use Profit Calculator for estimates. |
| Risks and Documents | **Already implemented** · Stable links, ownership checks and attachments. | Critical risk and failed compliance already affect the approval action. | Include linked high/critical risk and failed compliance in advisory assessments. Unit, restore and SQL tests cover blocking recommendations, attachments and linked records. | Mitigation and verification are user-entered. |
| Inventory and Movements | **Already implemented** · Movement ledger drives balances. | Stock changes derive from transactions and existing order links. | Verified over-allocation rejection, linked persistence, workbook import and restore. | Source stock and movements are manual. |
| Orders and Expenses | **Already implemented** · Order fulfilment, costs and operating expenses. | Historical order values use their recorded prices and assumptions. | Verified CRUD and restore, and sales logic for completed statuses, expenses, refunds and missing cost. | Live store order and inventory synchronization requires a separate integration. |
| Listings | **Usability** · Repeated catalog entry. | Product relation previously provided an ID only. | Reuse saved title, description and category where available. Only copy a blank listing price in the same market, platform and currency. The prefill unit test checks context and protects separately entered values and URLs. | Drafts are copied to the marketplace manually. There is no publication API. |
| Advertising, Account Health | **Already implemented** · Campaign ratios and remaining listing capacity. | Calculated ratios require usable denominators. Capacity uses recorded limit and active count. | Tested advertising ratios, all-collection persistence and restoration. Account capacity arithmetic checked in source. | Campaign attribution and account figures are manual snapshots. |
| Reports and Sales Analytics | **Usability** · Product reports did not carry decision context. | Existing reports exported raw list columns. | Product and research previews and exports now include profit estimate, costing state, completeness and verdict. Verified preview and CSV/XLSX/PDF export, plus separate actual-order sales totals. | Comparisons can only assess the fields present in the selected records. |
| Clients, Tasks, Notes | **Already implemented** · Linked work organization and evidence capture. | The links use collection-scoped IDs. | Verified all collections round-trip with their links. Reviewed filters and task notification logic. | Tasks and notes are user-created, and reminders appear in the app. |
| Auth, Settings, storage and backups | **Already implemented** · Independent local/cloud modes and portable records. | IndexedDB and Supabase store JSON record values and preferences in the existing schemas. | Verified restart, same-origin upgrade, backup restore, duplicate handling, conflicts and write failures in isolated browser profiles. Simulated Supabase sync across two profiles. Exercised existing SQL migrations against an isolated PostgreSQL-compatible database for owner isolation, relationships and atomic sheet updates. | Signed-in production cross-device writes were not exercised against the owner's data. Local records depend on the browser profile and origin. |
| User Guide | **Usability** · Comparison entries lacked interpretation and practical input sources. | Guide emphasized navigation. | Expanded practical instructions, sources, scoring, worked examples and next actions. Existing guide search and import navigation covered by browser tests. | Marketplace policy and fee verification remains manual. |

## What you enter and what TradeLens generates

| Module | Information you enter or choose | Outputs and how to use them |
| --- | --- | --- |
| Dashboard | Date window, market and status filters. Product and supplier records come from their modules. | Products hunted, researched, awaiting supplier validation, approved/rejected/listed status, estimated average margin, chart and next actions. |
| Hunting Sheet | Name, source/listing URLs, market and currency, item prices, fees, advertising, shipping and tax. Add custom fields, sheet defaults, formulas, import mappings or filters. | Mapped spreadsheet grid, per-unit costs, profit, margin, ROI, break-even and target price. Review imported versus calculated amounts and export selected data. |
| Product Database | Catalog identifiers and URLs, market, client/store and base costs. Add advanced demand, competition, supply and evidence fields where available. | Catalog views, linked research, forecast profitability, quality score, completeness, verdict and evidence gaps. |
| Product Research | Linked product, separate marketplace/country/currency, dated monthly sales, active listings, source, demand trend, competition, supplier evidence, costs, risk, compliance and confidence. | Exact zero versus unknown, observed sales per active listing, weighted factor points, gaps, costs, confidence and advisory verdict. |
| Product Comparison | Select catalog products and optionally Differences only. | Side-by-side original figures and indications for individually comparable metrics. Inspect evidence and cost review before acting. |
| Market Comparison | Select a product and related research records. Choose a comparison currency and enter dated manual rates. | Original prices, dated converted selling price, estimated profit and ROI, non-price evidence, completeness and assessment. |
| Competitors and comparison | Product, seller and listing URLs, market, currency, listed price, customer shipping, recent/lifetime sales, feedback, account start, delivery, returns and specifications. | Observed delivered price, seller account age, sampled sales/price charts and side-by-side comparisons. |
| Supplier Management | Store and product URLs, opening date, type, country, MOQ, product rating, feedback, reviews/orders, terms, reliability, tracking, availability, agreements, invoices, contact and response. | Store age in full months, manual verification and a checklist summary with missing supplier evidence. |
| Supplier Quotations and Comparison | Product and supplier IDs, quote price, shipping, currency, MOQ, tiers, expiry and preference. | Product-specific quote selection, landed quote cost, indicative profit using saved catalog economics, delivery and supplier comparisons. |
| Price History | Dated observations for a product, market, currency and supplier. Enter source price and selling price separately. | Comparable time series and sourcing price movement alerts. |
| Profit Calculator | Selling price, sourcing, shipping revenue/cost, fees, advertising, taxes, allowances, investment basis, quantity, target margin and scenario settings. | Revenue, cost, ROI/margin, net/unit profit, landed-cost inputs, break-even, minimum profitable price, target price, maximum sourcing cost and hypothetical results. |
| Exchange Rates | Source and target currencies, positive rate and effective date. | Date-matched comparison conversions. Recorded transactional amounts are preserved. |
| Business Models | Model, capital costs, inventory ownership, fulfilment, MOQ, storage, shipping, margin assumption and obligations. | Side-by-side investment, ownership, fulfilment, risk and compliance trade-offs. |
| Risks | Related product, category, severity, compliance, verification, mitigations and evidence. | Product-level advisory warnings and existing critical-risk/failed-compliance approval blocks. |
| Inventory and Movements | Product/SKU, item, location, opening balance as movements, reservations, releases, dispatches, returns and reorder level. | Available and reserved units, stock checks and low-stock attention items. |
| Orders | Reference, product, client, marketplace, dates, unit prices/costs and fees, quantity, stock item, shipment status and actual result where known. | Research estimate sidebar for planned economics, inventory effects for supported status changes, historical order inputs for sales reporting. |
| Listings | Product, listing title, marketplace, description, category, price, quantity, policies and own listing URL. | Missing-field checks, title length/repeated terms, copyable draft text and saved-product prefill. |
| Expenses | Date, scope, amount, category, currency, order/client links and optional attachment. | Expense records, charts and operating expense totals grouped by currency. |
| Sales Analytics | Order and expense data. Select time window, market and client. | Delivered revenue, refunds/returns, order profit inputs, operating expenses and currency-specific totals. |
| Advertising Analytics | Platforms, period, campaign, impressions, clicks, spend, conversions and attributed revenue. | CTR, CPC, conversion rate, ROAS, CPA and ACoS when denominators allow. |
| Account Health | Dated snapshot, limits, active listings, feedback and fulfilment measures. | Remaining listing capacity and historical snapshot trends. |
| Documents | Issuer or related product/supplier, category, dates, status, URL and optional file. | Verified/documented status as entered, linked files and expiry reminders. |
| Clients and Stores | Store/client name, market, currency, contact and notes. | Related catalog and operating records can be filtered together. |
| Tasks and Notes | Due dates, priorities and status. Record observations, tags, sources and stable relationship links. | Outstanding work and reminders, searchable evidence and notes. |
| Reports | Collection and date, market or client filter. | Preview and download CSV, Excel or PDF. Product/research rows include the common financial and decision outputs. |
| Settings, local/cloud and backups | Defaults, score weights and targets, rate presets, appearance, chosen workspace, account or JSON backup. | Persistent settings, dated sync status, portable backups and restore preview. |
| User Guide | Select a topic or search. | Steps, manual data sources, examples, formulas and next actions. |

### Calculation and evidence rules

- Landed cost per unit adds sourcing cost, supplier shipping and fixed tax/duty. The estimate applies percentage expenses to the selected item-price or total-revenue base. A total marketplace fee override replaces that fee's percentage and fixed component. An acquisition cost override similarly replaces percentage and fixed advertising.
- Profit is revenue less entered expenses. Margin is profit divided by revenue. ROI is profit divided by the selected investment base. A zero denominator leaves the ratio unevaluated. The minimum profitable price uses the first 0.01 increment that exceeds zero profit. The break-even display rounds up to the currency increment used by the application.
- The quality score normalizes only the assessed factor weights. Default weights are demand 25, profitability 25, competition 20, supplier 15, delivery 10 and price stability 5. For demand, margin, reliability and stability, points are weight × actual/target with the ratio capped between 0 and 1. For listings and delivery days, the ratio is target divided by the larger of actual and target. Missing inputs remain unscored. Configuration and historical score versions are available in Settings.
- Completeness gives half its weight to score coverage and 10 points each to costing, supplier validation, passed compliance, recorded risk and dated demand evidence. The cost review assumes the user checked relevant expenses, entered currency, and explicitly recorded shipping and marketplace fees. Approval advice additionally requires positive observed sales, profit at or above the margin target, and no blocking risk. Confidence and evidence type come from the user.
- Monthly sales uses recorded monthly units first, then recorded last-30-day units. Sold search results stay separate. Sales divided by active listings is a sample-wide ratio. Zero listings leaves the ratio unavailable.
- Rates, supplier legitimacy, sales and estimated profits require manual review. Market comparison converts selling price using matching directional rates dated no later than the observation. Other money in the comparison retains its recorded currency. Reports keep sales and expenses grouped by currency.

### Scope for future review

Automated marketplace feeds, cross-market currency normalization of all financial metrics, a demand trend inferred from historical series, and automatic review of supplier or compliance evidence require a separate design and data-source review. This release keeps manually recorded evidence, existing data models, and free services.

### All record fields by section

#### Product Database

- **Quick Entry** · Name, Target market, Selling price, Supplier cost, Monthly sales, Product link, Supplier link, Supplier shipping, Marketplace fee (%), Delivery days, Product image URL, Notes, Category, Currency
- **Product information** · SKU, Subcategory, Brand, Condition, Competitor store link, Supplier platform, Description, Specifications, Marketplace, Business model, Tags, Client or store (linked), Favorite, Shortlisted
- **Demand research** · Lifetime sold, Sales in last 7 days, Sales in last 15 days, Sales in last 30 days, Sales in last 60 days, Sales in last 90 days, Monthly sales history, Watchers, Demand trend, Seasonality, External demand score, Research source, Research date, Research confidence, Observation period start, Observation period end, Evidence type
- **Competition research** · Active listings, Unique sellers, Sold listings, Typical competitor price, Competitor recent sales, Seller feedback count, Positive feedback (%), Seller account age (months), Small seller performance, Sample concentration (%), Market saturation
- **Supplier research** · Supplier (linked), Supplier platform, MOQ, Bulk discounts, Supplier reliability (0–100), Supplier feedback (%), Supplier sales, Handling days, Stock availability, Price stability (0–100), Agreement status, Return policy, Sample verification, Product quality
- **Financial research** · Customer shipping revenue, Marketplace fixed fee, Payment fee (%), Payment fixed fee, Advertising (%), Fixed advertising, Packaging, Taxes and duties, Currency conversion costs, Return allowance, Other cost, Percentage fee base, Target margin (%), Marketplace total fee override per unit, International fee (%), Tax rate (%), Platform-related costs per unit, Customer acquisition cost override per unit, Cash on delivery charge, Return-to-origin allowance, ROI investment basis, I reviewed all applicable costs
- **Risk and decision** · Research status, Risk level, Compliance, Supplier evidence validated, Supplier authorization, Inventory ownership, Product authenticity, Intellectual property risk, Restricted category risk, Supplier dependency, Regulatory requirements, Ethical sourcing assessment, Decision rationale, Evidence link, Verification date

#### Product Research

- **Basic information** · Name, Product (linked), Marketplace, Target market, Currency, Selling price, Supplier cost, Supplier shipping, Marketplace fee (%), Monthly sales, Delivery days, Business model, Listing URL, Client or store (linked), Notes
- **Demand research** · Lifetime sold, Sales in last 7 days, Sales in last 15 days, Sales in last 30 days, Sales in last 60 days, Sales in last 90 days, Monthly sales history, Watchers, Demand trend, Seasonality, External demand score, Research source, Research date, Research confidence, Observation period start, Observation period end, Evidence type
- **Competition research** · Active listings, Unique sellers, Sold listings, Typical competitor price, Competitor recent sales, Seller feedback count, Positive feedback (%), Seller account age (months), Small seller performance, Sample concentration (%), Market saturation
- **Supplier research** · Supplier (linked), Supplier platform, MOQ, Bulk discounts, Supplier reliability (0–100), Supplier feedback (%), Supplier sales, Handling days, Stock availability, Price stability (0–100), Agreement status, Return policy, Sample verification, Product quality
- **Financial research** · Customer shipping revenue, Marketplace fixed fee, Payment fee (%), Payment fixed fee, Advertising (%), Fixed advertising, Packaging, Taxes and duties, Currency conversion costs, Return allowance, Other cost, Percentage fee base, Target margin (%), Marketplace total fee override per unit, International fee (%), Tax rate (%), Platform-related costs per unit, Customer acquisition cost override per unit, Cash on delivery charge, Return-to-origin allowance, ROI investment basis, I reviewed all applicable costs
- **Risk and decision** · Research status, Risk level, Compliance, Supplier evidence validated, Supplier authorization, Inventory ownership, Product authenticity, Intellectual property risk, Restricted category risk, Supplier dependency, Regulatory requirements, Ethical sourcing assessment, Decision rationale, Evidence link, Verification date

#### Suppliers

- **Supplier details** · Name, Company, Supplier type, Website or store link, Supplier product link, Store opening date, Platform, Country, City, Contact person, Email, Phone, Categories, Client or store (linked)
- **Sourcing terms** · Reliability rating (0–100), Positive feedback (%), Product rating and scale, Review count, Order count, MOQ, Quoted unit cost, Currency, Shipping per unit, Handling days, Delivery days, Bulk pricing, Shipping options, Payment terms, Return policy, Stock availability, Agreement status, Verification status, Sample order status, Tracking available, Dropshipping support, Commercial invoice available, Response status, Quality assessment, Price stability (0–100), Last contacted, Follow-up date, Favorite, Notes

#### Supplier Quotations

- **Quotation** · Name, Product (linked), Supplier (linked), Supplier cost, Supplier shipping, Currency, MOQ, Bulk tiers, Quotation date, Valid until, Preferred, Notes

#### Competitor Analysis

- **Listing observation** · Name, Product (linked), Target market, Marketplace, Seller store URL, Competitor listing URL, Selling price, Customer shipping cost, Currency, Feedback count, Positive feedback (%), Recent sales, Lifetime sold, Watchers, Listing date, Seller account registration date, Active listings, Delivery days, Return policy, Product specifications, Listing quality, Number of images, Research date, Source, Notes

#### Price History

- **Price observation** · Name, Product (linked), Supplier (linked), Target market, Selling price, Supplier cost, Supplier shipping, Currency, Observation date, Source, Notes

#### Business Models

- **Business model** · Name, Product (linked), Model, Initial investment, Currency, Inventory ownership, Fulfillment responsibility, Supplier agreement, MOQ, Storage cost, Supplier shipping, Expected margin (%), Operational complexity, Risk level, Compliance, Compliance requirements, Notes

#### Risk Assessments

- **Risk assessment** · Name, Product (linked), Risk category, Risk level, Compliance, Evidence link, Verified on, Mitigation, Notes

#### Inventory

- **Stock item** · Name, Product (linked), Supplier (linked), SKU, Storage or fulfillment location, Reorder level, Unit landed cost, Currency, Purchase date, Stock ownership, Notes

#### Stock Movements

- **Stock movement** · Name, Stock item (linked), Movement type, Units, Linked order (linked), Notes

#### Orders

- **Order details** · Order reference, Client or store (linked), Marketplace, Target market, Product (linked), Supplier (linked), Quantity, Order date, Selling price, Supplier cost, Supplier shipping, Other fees per unit, Actual profit (order total), Currency, Order status, Payment status, Return status, Inventory item (linked), Dispatch deadline, Expected delivery, Actual dispatch, Actual delivery, Tracking number, Courier, Notes

#### Listings

- **Listing draft** · Listing title, Product (linked), Marketplace, Client or store (linked), Description, Category, Item specifics, Main image URL, Selling price, Currency, Available quantity, Shipping policy, Return policy, Handling days, Listing URL, Status, Notes

#### Expenses

- **Expense details** · Name, Category, Amount, Currency, Expense date, Client or store (linked), Product (linked), Order (linked), Already included in order costs, Recurring, Receipt URL, Notes

#### Advertising Analytics

- **Campaign observation** · Name, Marketplace, Client or store (linked), Period start, Period end, Currency, Impressions, Clicks, Conversions, Spend, Attributed revenue, Notes

#### Account Health

- **Account snapshot** · Name, Client or store (linked), Seller level, Positive feedback (%), Feedback count, Defect rate (%), Late shipment (%), Unresolved cases, Cancellation rate (%), Listing limit, Current listings, Restrictions, Snapshot date, Next evaluation, Policy warnings, Notes

#### Agreements and Documents

- **Document details** · Name, Type, Supplier (linked), Product (linked), Issue date, Expiry date, Verification, Document URL, Notes

#### Clients and Stores

- **Client and store** · Name, Business name, Store name, Contact name, Email, Phone, Marketplace, Target market, Currency, Notes

#### Tasks and Reminders

- **Task details** · Name, Due date, Priority, Status, Product (linked), Supplier (linked), Client or store (linked), Notes

#### Research Notes

- **Research note** · Name, Note type, Note, Product (linked), Supplier (linked), Client or store (linked), Tags, Source link, Favorite

#### Exchange Rates

- **Manual exchange rate** · Name, Currency, Target currency, Target units per source unit, Effective date, Notes

### Reproducing the verification

Run `npm test` for calculation cases. Build with `npm run build`. Run the Playwright suite against an isolated local-mode copy of the production build. For the update test, set `TRADELENS_PREVIOUS_BUILD` to the previous browser distribution. Use a separate browser profile for failed writes, offline operation and backup restoration.

Workbook regression file: `DS Product Research.xlsx`. Checked that **Ali express AU** has one valid data row, shows a calculation discrepancy, saves AUD, source cost 14, sale price 7.99, and the original eBay item URL, and survives refresh. The source URL stays blank where the worksheet has a missing-link marker. The **USA** tab preview showed 26 valid rows after selecting the amount format.

### Release verification

- Production build completed. All 16 calculation tests and 34 browser tests passed. The collection test created, backed up and restored records from all 20 collections in isolated local profiles.
- Netlify published the release on the existing production site. The live HTML matched the audited build after accounting for Netlify's injected hosting markup. The main bundle and service worker manifest matched byte for byte. All 25 tested deep links resolved.
- A temporary product on the live URL saved, edited and persisted across refresh in an isolated local browser profile. Its dashboard showed preliminary costing and 25% score coverage. A backup restored the edited record successfully into a second isolated profile.
- The live Supabase provider endpoint confirmed Google access and the OAuth request redirected to Google. The production login form displayed the Google button when the real provider response was relayed through the verifier's trusted HTTP client. The sandbox Chromium connection to that endpoint reported a certificate trust error. Anonymous requests for workspace records received HTTP 401.
- Cloud create, edit, reload across two browser profiles and sign-out were exercised using a simulated Supabase API. Owner isolation, relationship checks and atomic preference/record writes passed against the existing SQL migrations in a local PostgreSQL-compatible test database. No signed-in production writes, user-account OAuth consent, or live cross-device synchronization were performed.
- The existing Netlify URL, Supabase configuration and storage schemas were retained. No production user records were edited, reset or migrated. No paid service was added.

[Open TradeLens](https://jovial-beignet-3d3db3.netlify.app/)
