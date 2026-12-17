# Calculations and scoring

## Profitability
Enter per-unit prices and costs. Customer shipping is revenue. Invested cost includes sourcing, shipping, packaging, fixed fees, advertising, applicable taxes or duties, conversion, returns, and other fixed expenses. Percentage fees apply to item price or total revenue as selected. All values use one original currency.

- Revenue = quantity × (item price + customer shipping revenue).
- Total cost = per-unit invested expenses × quantity + percentage fees.
- Net profit = revenue − total cost.
- Margin = net profit / revenue × 100. ROI = net profit / invested cost × 100.
- Break-even selling price solves for zero net profit with both fees and customer shipping accounted for. Target-margin price solves the same relationship with the requested margin. Both round up to the next cent.
- A zero denominator yields an unavailable result. The engine uses Decimal.js for financial operations and converts the results to display values. Any optional cost you leave blank is excluded from the estimate.
- Scenario values are hypothetical. They vary the configured input percentages and calculate expected, best-case, and worst-case estimates.

## Scoring
Defaults assign 25, 25, 20, 15, 10, and 5 points to demand, margin, competition, supplier reliability, delivery, and price stability. Factors with available evidence earn up to their configured maximum. Demand, margin, supplier reliability, and stability increase toward their targets. Competition and delivery give full points at or below their targets and decline above them. Scores normalize across the assessed factor weight and show their coverage. A record with no evidence has no score. Failed compliance and critical linked assessments prevent approval through the editor. Historical scoring configuration versions are retained in local preferences. Scores are internal decision heuristics.

## Dashboard and sales
Dashboard research activity groups creation dates. Approved totals count records currently approved. Period comparisons apply the same cohort rules to the adjacent historical period. Average margin is the unweighted mean of the available product-level estimates. Sales analytics recognizes delivered order revenue and reports returned, refunded, and cancelled order counts separately for each original currency. Revenue depends on complete selling prices and quantities. Gross profit also requires supplier costs. Estimated net excludes included-in-order expenses from the operating expense total. Incomplete inputs leave affected totals unavailable. Recorded delivered-order profit is shown with its coverage and kept separate from estimated net after operating expenses. Monthly charts compare amounts in a single currency.

## External metrics
Competitor statistics refer to the manually observed sample. Seller URLs, or entered seller names when no URL exists, identify sampled sellers. Advertising metrics follow their standard ratios and use recorded conversions and attributed revenue. Exchange rates are entered manually and are selected by effective date. Conversion is shown separately from original financial values.
