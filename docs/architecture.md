# TradeLens architecture
Angular standalone components and router provide the app shell, dashboard, record views, analysis, and settings. Domain formulas are independent of rendering. The workspace service owns persistence and publishes records to components through signals. A record has a stable UUID and belongs to a collection. Product identity and market observations have independent IDs. Relations use UUIDs. All monetary values retain their source currency.
 
The initial persistence adapter uses IndexedDB. Cloud access is opt-in and requires a configured publishable Supabase key, authenticated user, and database policies. No server process is required to host the SPA.
 
The approved dashboard is the design reference. Layers are declared once in main.css. Tokens and theme overrides precede reset, base, typography, layout, shared components, page placement, responsive rules, and utilities. CSS updates use semantic tokens and shared components. Small screens use a navigation drawer, stacking chart panels, and a scrollable table region.
 
Implementation order: application shell and database, dashboard, record workflows, analysis, data portability, cloud and release verification. See progress.md for verification and remaining scope.
