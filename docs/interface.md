# Interface, route, and component inventory

| Area | Routes | Main components |
|---|---|---|
| Overview | `/dashboard` | App shell, KPI cards, Chart.js wrapper, recent product table, dashboard date range |
| Research | `/products`, `/research`, `/product-comparison`, `/competitors`, `/market-comparison`, `/calculator`, `/business-models`, `/business-model-comparison`, `/risks` | Record lists, quick and advanced editor, comparison, scenarios, scoring summary |
| Sourcing | `/suppliers`, `/quotes`, `/supplier-comparison`, `/price-history`, `/documents` | Record lists, quote and document forms, comparison, trend charts |
| Operations | `/inventory`, `/movements`, `/orders`, `/listings`, `/expenses`, `/sales`, `/advertising`, `/account-health` | Record lists, stock ledger, listing editor, sales summary and charts |
| Management | `/clients`, `/tasks`, `/notes`, `/reports`, `/settings`, `/exchange-rates` | Record forms, report preview and export, preferences, backups |
| Cross-cutting | Available from the app shell | Search dialog, glossary, theme menu, workspace selector, notification center |

Record collection routes use `/new` and `/:id` for creation and record editing. The home route redirects to the dashboard. The shell is eager and workspace areas load lazily.

## Design system
Inter Variable supplies typography and Lucide supplies outline icons. Semantic theme aliases map surfaces, interaction, status, text, borders, and focus to primitive colors. Light and dark share components and geometry. The dashboard uses the approved card sequence and table fields. The demo label, empty-state actions, revised focus styles, and mobile chart stacking account for workspace state and smaller screens.

`src/styles/main.css` declares the cascade. `reset.css`, `tokens.css`, `themes.css`, `base.css`, and `typography.css` define the baseline and design system. `layout.css` owns shared page geometry. `components.css` owns controls, navigation, tables, cards, dialogs, and feedback. `pages.css` owns dashboard and workflow placement. `responsive.css` owns shell and page adaptations. `utilities.css` owns small accessibility and text helpers. Chart series and legends receive dynamic colors through the chart component.
