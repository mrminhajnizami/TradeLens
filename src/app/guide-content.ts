export interface GuideTopic {
  id:string;
  title:string;
  steps:string[];
  route?:string;
}

interface GuideSection {
  title:string;
  topics:GuideTopic[];
}

const topic=(id:string,title:string,steps:string[],route=id):GuideTopic=>({id,title,steps,route});

export const guideSections:GuideSection[]=[
  {title:'Getting started',topics:[
    topic('workspace','Local and cloud workspaces',[
      'Use the local workspace to keep records in this browser. Export a JSON backup in Settings before clearing browser data or moving to another device.',
      'If cloud access is configured, select Create an account, verify your email, and sign in. Use the same account on other devices. Settings shows the time of the last successful cloud synchronization.',
      'To copy local records into your account, export a backup first. Open the cloud workspace, select Preview local records in Settings, check the counts, and confirm. Keep the original browser records until you verify the copy.',
      'Use the sidebar for individual modules and the theme icon to switch between light, dark, and system appearance. Set your usual currency and target market under Settings.',
      'TradeLens tracks the information you enter. It does not connect to a store automatically, retrieve marketplace sales, or publish listings.',
    ],'settings'),
  ]},
  {title:'Product hunting and sourcing',topics:[
    topic('dashboard','Dashboard and next actions',[
      'Choose a date range to see products added in that period. Products Hunted includes drafts. The activity chart uses the date each product was added and its current approval status.',
      'The status chart distinguishes drafts, research, approvals, rejections and listed products. The summary above it highlights products with at least one complete catalog or market assessment and products that need supplier checks.',
      'A preliminary profit uses the costs entered so far. Follow the cost review link when shipping, marketplace fees or other expenses still need checking.',
    ]),
    topic('hunting-sheet','Hunt for products',[
      'Select New sheet, enter a name such as eBay Australia, choose the template, and select Create sheet. The new sheet starts empty. Add your research with Add row or Import.',
      'For a worked example, add an adjustable laptop stand. Enter your supplier URL under Source link and your listing URL under eBay / listing link. The arrow opens the full URL in another tab. The copy icon copies the URL.',
      'Set the currency to AUD, the source price to 12, the sale price to 25, and an estimated marketplace fee of 10%. At 4% advertising and with no other expenses, the estimated profit is AUD 9.50 per unit.',
      'Open Sheet tools → Sheet defaults to set recurring rates. Inheriting rows receive changes when you apply a default to records using its previous value. Typing a different rate into a row creates an individual value.',
      'Choose Manage columns to show, rename, pin or reorder fields. Hide unused fields to reduce scrolling. Open New sheet again to rename, duplicate, or archive the current sheet.',
      'Save your row edits first. Check saved rows, select Sheet tools → Bulk edit, choose a destination and copy or move the records. The destination must use the same record type.',
      'Choose Export and select the scope, columns, and format. If you delete a sheet, its records are retained in their original record module.',
    ]),
    topic('pakistan','Own Website — Pakistan',[
      'Create a Hunting Sheet using Own Website — Pakistan. Check the PKR assumptions in Sheet defaults before entering quotations.',
      'Record separate inbound freight, courier charges and Meta cost per delivered order. The 4% tax reserve is an editable planning assumption.',
      'Use More row actions to link suppliers and competitors, start a costing scenario or record an approval decision. Review the evidence before buying stock.',
    ],'hunting-sheet'),
    topic('orders-cod','COD, refunds and actual profit',[
      'Create a stock item and record a purchase receipt before dispatch. Add an order against the item and update its delivery status.',
      'Enter the courier settlement date, reference and amount separately from delivery. Record refunds and recovered stock from a linked return.',
      'In Profit and Loss enter a reporting period and currency. Compare sales profit with cash received and pending COD. Record actual ad costs in Expenses.',
    ]),
    topic('products','Product Database',[
      'Open Product Database → Add product. Enter a name, the target market, sale price, supplier cost, and links in Quick Entry.',
      'Use Advanced Research to add competition evidence, demand, and risk. Review the score coverage before approving an item.',
      'Use Filters to find product records across your sheets. Open a product and add related research or supplier quotes when comparing the same idea under different assumptions.',
    ]),
    topic('research','Product Research',[
      'Add a research record and link it to a product. Create separate records for countries or platforms with different assumptions.',
      'Select a saved product, then choose Fill blanks from product. Reusable prices and fees copy when market, marketplace, and currency match. Record separate evidence for each market.',
      'Record units sold, active listings, a source, observation dates, and whether the evidence was verified or estimated. Use marketplace reports or manually observed listings. Keep sold search results separate from units sold.',
      'In a sample of 120 units sold in 30 days and 40 active listings, the sales-to-listings ratio is 3.0. Use the same search and period. A record of zero sales is evidence. Leave an unobserved count blank.',
      'The quality score uses the assessed factors and their weights. Demand, profit margin, supplier rating and price stability earn points toward configured targets. Fewer active listings and shorter delivery are favored against their targets. Review factor targets in Settings.',
      'Completeness combines scoring coverage (half) with five checks (10 points each) for costing, supplier validation, compliance, risk and dated demand evidence. A provisional 100 can have only 25% of scoring weight assessed. Follow the verdict and next action before deciding.',
      'Record your confidence separately from the quality score. Verify the supplier, applicable costs and compliance before approval.',
      'Generic and unbranded items have no consumer-facing brand. White-label items can carry a seller’s brand. Check authorization before listing branded items.',
    ]),
    topic('competitors','Competitor Analysis',[
      'Add a competitor record with the seller store URL, listing URL, market, asking price, and shipping details.',
      'Record sales, feedback, account registration, return terms and active listings from the seller’s publicly visible listing or store. Use a consistent observation period.',
      'The delivered price adds item price to customer-paid shipping. Use Compare competitors to review price, delivery, seller age and terms for the same product.',
    ]),
    topic('suppliers','Suppliers',[
      'Add the supplier name, website, verification status, stock, quote and lead time. Record the minimum order quantity and any wholesale authorization.',
      'Check the supplier’s profile and ask about tracking, commercial invoices, authorization and return terms. Store age comes from the recorded opening date. Review the five documented checks and enter your own reliability rating.',
      'Use a regular supplier price in your estimate. Record a welcome deal separately so a one-time discount does not make restocking appear cheaper.',
    ]),
    topic('quotes','Supplier Quotations',[
      'Choose a product and supplier, then add the quote, minimum order, shipping cost and date. Save one record per offer so you can compare terms.',
    ]),
    topic('price-history','Price History',[
      'Add a dated observation with the product, supplier, price and cost. Compare observations in the same currency before acting on a price change.',
    ]),
    topic('risks','Risk Assessments',[
      'Link the risk to a product and record the evidence, severity, mitigation and verification date. Resolve critical risk or failed compliance before approval.',
    ]),
    topic('product-comparison','Product Comparison',[
      'Select two or more saved products. Review profit, demand, supplier evidence and the research verdict alongside completeness. Use Market Comparison when comparing several research records for one product.',
      'Best available highlights individual comparable metrics. Review the assumptions and missing evidence before choosing a product.',
    ]),
    topic('market-comparison','Market Comparison',[
      'Record research for at least two target markets. Compare demand, competition, costs, and projected margins in a common currency using dated rates.',
    ]),
    topic('supplier-comparison','Supplier Comparison',[
      'Save at least two supplier quotations for a product. Compare landed cost, delivery time and minimum order quantity alongside supplier verification.',
    ]),
    topic('business-models','Business Models and Comparison',[
      'Record an operating model, expected investment, inventory ownership and compliance risks. Use Business Model Comparison to compare saved scenarios.',
      'Wholesale buys inventory in quantity. Arbitrage resells an item acquired in another market. Dropshipping relies on a supplier for fulfillment. Check the marketplace’s published sourcing and delivery requirements for each model.',
    ]),
  ]},
  {title:'Finance and imports',topics:[
    topic('calculator','Profit Calculator and financial fields',[
      'Enter a sale price, supplier cost and currency. Add delivery, packaging, fixed marketplace and payment charges, and customs or tax costs when applicable.',
      'Landed cost is the supplier cost plus supplier shipping and taxes or duties. A 10% marketplace fee on a 25 sale is 2.50, plus any fixed marketplace fee. A total-fee override replaces the marketplace percentage and fixed fee.',
      'Advertising cost uses the entered percentage and any fixed amount. An acquisition cost override replaces those advertising entries. Set the fee base to item price or total revenue as applicable.',
      'Estimated profit is revenue minus all entered costs. Margin divides profit by revenue. ROI divides profit by the selected investment base. Break-even covers estimated costs and minimum profitable price is the first price above zero profit. Target price reaches your margin goal.',
      'In Product Research or Advanced Research, enter shipping and marketplace fees explicitly, including zero when verified. Check the cost review field after reviewing applicable costs.',
      'For an item sold at 25, sourcing at 12, with a 10% marketplace fee and 4% advertising, profit is 9.50 and margin is 38%. If the sourcing cost rises to 24, the same sale loses 2.50. Recheck your fees before deciding.',
      'Marketplace and payment fees vary by country, account, and category. Use rates verified for the transaction. Historical orders keep their own recorded fees.',
    ]),
    topic('workbook','Import and export spreadsheets',[
      'Hunting Sheet accepts XLSX, XLS, and CSV. For a single worksheet, select the destination sheet first. Choose Import, select the worksheet and header row, and inspect the detected column mapping.',
      'Use separate-sheet import to select several worksheets or Select all worksheets. Expand each preview to review mapped columns, currency and validation errors. The workbook tab names become sheet names.',
      'When the workbook lacks product names, map an alternate column, use suggested names from hyperlink text or descriptive URLs, or enable temporary draft names. Use Correct row to edit a preview entry.',
      'If a marketplace fee is ambiguous, inspect the workbook and choose percentage or currency amount. Use the preview grid to spot-check values. Review warnings when an imported result differs from TradeLens’ estimate.',
      'Select Import products or Import valid rows to save the reviewed data. Exact matching rows within a sheet are skipped. Download the error report to investigate the rows that were skipped.',
      'Export supports the filtered sheet, all its records, or the selected records. Use Blank template to get the current columns for a future import.',
    ],'hunting-sheet'),
    topic('backup','Backup and recovery',[
      'In Settings, choose Download JSON backup. Keep a copy outside the browser. The backup records your preferences and Hunting Sheet memberships alongside business records.',
      'To restore locally, select the JSON file, check the record count, and optionally select Restore saved preferences and theme. Merge keeps existing IDs. Replace changes the current local workspace and requires confirmation.',
      'If an import says Enter a name before saving, check that the correct header row is selected and map a Product name column or enable temporary names. Save when the preview shows valid records.',
    ],'settings'),
    topic('exchange-rates','Exchange Rates',[
      'Add an exchange rate with source and target currencies, rate, and effective date. Keep the original currency on each transaction and compare results using a dated rate.',
    ]),
  ]},
  {title:'Operations and reporting',topics:[
    topic('inventory','Manage stock',[
      'Add an inventory item, link its product, and set a storage location and reorder level. Open the item and choose Record movement.',
      'Use a receipt for arriving units, a reservation for committed stock, and a dispatch for shipped units. Open the item again to review available and reserved stock.',
    ]),
    topic('movements','Stock Movements',[
      'Open a stock item to record a movement against its ledger. Enter quantity and the movement type. Review inventory afterward to confirm the expected balance.',
    ]),
    topic('orders','Track orders and expenses',[
      'Add an order with the product, date, quantity, market, currency, sale price, and actual fees. If it draws from your inventory, associate the stock item and advance the order status as fulfillment progresses.',
      'Keep shipping deadlines and actual costs up to date. Enter separately tracked expenses in Expenses and link them to the order where appropriate.',
    ]),
    topic('listings','Listings',[
      'Enter a listing title, description, category, price, quantity and policies. Review missing fields and title length, then copy the title and description into the marketplace.',
    ]),
    topic('expenses','Expenses',[
      'Add a dated expense with a category, currency, amount and client or store. Link the relevant order when appropriate and attach a copy of the receipt.',
    ]),
    topic('sales','Sales Analytics',[
      'Record orders before opening Sales Analytics. Filter by time period or market and review reported totals in their recorded currencies.',
    ]),
    topic('advertising','Advertising Analytics',[
      'Record a campaign’s period, spend, impressions, clicks, conversions and attributed revenue. Review CPC, CPA and ROAS based on the fields entered.',
    ]),
    topic('account-health','Account Health',[
      'Save a dated account snapshot with feedback, defects, listings and your selling limit. Review remaining capacity before preparing new listings.',
    ]),
    topic('documents','Agreements and Documents',[
      'Link an agreement or sourcing document to the relevant supplier or product. Enter its expiry and verification status, then upload the file on the saved record.',
    ]),
    topic('clients','Clients and Stores',[
      'Add a client or store, set its market and currency, and link it from orders, products or expenses. Use the client filter to review its records together.',
    ]),
    topic('tasks','Tasks and Reminders',[
      'Create a follow-up with due date, priority and status. Link it to a product, supplier or client where relevant. Check notifications for upcoming and overdue work.',
    ]),
    topic('notes','Notes',[
      'Save a named note with its date, tags, and associated record. Add the evidence source and a follow-up if the finding needs verification.',
    ]),
    topic('reports','Review and export reports',[
      'Open Reports and set the date range, market or client. Review the currency groupings before comparing totals. Export the current view when sharing a summary.',
    ]),
    topic('settings','Settings',[
      'Set your workspace currency and market under Workspace defaults. Maintain fee presets for recurring calculations and use Settings to export your JSON backup.',
      'Use the theme menu for appearance. If cloud is available, check the account and synchronization status here before switching devices.',
    ]),
  ]},
];
