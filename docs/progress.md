# Progress and remaining scope

| Phase | Implemented | Remaining |
|---|---|---|
| Foundation | Angular SPA, strict TypeScript and templates, layered CSS, IndexedDB, production offline cache, standalone local launcher, route inventory, shared UI | Full applicability matrix and review cycle |
| Dashboard | Saved-record KPIs and charts, recent table, status actions, themes, private local/demo workspaces | Optional dashboard widgets, chart zoom, exact visual sign-off |
| Research | Product records, linked market research, quick and advanced editing, numeric filters and presets, comparisons, scores, risk records, profit calculations and scenarios, editable marketplace fee presets | Advanced UX refinements, custom research fields, richer comparison and risk recommendations |
| Sourcing | Supplier and competitor CRUD, quotes, sample statistics, rate records, scoped price trends, supplier price-rise alerts, business model records and comparison, documents | Detailed supplier contact/negotiation histories, full price volatility analysis |
| Operations | Stock movement ledger, order-linked stock changes, listing drafts, expenses, currency-separated sales and order-outcome summary, monthly revenue and expenses, advertising formulas, account snapshots | Advanced order history, reservation linkage, recurrent expenses, refund amounts and deeper sales analytics, account warning thresholds and complete trend metrics |
| Management | Clients and stores, tasks, notes, report previews, CSV/XLSX/PDF exports, in-app search, glossary, reminders | Workspace-wide store scope, task recurrence/history, fuzzy search and recent search queries, all requested specialized reports |
| Data and cloud | CSV/XLSX mapping and validation, JSON backup/restore, private attachment storage and RLS migration, optional email link sign-in, record migration | Live Supabase test credentials, normalized tables, collaboration, cloud transaction hardening, automated attachment transfer |
| Release | Netlify build configuration, SPA fallback, setup guides, local tests | Actual Netlify publish and live verification, comprehensive browser and accessibility audit |

## Known limitations
Approval and relation checks run in the application layer. Supabase policies enforce ownership, while cross-device concurrency and server-side enforcement of all business rules still need engineering. Mode and scoring preferences are stored per browser profile. Cloud migration skips demo data and copies records without attached binary files. A configured cloud project must be tested independently before storing production data. Local drafts and settings are excluded from JSON backups.

Suggested next milestone: confirm deployment and cloud access, verify isolation and imports against a test project, and close the outstanding workflow items above before a production launch.

## Verification completed
- Production Angular build succeeded. The generated shell resolved at the root and on a direct nested route in the static preview. The Netlify package contains `index.html` and `_redirects` at its root.
- Five calculation tests and eight Chromium browser tests passed against the production build. Coverage includes product CRUD and reload, draft recovery, supplier and competitor create flows, CSV and mapped XLSX import, three report export formats, demo isolation, filtering, dashboard charts, calculation and comparison, invalid stock movements, theme persistence, and local attachment backup restoration.
- Browser tests resized the dashboard from 1920 to 320 CSS pixels. Desktop light, desktop dark, and mobile screenshots were inspected. CSS zoom simulation passed at 80%, 90%, 100%, 110%, and 125%. Browser-specific zoom and full accessibility conformance require additional verification.
- The SQL migration passed owner-isolation checks in PostgreSQL through PGlite with local Supabase auth and storage stubs. Anonymous record reads and cross-owner record and storage access were denied. Live auth redirects, Supabase storage behavior, and Netlify hosting remain unverified without account access.
- `npm audit --omit=dev` reported zero known vulnerabilities for the release lockfile. The production build emitted optimization notices for lazy PDF dependencies.

## Free and offline release
- Added a standalone archive with a loopback-only static server. This route needs only free Node.js installed. It does not depend on paid hosting, a hosted database, package installation, or network access once the archive is present.
- Production service worker caching verified in Chromium by reloading a cached navigation, disconnecting, creating a record offline, reloading, and finding it on the dashboard.
- Sales now separates currencies and order outcomes, displays monthly revenue and operating costs, and excludes incomplete estimates. Supplier price alerts compare recorded observations for the same item, currency, market, and supplier.
- The updated production build passed 10 unit tests and 12 Chromium tests. The dependency audit reported zero known production vulnerabilities.
- Netlify Drop redirected the static upload to its sign-up page. The build is ready for the user's Free workspace. Supabase remains optional and unconfigured in the release.
