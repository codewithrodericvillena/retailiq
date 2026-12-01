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
| Critical, rolls back | One current version per dimension code; no overlapping version ranges; silver-to-gold reconciliation for sales, returns, payments and inventory; reporting mart equals the facts; returns not above the quantity or amount sold; rejects at most 5% of records received |
| Warning, recorded | Payments differ from transaction total; unresolved customer or employee code; current customers without email |

## Metric definitions

Amounts and counts are defined once, in the materialized view
`analytics.daily_store_performance` (one row per day and store). The transform run refreshes it in
the same transaction as the facts. Ratios are computed from summed values in
`sql/analytics/store_performance.sql`, never by averaging ratios.

| Metric | Definition |
|--------|------------|
| Net sales | `sum(fact_sales.net_amount)` (after discounts, before returns) |
| Net revenue | Net sales − `sum(fact_returns.refund_amount)` |
| Cost of goods sold | `sum(fact_sales.cost_amount)` − `sum(fact_returns.cost_amount)` |
| Gross profit | Net revenue − cost of goods sold |
| Gross margin | Gross profit ÷ net revenue |
| Orders | Distinct (source system, transaction id) |
| Average order value | Net sales ÷ orders |
| Return rate | Units returned in the period ÷ units sold in the period |

Returns count on the date of the return, so a short period can contain returns of earlier sales.

### Comparisons

| Choice | Compared with |
|--------|---------------|
| Previous year | The same calendar dates one year earlier. Weekdays shift by a day or two. |
| Previous period | The same number of days immediately before |

A total is compared only when data covers the whole earlier period; otherwise the dashboard says
there is no comparison. Months cut by the selected range are marked partial, and both lines cover
the same days.

## Dashboard

```mermaid
flowchart LR
    M[(analytics mart)] --> Q[sql/analytics] --> A[FastAPI<br/>read-only] --> W[React app]
```

| Part | Responsibility |
|------|----------------|
| `reporting.py` | Runs report queries and works out comparison periods |
| `api.py` | Validates input, shapes responses, serves the built app |
| `web/src/api` | Typed client and data-fetching hooks |
| `web/src/ui` | Generic components; knows nothing about retail |
| `web/src/domain` | Filters, key figures, trend chart, store ranking |
| `web/src/pages` | Page composition and the filter state held in the URL |

Each request runs in one read-only, repeatable-read transaction, so the figures on a page agree
even if a load commits meanwhile. The API binds to the loopback address and has no sign-in.

Design rules: colour, spacing and type come from `web/src/styles/tokens.css`; every chart has a
table view; every data view has loading, empty, error and loaded states; direction of change is
shown with an arrow and wording, not colour alone. Amounts are displayed as US dollars, set in
`web/src/lib/format-values.ts`.

## Design decisions

| Decision | Reason | Revisit when |
|----------|--------|--------------|
| Plain SQL run by a small Python runner | The brief puts dbt after the core pipeline; one dependency | Models need lineage tooling or several contributors: move to dbt Core |
| No Airflow yet | It does not run natively on Windows and needs Docker or WSL | Scheduling is added |
| Generated data | Public retail datasets lack inventory, employees and payments together, and give no control totals | A real source is available |
| One currency | The sources carry one | A second currency appears |
| Materialized view for reporting | Reports stay fast and always match the facts of a committed run | A refresh slows loads noticeably: refresh only changed days |
| React, TypeScript and FastAPI | Full control over layout, states and accessibility | |

## Known limits

- A sale that arrives before its product or store is rejected; replay the file afterwards by
  setting its `processed_run_id` back to `NULL`.
- Replaying an older file on its own overwrites newer corrections to the same keys.
- A back-dated master change does not re-point facts that are already loaded.
- Schema scripts create missing objects but do not migrate existing tables.
- A deletion in a source system is not detected.
- Master data is a full snapshot, so history is only as fine as the delivery frequency.
