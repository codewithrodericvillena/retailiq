# RetailIQ

[![CI](https://github.com/codewithrodericvillena/retailiq/actions/workflows/ci.yml/badge.svg)](https://github.com/codewithrodericvillena/retailiq/actions/workflows/ci.yml)

**Turning retail data into business intelligence.**

A retail data warehouse built on PostgreSQL with a Bronze, Silver and Gold (Medallion) pipeline
and a star schema.

## Status

| Part | State |
|------|-------|
| Simulated source systems (POS, e-commerce, inventory, master data) | Built |
| Bronze, Silver, Gold layers with incremental loading | Built |
| Star schema with SCD Type 2 dimensions | Built |
| Data quality gate and rejected-record quarantine | Built |
| Reporting marts and report API | Built for the pages below |
| Web dashboard: executive overview, sales, store, customer, inventory and financial analytics | Built |
| Scheduled loading (`run`) and health checks (`status`) | Built |
| Continuous integration (tests on every pull request) | Built |
| Public demo on GitHub Pages, from saved reports | Built |
| Power BI report, dbt, Airflow, Docker | Planned |

The data is generated, not real, and priced in Philippine pesos. The generator also injects bad
records and writes control totals, so the tests can show that warehouse figures match the sources
to the centavo.

## Requirements

- Python 3.12 or later
- PostgreSQL 16 or later (developed on 18), with a role that may create databases
- Node.js 22.22+, 24.15+ or 26+, for the dashboard (developed on 26)

## Setup (Windows PowerShell)

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env      # then set PGPASSWORD in .env
```

## Run the pipeline

```powershell
.venv\Scripts\python.exe -m retailiq generate    # 24 months of source files in data/landing
.venv\Scripts\python.exe -m retailiq init-db     # create the database and schema
.venv\Scripts\python.exe -m retailiq ingest      # files -> bronze
.venv\Scripts\python.exe -m retailiq transform   # bronze -> silver -> gold, quality gated
```

`ingest` and `transform` are safe to repeat: loaded files are skipped and loads are keyed upserts.
To load new data, add a batch folder under `data/landing` and run both again.
`generate` will not write into a folder that already has files.
`init-db` is also safe to repeat. Run it again after updating the code: it creates new objects and
rebuilds the reporting marts so that changed metric definitions apply.

## The dashboard

Six pages, each with period, region and comparison filters that stay in the address, and each
with loading, empty and error states.

| | |
|---|---|
| ![Executive overview](docs/screenshots/overview.png) | ![Sales analytics](docs/screenshots/sales.png) |
| **Executive overview**: revenue, profit, margin and store ranking | **Sales analytics**: revenue trend; sales by category, region and product |
| ![Store performance](docs/screenshots/stores.png) | ![Customer analytics](docs/screenshots/customers.png) |
| **Store performance**: stores against similar stores and a year earlier | **Customer analytics**: new and returning customers, RFM segments |
| ![Inventory analytics](docs/screenshots/inventory.png) | ![Financial analytics](docs/screenshots/finance.png) |
| **Inventory analytics**: stock value, alerts and weeks of cover | **Financial analytics**: income statement, profit, refunds and payments |

The data model, pipeline and dashboard flow are drawn in [docs/architecture.md](docs/architecture.md).

## Run the dashboard

| Page | Answers |
|------|---------|
| Executive overview | Net revenue and growth, profit, margin, orders, order value, return rate, store ranking |
| Sales analytics | Daily, monthly and yearly sales; sales by category, region and product; comparisons |
| Financial analytics | Income statement from gross sales to gross profit against the earlier period; profit, cost, margin, discounts and refunds by month; profit by category and region; refunds by reason; payments by method reconciled to net sales |
| Store performance | Revenue and profit per store; stores compared with similar stores and a year earlier; a chart per store on one scale; regional performance; employee sales at the till |
| Customer analytics | Active, new and returning customers; orders per customer and average order; RFM segments with revenue and lifetime value; customers by number of orders; top customers |
| Inventory analytics | Stock value and units at the latest weekly count, stock alerts for items at or below their reorder point, weeks of cover, stock by category, region and product, weekly stock history |

```powershell
cd web
npm install
npm run build
cd ..
.venv\Scripts\python.exe -m retailiq serve      # http://127.0.0.1:8000
```

The server listens on this computer only. It has no sign-in, so do not expose it to a network.

For front-end development, keep `serve` running and start `npm run dev` in `web`; Vite serves the
app with live reload and forwards `/api` to port 8000.

## Public demo

**https://codewithrodericvillena.github.io/retailiq/**

GitHub Pages cannot run PostgreSQL or the report API, so the demo is a snapshot: every report the
dashboard can show is saved as a JSON file, and the demo reads those files in place of the API.
The figures are the warehouse's own, taken from the real reports, not typed in. Custom dates are
left out, because a date range cannot be saved in advance. Any other combination of filters is
saved. To refresh the demo after new data is loaded:

```powershell
.venv\Scripts\python.exe -m retailiq serve      # leave running
cd web
npm run snapshot                                # all 2,341 report files; safe to stop and repeat
npm run build:demo                              # dist-demo, ready to publish
```

`npm run snapshot` skips files that already exist, so delete `web/snapshot-data` first to
replace them. Publish `web/dist-demo` as the root of the `gh-pages` branch. The demo costs nothing
to host: it is static files on a public repository.

## Run on a schedule

`run` does `ingest` and `transform` in one step. It logs to `logs/retailiq.log` (rotated, git-ignored)
and exits with code 1 on any failure: an unrecognised source file, a failed quality check or an
unreachable database. Run it as often as you like; with nothing new it does nothing.

```powershell
.venv\Scripts\python.exe -m retailiq run
.venv\Scripts\python.exe -m retailiq status                    # exits 1 when something is wrong
.venv\Scripts\python.exe -m retailiq status --max-age-hours 6  # how old the last load may be
```

`status` reports the last run, the last successful load, files waiting, warning checks from the
last good run, and any problem: a failed or stuck run, or data older than the limit (36 hours by
default). To run it every night at 02:00 with Windows Task Scheduler, from PowerShell:

```powershell
$project = "C:\path\to\retailiq"
$action = New-ScheduledTaskAction -Execute "$project\.venv\Scripts\python.exe" `
    -Argument "-m retailiq run" -WorkingDirectory $project
# Run later if the computer was off or asleep at 02:00, and keep going on battery.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "RetailIQ nightly load" -Action $action `
    -Trigger (New-ScheduledTaskTrigger -Daily -At 2am) -Settings $settings
```

The task runs as you, only while you are signed in. Check it with
`Get-ScheduledTaskInfo "RetailIQ nightly load"` (`LastTaskResult` 0 means success) and remove it with
`Unregister-ScheduledTask "RetailIQ nightly load" -Confirm:$false`.

Airflow, which the project plan names, needs Docker or Linux; this does the same job on one
Windows computer.

## Check a load

```sql
SELECT * FROM etl.pipeline_run ORDER BY run_id DESC;
SELECT * FROM etl.dq_result WHERE failed_count > 0 ORDER BY run_id DESC, severity;
SELECT entity, reason, count(*) FROM silver.rejected_record GROUP BY 1, 2 ORDER BY 1, 2;
```

## When a run fails

Nothing from a failed run reaches Silver or Gold. The error and `etl.pipeline_run.error_message`
name the failed check and the main reject reasons. The run's files stay pending, so the next
`transform` includes them again, even if a corrected file has been added.

If a delivered file is wrong, set it aside before running again. Bronze keeps its contents.

```sql
SELECT file_id, relative_path FROM bronze.ingested_file WHERE processed_run_id IS NULL;

-- Record the file against the failed run so later runs skip it.
UPDATE bronze.ingested_file SET processed_run_id = :failed_run_id WHERE file_id = :file_id;
```

## Tests

```powershell
.venv\Scripts\python.exe -m flake8 src tests
.venv\Scripts\python.exe -m pytest
cd web; npm test; npm run lint; npm run typecheck
```

Integration tests create and drop their own `retailiq_test_*` databases. They are skipped, with
the reason shown, when PostgreSQL is not reachable.

## Layout

```
src/retailiq/      generator, bronze ingestion, pipeline runner, scheduled run and status, report API, CLI
sql/schema/        tables, functions, procedures and the reporting mart
sql/silver/        cleaning, validation, de-duplication
sql/gold/          dimensions, facts and the mart refresh
sql/analytics/     report queries
sql/quality_checks.sql
web/src/ui/        generic interface components
web/src/domain/    retail components
web/src/pages/     one folder per dashboard page
tests/
.github/workflows/ci.yml   tests, lint, type check and build on every pull request
docs/screenshots/      the images above
docs/architecture.md    data model, lineage, quality rules, design decisions
docs/design-review.md   interface and code review: findings, fixes, measurements
```
