-- Master data arrives as full snapshots, so repeats of a version are expected, not rejects.
-- A version is identified by (business code, updated_at); the latest delivery of it wins.
-- Silver staging CTEs are MATERIALIZED so each value is parsed once, not once per reference.

-- Products
CREATE TEMP TABLE staged_product ON COMMIT DROP AS
WITH parsed AS MATERIALIZED (
    SELECT file_id, row_number, entity, payload,
           etl.clean_code(payload ->> 'sku') AS product_code,
           etl.to_timestamp_strict(payload ->> 'updated_at') AS source_updated_at,
           etl.clean_text(payload ->> 'product_name') AS product_name,
           initcap(etl.clean_text(payload ->> 'category')) AS category,
           initcap(etl.clean_text(payload ->> 'subcategory')) AS subcategory,
           etl.clean_text(payload ->> 'brand') AS brand,
           etl.to_amount(payload ->> 'unit_price') AS unit_price,
           etl.to_amount(payload ->> 'unit_cost') AS unit_cost
    FROM pending
    WHERE entity = 'master.products'
)
SELECT *,
       num_nulls(product_code, source_updated_at, product_name, category,
                 subcategory, brand, unit_price, unit_cost) = 0 AS is_valid
FROM parsed;

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, 'invalid_master_record', payload
FROM staged_product
WHERE NOT is_valid;

INSERT INTO silver.product_version AS target
    (product_code, source_updated_at, product_name, category, subcategory, brand,
     unit_price, unit_cost, run_id)
SELECT DISTINCT ON (product_code, source_updated_at)
       product_code, source_updated_at, product_name, category, subcategory, brand,
       unit_price, unit_cost, etl.current_run_id()
FROM staged_product
WHERE is_valid
ORDER BY product_code, source_updated_at, file_id DESC, row_number DESC
ON CONFLICT (product_code, source_updated_at) DO UPDATE
SET product_name = excluded.product_name, category = excluded.category,
    subcategory = excluded.subcategory, brand = excluded.brand,
    unit_price = excluded.unit_price, unit_cost = excluded.unit_cost, run_id = excluded.run_id
WHERE (target.product_name, target.category, target.subcategory, target.brand,
       target.unit_price, target.unit_cost)
      IS DISTINCT FROM
      (excluded.product_name, excluded.category, excluded.subcategory, excluded.brand,
       excluded.unit_price, excluded.unit_cost);

-- Customers. A malformed email is dropped (kept in bronze); the customer stays.
CREATE TEMP TABLE staged_customer ON COMMIT DROP AS
WITH parsed AS MATERIALIZED (
    SELECT file_id, row_number, entity, payload,
           etl.clean_code(payload ->> 'customer_code') AS customer_code,
           etl.to_timestamp_strict(payload ->> 'updated_at') AS source_updated_at,
           etl.clean_text(payload ->> 'first_name') AS first_name,
           etl.clean_text(payload ->> 'last_name') AS last_name,
           lower(etl.clean_text(payload ->> 'email')) AS email,
           etl.clean_text(payload ->> 'city') AS city,
           initcap(etl.clean_text(payload ->> 'region')) AS region,
           etl.to_timestamp_strict(payload ->> 'signup_date')::date AS signup_date
    FROM pending
    WHERE entity = 'master.customers'
)
SELECT *,
       num_nulls(customer_code, source_updated_at, first_name, last_name,
                 city, region, signup_date) = 0 AS is_valid
FROM parsed;

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, 'invalid_master_record', payload
FROM staged_customer
WHERE NOT is_valid;

INSERT INTO silver.customer_version AS target
    (customer_code, source_updated_at, first_name, last_name, email, city, region,
     signup_date, run_id)
SELECT DISTINCT ON (customer_code, source_updated_at)
       customer_code, source_updated_at, first_name, last_name,
       CASE WHEN email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN email END,
       city, region, signup_date, etl.current_run_id()
FROM staged_customer
WHERE is_valid
ORDER BY customer_code, source_updated_at, file_id DESC, row_number DESC
ON CONFLICT (customer_code, source_updated_at) DO UPDATE
SET first_name = excluded.first_name, last_name = excluded.last_name, email = excluded.email,
    city = excluded.city, region = excluded.region, signup_date = excluded.signup_date,
    run_id = excluded.run_id
WHERE (target.first_name, target.last_name, target.email, target.city, target.region,
       target.signup_date)
      IS DISTINCT FROM
      (excluded.first_name, excluded.last_name, excluded.email, excluded.city, excluded.region,
       excluded.signup_date);

-- Stores
CREATE TEMP TABLE staged_store ON COMMIT DROP AS
WITH parsed AS MATERIALIZED (
    SELECT file_id, row_number, entity, payload,
           etl.clean_code(payload ->> 'store_code') AS store_code,
           etl.to_timestamp_strict(payload ->> 'updated_at') AS source_updated_at,
           etl.clean_text(payload ->> 'store_name') AS store_name,
           etl.clean_text(payload ->> 'city') AS city,
           initcap(etl.clean_text(payload ->> 'region')) AS region,
           initcap(etl.clean_text(payload ->> 'store_type')) AS store_type,
           etl.to_timestamp_strict(payload ->> 'opened_date')::date AS opened_date
    FROM pending
    WHERE entity = 'master.stores'
)
SELECT *,
       num_nulls(store_code, source_updated_at, store_name, city, region,
                 store_type, opened_date) = 0 AS is_valid
FROM parsed;

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, 'invalid_master_record', payload
FROM staged_store
WHERE NOT is_valid;

INSERT INTO silver.store_version AS target
    (store_code, source_updated_at, store_name, city, region, store_type, opened_date, run_id)
SELECT DISTINCT ON (store_code, source_updated_at)
       store_code, source_updated_at, store_name, city, region, store_type, opened_date,
       etl.current_run_id()
FROM staged_store
WHERE is_valid
ORDER BY store_code, source_updated_at, file_id DESC, row_number DESC
ON CONFLICT (store_code, source_updated_at) DO UPDATE
SET store_name = excluded.store_name, city = excluded.city, region = excluded.region,
    store_type = excluded.store_type, opened_date = excluded.opened_date, run_id = excluded.run_id
WHERE (target.store_name, target.city, target.region, target.store_type, target.opened_date)
      IS DISTINCT FROM
      (excluded.store_name, excluded.city, excluded.region, excluded.store_type,
       excluded.opened_date);

-- Employees
CREATE TEMP TABLE staged_employee ON COMMIT DROP AS
WITH parsed AS MATERIALIZED (
    SELECT file_id, row_number, entity, payload,
           etl.clean_code(payload ->> 'employee_code') AS employee_code,
           etl.to_timestamp_strict(payload ->> 'updated_at') AS source_updated_at,
           etl.clean_text(payload ->> 'full_name') AS full_name,
           etl.clean_text(payload ->> 'job_title') AS job_title,
           etl.clean_code(payload ->> 'store_code') AS store_code,
           etl.to_timestamp_strict(payload ->> 'hire_date')::date AS hire_date
    FROM pending
    WHERE entity = 'master.employees'
)
SELECT *,
       num_nulls(employee_code, source_updated_at, full_name, job_title,
                 store_code, hire_date) = 0 AS is_valid
FROM parsed;

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, 'invalid_master_record', payload
FROM staged_employee
WHERE NOT is_valid;

INSERT INTO silver.employee_version AS target
    (employee_code, source_updated_at, full_name, job_title, store_code, hire_date, run_id)
SELECT DISTINCT ON (employee_code, source_updated_at)
       employee_code, source_updated_at, full_name, job_title, store_code, hire_date,
       etl.current_run_id()
FROM staged_employee
WHERE is_valid
ORDER BY employee_code, source_updated_at, file_id DESC, row_number DESC
ON CONFLICT (employee_code, source_updated_at) DO UPDATE
SET full_name = excluded.full_name, job_title = excluded.job_title,
    store_code = excluded.store_code, hire_date = excluded.hire_date, run_id = excluded.run_id
WHERE (target.full_name, target.job_title, target.store_code, target.hire_date)
      IS DISTINCT FROM
      (excluded.full_name, excluded.job_title, excluded.store_code, excluded.hire_date);

ANALYZE silver.product_version;
ANALYZE silver.store_version;
