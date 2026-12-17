# TradeLens · E-commerce Intelligence
TradeLens is an Angular workspace for manually collecting and analyzing e-commerce research, suppliers, and operating records. The root URL opens the dashboard. Local mode uses IndexedDB and requires no account or paid service. The standalone release runs locally with Node.js, and the production app caches its own assets for offline use.

## Run locally
Use Node.js 24 and npm. Run `npm ci` and `npm start`, then visit `http://localhost:3000`. Start collecting data with **Add Product**, or choose **Explore demo data** from an empty dashboard. Demo records are isolated from business records.

Run `npm run build` to produce the static application in `dist/tradelens/browser`. Run `npm run preview` to serve the compiled app on your computer. Run `npm test` for calculation tests. Run `npx playwright install chromium` and `npm run e2e` for browser workflows. Set `TRADELENS_PRODUCTION=1` to include the production offline test. Set `TRADELENS_CHROMIUM` to use an existing Chromium executable.

## Documentation
- [Free and offline setup](docs/free-and-offline.md)
- [Architecture](docs/architecture.md)
- [Routes, components, CSS and design system](docs/interface.md)
- [User guide, data entry, backup and restoration](docs/user-guide.md)
- [Formulas and scoring](docs/calculations.md)
- [Database schema and security](docs/database.md)
- [Supabase setup and Netlify deployment](docs/deployment.md)
- [Current progress, gaps, and test evidence](docs/progress.md)
- [Persistence and recovery verification](docs/persistence-audit.md)
