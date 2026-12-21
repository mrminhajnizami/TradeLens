# Pakistan workbook and Courier Management

## Import the Pakistan workbook

Open **Hunting Sheet → Import**, then choose **Pakistan_20_Products_Sorted_TradeLens.xlsx**. TradeLens recognizes the workbook format from its headers. From another Hunting Sheet template, the preview proposes a separate **Pakistan Product Hunting** sheet. Select **Import products** after reviewing the preview. The grid shows all 20 products in research rank order.

The Pakistan template uses the workbook's 37 fields in its original order. Product IDs from the workbook stay separate from TradeLens record IDs. Imported figures and statuses remain available alongside the live TradeLens calculations. Listed sales evidence remains separate from monthly sales when the observation period is unknown.

## Courier workflow

- Open **Orders and Fulfillment → Courier Management & Performance**. Use **New sheet** to choose a rate comparison, agreement, performance, COD reconciliation, return analysis, pickup or blank template. Sheets start empty. All use the standard columns, filters, defaults, CSV/XLSX import and export, duplicates and archive tools.
- Enter negotiated rates and quote terms. For volumetric calculation, enter weight in grams and dimensions in centimeters. If the carrier quotes its divisor as cubic centimeters per kilogram, divide it by 1,000 before entering it. The tariff uses the greater weight, rounded to the configured gram interval. Additional charges apply per interval above 1 kg. Percentage fuel applies to service fees and percentage GST applies after fuel. Review your contract if it uses a different basis. Set a zero charge explicitly when the courier waived it.
- Attach an agreement or pickup receipt from the saved record. Use **Use quote in product costing** to copy the estimate into a costing scenario. The quote remains intact. For a courier return, use **Confirm return condition** to open the linked business return workflow. Courier observations by themselves do not restore stock or mark an order delivered.
- Use **Reconcile courier COD** on a saved COD order to add a receipt. Allocate each amount to an order. Installments can use different bank references. Several orders can share a bank transfer and batch reference. Select lines and use **Bulk edit → Apply transfer to selected lines** to assign the reference and date. Keep the bank transfer total on one line per batch. The dashboard shows unallocated or conflicting amounts. Imports can map order IDs or uniquely match order names or tracking numbers.
- Enter the same expected deductions for all installments of an order. **Charges paid separately** reduces the deductions on the bank settlement. Withholding stays separate from operating expenses. The P&L uses the order charge when recorded, or the charge on one reconciliation line when missing. Receipts affect cash flow on their payment dates and do not recognize additional sales. Orders with prior consolidated payments stay in that ledger until their settlement history is reconciled.
- The comparison dashboard shows entered quote rates, observed cost and delivery performance, and reconciled COD balances. Observed delivery outcomes should be mutually exclusive. Rankings require equivalent observation windows, markets and currencies, complete core data, and at least ten finalized parcels per courier. The chart shows the recorded observation for each period and city. No carrier API or live courier rates are required.

## Storage and release

IndexedDB stays at version 2. JSON backups include courier records and user-owned attachments. Existing Supabase applications need migration **0005_courier_management.sql** after **0004_business_sheets.sql**. Both migrations can be tested before publishing. Existing netlify declarations and sign-in configuration continue to apply. The candidate preview uses its own local workspace. Imports in that preview do not change your production data.

## Verification

- The supplied Pakistan workbook preview showed 20 valid rows and zero errors. All 20 product names and source IDs matched the workbook in rank order, and records remained visible after refresh. Monthly sales stayed blank throughout.
- The production build compiled successfully. Calculation tests checked 23 cases. Browser checks covered sheet isolation, the workbook import, COD installments, bank allocations, rate calculations, the performance chart, and application regressions. All three courier browser cases passed after correcting a test selector.
- The SQL migration passed isolated PostgreSQL checks for tenant permissions, duplicate receipt prevention, multiple installments and conflicting settlement terms. The production Supabase database has not been migrated by this update. The Netlify production site still serves its previously published build.
