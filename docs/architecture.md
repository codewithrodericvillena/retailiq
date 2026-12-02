# Architecture

## Data flow

```mermaid
flowchart LR
    subgraph Sources
        POS[POS CSV]
        WEB[E-commerce JSON lines]
        INV[Inventory CSV]
        MDM[Master data CSV]
    end
    Sources --> B[Bronze<br/>raw JSONB, append-only]
    B --> S[Silver<br/>typed, standardised, de-duplicated]
    S --> G[Gold<br/>star schema]
    S --> R[(Rejected records)]
    G --> Q{Quality gate}
    Q -- pass --> C[Commit]
    Q -- fail --> X[Roll back the run]
```

| Layer  | Contents | Rule |
|--------|----------|------|
| Bronze | One row per source record, as delivered | Never updated. A changed file is stored as a new version, identified by path and SHA-256. |
| Silver | One typed table per business entity | Invalid records go to `silver.rejected_record` with a reason. |
| Gold   | 4 fact and 6 dimension tables | Only loaded if every critical check passes. |

## Star schema

```mermaid
erDiagram
    dim_date ||--o{ fact_sales : ""
    dim_product ||--o{ fact_sales : ""
    dim_customer ||--o{ fact_sales : ""
    dim_store ||--o{ fact_sales : ""
    dim_employee ||--o{ fact_sales : ""
    dim_date ||--o{ fact_returns : ""
    dim_product ||--o{ fact_returns : ""
    dim_customer ||--o{ fact_returns : ""
    dim_store ||--o{ fact_returns : ""
    dim_date ||--o{ fact_payments : ""
    dim_payment ||--o{ fact_payments : ""
    dim_customer ||--o{ fact_payments : ""
    dim_store ||--o{ fact_payments : ""
    dim_date ||--o{ fact_inventory : ""
    dim_product ||--o{ fact_inventory : ""
    dim_store ||--o{ fact_inventory : ""
```

### Fact grain

| Table | One row per | Business key | Note |
|-------|-------------|--------------|------|
| `fact_sales` | sales transaction line | source system, transaction, line | Additive |
| `fact_returns` | return of a sales line | source system, return | Dated by return date; dimensions copied from the sale |
| `fact_payments` | payment | source system, payment | A transaction may be split across methods |
| `fact_inventory` | product, store and weekly snapshot | date, store code, product code | Semi-additive: never sum across dates |

### Dimensions

| Table | History | Notes |
|-------|---------|-------|
| `dim_date` | Static | Whole calendar years covering the data |
| `dim_product`, `dim_customer`, `dim_store`, `dim_employee` | SCD Type 2 | Surrogate keys; `effective_from` to `effective_to` inclusive |
| `dim_payment` | Type 1 | Payment method |

Key `-1` is the unknown member: walk-in customers and online sales with no employee.

**SCD Type 2.** A version is identified by the business code and the source `updated_at`. After
each load `gold.refresh_scd2_ranges` recomputes the date ranges, so versions that arrive out of
order are placed correctly. The first version is open-ended into the past. Facts take the version
valid on the event date; inventory value and cost of goods use that version's unit cost.

## Incremental and repeatable loading

- `ingest` skips a file whose path and content hash are already in Bronze.
- `transform` takes the files not yet processed, in one transaction guarded by an advisory lock.
- Silver and Gold use upserts on business keys. When a key arrives again, the latest delivery wins.
- A failed run commits nothing to Silver or Gold. Its files stay pending, and the failure and check
  results are recorded in `etl.pipeline_run` and `etl.dq_result`.

## Lineage

| Source file | Silver table | Gold table |
|-------------|--------------|------------|
| `master/products.csv` | `product_version` | `dim_product` |
| `master/customers.csv` | `customer_version` | `dim_customer` |
| `master/stores.csv` | `store_version` | `dim_store` |
| `master/employees.csv` | `employee_version` | `dim_employee` |
| `pos/sales.csv`, `ecommerce/orders.jsonl` (lines) | `sales_line` | `fact_sales` |
| `pos/returns.csv`, `ecommerce/returns.jsonl` | `sales_return` | `fact_returns` |
| `pos/payments.csv`, `ecommerce/orders.jsonl` (payments) | `payment` | `fact_payments`, `dim_payment` |
| `inventory/stock_snapshots.csv` | `inventory_snapshot` | `fact_inventory` |

### Transformations

| Rule | Detail |
|------|--------|
| Field names | Source names (`receipt_no`, `order_id`, `qty`, `quantity`) map to one silver column each |
| Codes | Trimmed and upper-cased |
| Categories, regions | Trimmed, spaces collapsed, title-cased |
| Payment methods | `CREDIT CARD`, `credit_card` and similar become `Credit Card` |
| E-commerce store | Every online line is assigned store `ONLINE` |
| Email | Lower-cased; a malformed address becomes empty and the customer is kept |
| Derived measures | `gross_amount`, `net_amount` and `gross_profit` are generated columns, defined once |

## Data quality

**Row rules** (rejected, with reason): `unparseable`, `invalid_master_record`,
`order_without_lines`, `missing_key`, `invalid_timestamp`, `invalid_quantity`, `invalid_amount`,
`unknown_store`, `unknown_product`, `unknown_sale`, `return_before_sale`,
`unknown_payment_method`, `duplicate`, and `superseded` (an older file's copy of a key that a newer
file in the same run delivers again; recorded, and left out of the reject limit).

**Run checks** (`sql/quality_checks.sql`):

| Severity | Checks |
|----------|--------|
| Critical, rolls back | One current version per dimension code; no overlapping version ranges; silver-to-gold reconciliation for sales, returns, payments and inventory; reporting marts (product, store, customer, employee and payment) equal the facts; returns not above the quantity or amount sold; rejects at most 5% of records received |
| Warning, recorded | Payments differ from transaction total; unresolved customer or employee code; current customers without email; a weekly stock count with fewer items than the largest count |

## Metric definitions

Amounts and units are defined once, in the materialized view `analytics.daily_product_sales`
(one row per day, store and product version). `analytics.daily_store_performance` (one row per day
and store) sums it and adds orders, which cannot be split by product. The transform run refreshes
both in the same transaction as the facts, and a quality check reconciles them. Ratios are computed
from summed values in `sql/analytics`, never by averaging ratios.

| Metric | Definition |
|--------|------------|
| Gross sales | `sum(fact_sales.gross_amount)` (before discounts and returns) |
| Net sales | `sum(fact_sales.net_amount)` (after discounts, before returns) |
| Net revenue | Net sales − `sum(fact_returns.refund_amount)` |
| Cost of goods sold | `sum(fact_sales.cost_amount)` − `sum(fact_returns.cost_amount)` |
| Gross profit | Net revenue − cost of goods sold |
| Gross margin | Gross profit ÷ net revenue |
| Orders | Distinct (source system, transaction id) |
| Average order value | Net sales ÷ orders |
| Discount rate | Discounts ÷ gross sales |
| Return rate | Units returned in the period ÷ units sold in the period |

Category and region figures use the category and region in force when the sale happened. Product
rows add up every version of a product and show its current name and category.

Returns count on the date of the return, so a short period can contain returns of earlier sales.

### Inventory definitions

Stock is a position on a date, not a flow, so these figures are never summed across dates. The
view `analytics.inventory_position` joins each weekly count in `fact_inventory` to its store and
product versions and defines the stock rules once. It is a plain view, not a stored mart: reports
read one count at a time through the fact table's primary key.

| Metric | Definition |
|--------|------------|
| Count used | The latest weekly count on or before the end of the selected period. A period without a count of its own shows the earlier one, and says so |
| Item | One product at one store or the online channel |
| Inventory value | `sum(quantity_on_hand × unit_cost)`, at the cost in force on the count date |
| Below reorder point | An item with `quantity_on_hand <= reorder_point` (the source's own reorder point) |
| Out of stock | An item with `quantity_on_hand = 0` |
| Weeks of cover | Units on hand ÷ (units sold in the 8 weeks before the count ÷ 8), from `daily_product_sales`. Null when nothing sold; shown as "No sales" for stock on hand |
| Comparison | The count on or before the end of the comparison period, so only the key figures and breakdowns compare. The history chart has one line, because weekly counts do not fall on the same dates a year apart |

Fast- and slow-moving products are read from weeks of cover, not given a label: any threshold
would be a guess, and the generated data keeps cover between about one and seven weeks.
`COVER_WEEKS` in `reporting.py` sets the eight weeks; the page definitions state the same number.
Units sold join the stock rows by region and product, so a store that changed region between sale
and count is counted in its region at the time of each.

### Finance definitions

The income statement is summed from `analytics.daily_product_sales`, so every page agrees on
revenue and profit; a test compares the finance totals with the overview and the sales page.
`analytics.daily_payments` has one row per day, store and payment method.

| Line | Definition |
|------|------------|
| Gross sales | Quantity × price, before discounts and refunds |
| Discounts | Discount amounts on the sales lines |
| Net sales | Gross sales − discounts |
| Refunds | Refund amounts, dated by the return |
| Net revenue | Net sales − refunds |
| Cost of goods sold | Cost of what was sold, minus the cost of what was returned |
| Gross profit | Net revenue − cost of goods sold |
| Gross margin | Gross profit ÷ net revenue |
| Discount rate | Discounts ÷ gross sales |
| Refund rate | Refunds ÷ net sales (money; the return rate elsewhere counts units) |
| Payments received | `sum(fact_payments.amount)` by method; the page compares it with net sales and states any difference |

A bucket can have negative net revenue when its refunds exceed its sales, because a refund
counts on the day of the return. Refunds by reason read `fact_returns` directly: it holds a few
thousand rows a year, so a mart would add nothing.

### Store definitions

`analytics.daily_store_performance` (one row per day and store) carries gross sales and discounts
as well as the measures in the overview. `analytics.daily_employee_sales` has one row per day,
employee and store: what a person sold at the till. The employee code is the identity and the
store is where the sale happened, so a person who transfers has rows for both. Online orders have
no cashier and are not in it; the page states what share of net sales is recorded against an
employee (about 85% in the generated data).

| Metric | Definition |
|--------|------------|
| Trading days | Days on which a store had at least one order |
| Revenue per day | Net revenue ÷ trading days |
| Similar stores | The stores of the same type in the selected scope. Physical stores are compared with each other; the online channel has none and shows "No similar stores" |
| vs similar | Store revenue per day ÷ the similar stores' revenue per day (their total revenue ÷ their total trading days) − 1, the store itself included |
| Revenue per store | Net revenue ÷ stores that traded |
| Regional performance | Store figures grouped by the region of the store when the sale happened |
| Employee net sales | `sum(net_amount)` of the employee's sales: after discounts, before refunds, because a return does not record who made the sale |
| Main store | The store where the employee sold most in the period |

Margins differ little between stores in the generated data because every store sells the same
products at the same prices and costs, so "vs similar" is driven by volume.

### Customer definitions

`analytics.daily_customer_activity` has one row per day and identified customer (orders, units, net
sales, refunds). The customer code is the identity, so a customer with several dimension versions
is still one customer. Orders with no customer (`customer_key` −1) are left out, because they cannot
be attributed to a person; the page states what share of orders that is. In the generated data it
is about 46%.

| Metric | Definition |
|--------|------------|
| Active customer | At least one order in the period |
| New customer | An active customer who signed up inside the selected period (`signup_date`); the rest are returning. First purchase would be cut short by the date the data begins |
| Orders per customer | Orders ÷ active customers |
| Repeat customer rate | Active customers with two or more orders in the period ÷ active customers |
| Lifetime value | Net revenue from the customer's first order in the data to the end of the period. Understated for customers who bought before the data begins |
| Region | The customer's current region, so a customer belongs to one region |

**RFM segments** are as at the end of the selected period and are defined only in
`analytics.customer_rfm`. Recency is the days since the last order; frequency is orders, and
monetary value is net revenue, in the 365 days ending that day. Recency and frequency are each
scored 1 to 5 by position among the scored customers (`cume_dist`, so customers tied on a value
share a score and the score never depends on row order). Segments come from the two scores:

| Segment | Recency score | Frequency score |
|---------|---------------|-----------------|
| Champions | 4–5 | 4–5 |
| Loyal | 3–5 | 3–5, not Champions |
| Promising | 4–5 | 1–2 |
| Needs attention | 3 | 1–2 |
| At risk | 1–2 | 3–5 |
| Hibernating | 1–2 | 1–2 |

The score bands are conventional, not derived from the business, and scores are relative: the
best 20% of customers always score 5. Monetary value is reported beside each segment rather than
scored, because it follows frequency closely.

### Comparisons

| Choice | Compared with |
|--------|---------------|
| Previous year | The same calendar dates one year earlier. Weekdays shift by a day or two. |
| Previous period | The same number of days immediately before |

A total is compared only when data covers the whole earlier period; otherwise the dashboard says
there is no comparison. Days, months or years cut by the selected range are marked partial, and
both lines cover the same days.

## Dashboard

```mermaid
flowchart LR
    M[(analytics marts)] --> Q[sql/analytics] --> A[FastAPI<br/>read-only] --> W[React app]
```

| Page | Address | Endpoint |
|------|---------|----------|
| Executive overview | `/` | `GET /api/overview` |
| Sales analytics | `/sales` | `GET /api/sales` (also takes `category` and `grain`) |
| Financial analytics | `/finance` | `GET /api/finance` (also takes `grain`) |
| Store performance | `/stores` | `GET /api/stores` (also takes `grain`) |
| Customer analytics | `/customers` | `GET /api/customers` (also takes `grain`) |
| Inventory analytics | `/inventory` | `GET /api/inventory` (also takes `category`) |

`GET /api/dataset` gives the date range, regions, categories and last load. Errors always have the
shape `{"error": {"code", "message"}}`.

| Part | Responsibility |
|------|----------------|
| `reporting.py` | Runs report queries and works out comparison periods |
| `api.py` | Validates input, shapes responses, serves the built app |
| `web/src/api` | Typed client and data-fetching hooks |
| `web/src/ui` | Generic components; knows nothing about retail |
| `web/src/domain` | Filters, key figures, trend chart, rankings and breakdowns |
| `web/src/pages` | `ReportPage` holds the states every page shares; filters and sorting live in the URL |

Each request runs in one read-only, repeatable-read transaction, so the figures on a page agree
even if a load commits meanwhile.

**Security.** The API has no sign-in. It binds to the loopback address, answers only requests for
`127.0.0.1` or `localhost` (which blocks DNS rebinding), sends a content security policy and related
headers, serves no interactive documentation, and never returns database error text.

Design rules: colour, spacing and type come from `web/src/styles/tokens.css`; every chart has a
table view; every data view has loading, empty, error and loaded states; direction of change is
shown with an arrow and wording, not colour alone. Sections are set apart by rules and space, not
cards. Amounts are Philippine pesos, formatted in `web/src/lib/format-values.ts`; tables name the
unit in the column header. See [design-review.md](design-review.md).

## Running and monitoring

`python -m retailiq run` is ingest plus transform for a scheduler. It logs to
`logs/retailiq.log` (rotated) and exits 1 on an unrecognised source file, a failed critical check
or an unreachable database. `status` reads `etl.pipeline_run` and `etl.dq_result` and reports the
last run, the last successful load, files waiting, warning checks from the last good run and any
problem: a failed run, a run stuck for over an hour, or data older than `--max-age-hours`
(default 36). It exits 1 when there is a problem, so a scheduler or a script can alert on it.

GitHub Actions runs flake8 and the Python tests against a PostgreSQL 18 service, and the type
check, lint, tests, build and a dependency audit for the web app, on every pull request and every
push to `main`.

## Design decisions

| Decision | Reason | Revisit when |
|----------|--------|--------------|
| Plain SQL run by a small Python runner | The brief puts dbt after the core pipeline; one dependency | Models need lineage tooling or several contributors: move to dbt Core |
| No Airflow yet | It does not run natively on Windows and needs Docker or WSL | Scheduling is added |
| Generated data | Public retail datasets lack inventory, employees and payments together, and give no control totals | A real source is available |
| One currency, the Philippine peso | The sources carry one | A second currency appears |
| Materialized views for reporting | Reports stay fast and always match the facts of a committed run | A refresh slows loads noticeably: refresh only changed days |
| Marts dropped and rebuilt by `init-db` | A changed metric definition reaches existing warehouses without a migration tool | Rebuilding takes long enough to matter |
| React, TypeScript and FastAPI | Full control over layout, states and accessibility | |

## Known limits

- A sale that arrives before its product or store is rejected; replay the file afterwards by
  setting its `processed_run_id` back to `NULL`.
- Replaying an older file on its own overwrites newer corrections to the same keys.
- A back-dated master change does not re-point facts that are already loaded.
- Schema scripts create missing objects but do not migrate existing tables (marts excepted).
- A deletion in a source system is not detected.
- Stock history is weekly, so the page cannot show a stock-out that began and ended between two
  counts.
- Payments are dated by when they were made, which for these sources is the sale date. A source
  that pays later would show a difference on the payments line until the money arrives.
- Employee sales cover only till sales, and the list stops at the 100 employees with the most
  sales. A transfer between stores shows under the store where most was sold.
- Customer figures cover only orders with a customer attached. A customer who signs up but does not
  order is not counted, and a customer's region and signup date are the latest values.
- The customer report takes about a second for a year of data on the development PC. It scores
  RFM twice, once for segments and once for top customers; store the scores if that matters.
- Names of customers are shown on the page (the data is generated); email addresses are not
  selected by any report query.
- Master data is a full snapshot, so history is only as fine as the delivery frequency.
