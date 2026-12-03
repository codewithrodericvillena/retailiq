-- Calendar: whole years covering every silver date, so BI time intelligence has no gaps.
INSERT INTO gold.dim_date
    (date_key, full_date, day_of_week, day_name, is_weekend, iso_week, month_number,
     month_name, month_start, quarter_number, year_number)
SELECT etl.date_key(day::date), day::date,
       extract(isodow FROM day), to_char(day, 'FMDay'), extract(isodow FROM day) IN (6, 7),
       extract(week FROM day), extract(month FROM day), to_char(day, 'FMMonth'),
       date_trunc('month', day)::date, extract(quarter FROM day), extract(year FROM day)
FROM (
    SELECT date_trunc('year', min(value)) AS first_day,
           date_trunc('year', max(value)) + interval '1 year - 1 day' AS last_day
    FROM (
        SELECT sold_at::date AS value FROM silver.sales_line
        UNION ALL SELECT returned_at::date FROM silver.sales_return
        UNION ALL SELECT paid_at::date FROM silver.payment
        UNION ALL SELECT snapshot_date FROM silver.inventory_snapshot
    ) AS observed
) AS bounds
CROSS JOIN LATERAL generate_series(first_day, last_day, interval '1 day') AS day
ON CONFLICT (date_key) DO NOTHING;

-- Known limit: facts keep the dimension key resolved at load time; a back-dated master change
-- does not re-point already loaded facts. Reprocess the affected files if that ever happens.
INSERT INTO gold.dim_product
    (product_code, product_name, category, subcategory, brand, unit_price, unit_cost,
     source_updated_at)
SELECT product_code, product_name, category, subcategory, brand, unit_price, unit_cost,
       source_updated_at
FROM silver.product_version
WHERE run_id = etl.current_run_id()
ORDER BY product_code, source_updated_at
ON CONFLICT (product_code, source_updated_at) DO UPDATE
SET product_name = excluded.product_name, category = excluded.category,
    subcategory = excluded.subcategory, brand = excluded.brand,
    unit_price = excluded.unit_price, unit_cost = excluded.unit_cost;
CALL gold.refresh_scd2_ranges('gold.dim_product', 'product_code', 'product_key');

INSERT INTO gold.dim_customer
    (customer_code, first_name, last_name, email, city, region, signup_date, source_updated_at)
SELECT customer_code, first_name, last_name, email, city, region, signup_date, source_updated_at
FROM silver.customer_version
WHERE run_id = etl.current_run_id()
ORDER BY customer_code, source_updated_at
ON CONFLICT (customer_code, source_updated_at) DO UPDATE
SET first_name = excluded.first_name, last_name = excluded.last_name, email = excluded.email,
    city = excluded.city, region = excluded.region, signup_date = excluded.signup_date;
CALL gold.refresh_scd2_ranges('gold.dim_customer', 'customer_code', 'customer_key');

INSERT INTO gold.dim_store
    (store_code, store_name, city, region, store_type, opened_date, source_updated_at)
SELECT store_code, store_name, city, region, store_type, opened_date, source_updated_at
FROM silver.store_version
WHERE run_id = etl.current_run_id()
ORDER BY store_code, source_updated_at
ON CONFLICT (store_code, source_updated_at) DO UPDATE
SET store_name = excluded.store_name, city = excluded.city, region = excluded.region,
    store_type = excluded.store_type, opened_date = excluded.opened_date;
CALL gold.refresh_scd2_ranges('gold.dim_store', 'store_code', 'store_key');

INSERT INTO gold.dim_employee
    (employee_code, full_name, job_title, store_code, hire_date, source_updated_at)
SELECT employee_code, full_name, job_title, store_code, hire_date, source_updated_at
FROM silver.employee_version
WHERE run_id = etl.current_run_id()
ORDER BY employee_code, source_updated_at
ON CONFLICT (employee_code, source_updated_at) DO UPDATE
SET full_name = excluded.full_name, job_title = excluded.job_title,
    store_code = excluded.store_code, hire_date = excluded.hire_date;
CALL gold.refresh_scd2_ranges('gold.dim_employee', 'employee_code', 'employee_key');

INSERT INTO gold.dim_payment (payment_method)
SELECT DISTINCT payment_method
FROM silver.payment
WHERE run_id = etl.current_run_id()
ORDER BY payment_method
ON CONFLICT (payment_method) DO NOTHING;

ANALYZE gold.dim_date;
ANALYZE gold.dim_product;
ANALYZE gold.dim_customer;
ANALYZE gold.dim_store;
ANALYZE gold.dim_employee;
