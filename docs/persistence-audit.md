# TradeLens persistence and recovery verification

## Result

The revised production build uses the existing IndexedDB workspace. It requires no login, subscription, or external database. No real business records were opened, changed, or used in tests. The app design, dark and light themes, and CSS files remain as they were.

The audited build was published to the existing [TradeLens Netlify site](https://jovial-beignet-3d3db3.netlify.app/dashboard) in deploy `6b23bb443642d3a95f1d28a3`. Every publicly served release asset matched the audited ZIP. The HTML matched after accounting for the existing Netlify hosting markup. The GitHub repository's main branch contains the audited source and Netlify configuration.

## Storage before and after

| Area | Previous implementation | Revised implementation |
| --- | --- | --- |
| Business records and relationships | IndexedDB `tradelens` version 2 with UUID-keyed entries | Same database and upgrade path. Relationships are checked during saves and imports. |
| Local preferences | IndexedDB for settings, filters and drafts. LocalStorage for theme and sidebar. | Preference updates read the current settings in the write transaction. Calculator inputs, scenarios and comparison choices persist in local business mode. |
| Save and recovery | Records and form drafts shared limited feedback. An open editor could submit a stale record. | Saving, unsaved form, stored draft, last save, offline and failure states are visible. An editor retains the revision it opened. A concurrent local edit is rejected when browser locks are available. |
| Attachments | Local files lived in IndexedDB, and attachment metadata was committed separately. | Local file bytes and entry metadata commit together. Full local restores replace obsolete attachment bytes and commit selected IndexedDB preferences with the records. |
| Backup | Version 1 JSON contained records and local attachments. | Version 2 JSON adds export time, database schema version, settings and theme. Version 1 remains readable. Preview shows valid records, attachment counts and creation date. The settings page records the last download request and shows a 30-day reminder. |
| Spreadsheet imports | Duplicate detection covered only some collections. | Exact matching mapped rows are skipped across collections. Manual records retain their own UUID. JSON merge matches saved IDs and leaves existing copies intact. |
| Optional cloud | Supabase migration and user-owned records, with a simple migration prompt. | Migration preview shows copies, skipped matches and attachment count. Existing cloud matches are kept. Inserts fail on a concurrent ID collision without overwriting it. A second SQL migration validates same-owner relationships. |

## Modules verified

Created records through the browser forms for all 20 stored collections. Exported them, restored them into an independent browser context, and opened them by their original IDs.

- Product Database, Product Research, Suppliers, Supplier Quotations, Competitor Analysis, Price History, Business Models and Risk Assessments.
- Inventory, Stock Movements, Orders, Listings, Expenses, Advertising Analytics, Account Health, and Agreements and Documents.
- Clients and Stores, Tasks and Reminders, Research Notes, and Exchange Rates.

The browser tests checked the research-to-product and expense-to-order relationships after restore. Other tests cover local attachments, theme changes, filter use, fee presets, comparison selections, calculator inputs, stock validation, CSV and Excel imports, and CSV, Excel and PDF exports. Sales, refund reporting, ad metrics, ROI and margins are computed from saved inputs. This build has no separate sales transaction table, standalone refunds module, or user-defined field builder. Orders, order statuses, and expense categories supply sales and refund inputs.

## Test results

| Scenario | Result |
| --- | --- |
| Product create and refresh, close tab, restart full Chromium process on the same persistent profile | Passed |
| Edit, reload, delete, and confirm the deleted record stays gone | Passed |
| Create supplier, order, expense and linked research, plus coverage of every stored collection | Passed |
| Switch theme, navigate and preserve saved records | Passed |
| Seed IndexedDB v1, upgrade to v2, verify the saved record, settings and new files store | Passed |
| Replace previous production assets with the new build on the same local origin | Passed. Service workers were blocked in this check to verify that the new assets loaded. |
| Export version 2 and restore all records, original IDs, linked records, theme and a separate attachment round trip | Passed |
| Submit identical expense spreadsheets twice and reject an unsupported backup version | Passed |
| Inject a quota-style write error, retain form input, show failure and retry successfully | Passed |
| Save and reload while offline after initial production caching | Passed |
| Reject a stale edit from a second tab | Passed |
| Preserve calculation and comparison inputs across reloads | Passed |
| Apply SQL to a local PostgreSQL harness with simulated Supabase roles. Check anonymous denial, owner access, cross-user denial and private storage paths. Check missing relations, protected deletion and batch inserts. | Passed |
| Physically power-cycle the user's laptop | Unverified. A full browser-process restart with the same on-disk profile passed. |
| Publish a Netlify redeploy and verify on the live origin | Passed. A record from the previous deployment survived a browser restart and redeploy, and its edit persisted after refresh. All 20 collections were created and read again after JSON export and merge restore in a separate test profile. |
| Live Supabase authentication, second device, file-storage API, migration and cross-account checks | Unverified. No Supabase project is configured. |

The production build completed. Existing CommonJS warnings come from PDF rendering and CSV dependencies. An initial calculator persistence test reloaded while the last transaction was still pending. The revised UI now reports when the transaction finishes, and the test reloads after that feedback. An ambiguous theme selector in the test was scoped to the header.

## Verify the remaining cases

1. **Laptop power cycle.** In a spare Chrome profile, open the same TradeLens URL and save a disposable product. Record its URL. Shut down completely, start the laptop, then reopen that same browser profile and URL. Verify the product, delete the test product, and refresh.
2. **Repeat the live Netlify redeploy check.** Use a spare browser profile and export a backup from the existing production origin. Create a disposable product and note its URL. Deploy the revised compiled folder to the existing Netlify site using its **Deploys** panel. Open the same product URL and **Settings → Data management** in the same profile. Verify the product and the revised backup controls. Refresh a direct route such as **Products** to check SPA routing. Delete the disposable record only.
3. **Live cloud.** Create a disposable Supabase Free project and apply the two migrations in order. Configure the HTTPS URL, publishable key and the allowed sign-in redirect in the project. Add the public configuration to `public/cloud.json` and deploy to a disposable test site. In profile A, sign in as user A and create linked test products, records and an attachment. Sign in as A on another device or clean profile, then verify the records and attachment. Sign in as user B in a separate profile and confirm that A's records and attachment are absent and inaccessible from B. In local mode add disposable records, preview migration, verify counts and skips, copy, then compare both workspaces. Disconnect the network and confirm cloud saves show failure. Reconnect and retry.

## Backup and recovery

1. Open **Settings → Data management → Download JSON backup**. Verify that the file downloaded and store a copy away from the laptop.
2. Open TradeLens on the destination profile or device. Exit demo mode and choose the JSON file.
3. Review its date and record and attachment counts. Enable **Restore saved preferences and theme** if you want those too.
4. Choose **Merge records** to retain records whose IDs already exist. Use **Replace local records** only after confirming the destination can be replaced. Export the destination before replacement.
5. Open a linked product or order and one attachment to verify recovery.

The 30 MB JSON cap includes encoded attachments. Local document and expense attachments accept supported PDF, text and image files up to 5 MB each. Download cloud attachments separately. Keep a separate copy of images linked by URL if you need the original bytes. Pending form drafts, demo records and browser layout state are outside the archive. Device storage quotas and private browsing still apply. Standalone calculator and comparison settings are saved in local business mode. Cloud and demo analysis inputs are temporary. Cloud records need an active connection, and cloud inventory validation is client-side. Concurrent cross-device inventory changes and attachment failure recovery have not been verified against a live project.

## Deployment and fees

Netlify uses `npm run build`, Node.js 24 and `dist/tradelens/browser`. The build includes the SPA rewrite for direct routes. Deploy to the existing site to retain the browser storage origin. A new domain, a different port, or GitHub Pages has a separate local database. Use a backup to transfer data. The project adds no paid dependencies. Hosting and optional Supabase are subject to their current free-plan quotas. See [deployment and optional Supabase configuration](deployment.md).

## Files changed

- `src/app/workspace.ts`
- `src/app/editor.ts`, `src/app/editor.html`, `src/app/routes.ts`
- `src/app/settings.ts`, `src/app/settings.html`
- `src/app/analysis.ts`, `src/app/analysis.html`
- `tests/persistence.spec.ts`
- `supabase/migrations/0002_workspace_relationships.sql`
- `README.md`, `docs/database.md`, `docs/deployment.md`, `docs/user-guide.md`, `docs/persistence-audit.md`

## Common questions

1. **Will my records remain after closing TradeLens?** Yes, after a successful save, in the same browser profile and site origin.
2. **Will my records remain after shutting down my laptop?** They should survive a normal shutdown when the browser profile survives. A full browser restart was verified.
3. **Will my records remain after a Netlify redeployment?** They should survive a normal redeploy on the same site origin. The replacement-build test passed on one origin.
4. **Can I access my records on another device?** Restore a JSON backup on that device. Automatic cross-device access requires a configured and tested Supabase workspace.
5. **What if I clear browser data?** Clearing site storage removes the local records, preferences and attachments from that browser. Restore from a backup.
6. **How can I recover from a damaged laptop?** Use a copy of the backup kept off that laptop and restore it in another browser.
7. **Is the current storage free?** IndexedDB has no subscription or storage fee. Browser disk limits apply. Netlify hosting is subject to its Free plan limits.
