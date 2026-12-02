-- POS lines are flat CSV rows; e-commerce orders nest their lines. Both become silver.sales_line.
-- Known limit: a sale whose product or store arrives in a later run is rejected; replay the file then.

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, 'order_without_lines', payload
FROM pending
WHERE entity = 'ecommerce.orders'
  AND CASE WHEN jsonb_typeof(payload -> 'lines') = 'array'
           THEN jsonb_array_length(payload -> 'lines') = 0
           ELSE true END;

CREATE TEMP TABLE staged_sale ON COMMIT DROP AS
WITH source AS (
    SELECT file_id, row_number, entity, 'POS' AS source_system, payload AS record,
           payload ->> 'receipt_no' AS transaction_id,
           payload ->> 'line_no' AS line_number,
           payload ->> 'sold_at' AS sold_at,
           payload ->> 'store_code' AS store_code,
           payload ->> 'customer_code' AS customer_code,
           payload ->> 'cashier_code' AS employee_code,
           payload ->> 'sku' AS product_code,
           payload ->> 'qty' AS quantity,
           payload ->> 'unit_price' AS unit_price,
           payload ->> 'discount' AS discount_amount
    FROM pending
    WHERE entity = 'pos.sales'
    UNION ALL
    SELECT o.file_id, o.row_number, o.entity, 'ECOM',
           jsonb_build_object('order_id', o.payload -> 'order_id', 'line', item.line),
           o.payload ->> 'order_id',
           item.line ->> 'line',
           o.payload ->> 'ordered_at',
           'ONLINE',
           o.payload ->> 'customer_id',
           NULL,
           item.line ->> 'sku',
           item.line ->> 'quantity',
           item.line ->> 'unit_price',
           item.line ->> 'discount'
    FROM pending AS o
    CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(o.payload -> 'lines') = 'array'
             THEN o.payload -> 'lines' ELSE '[]'::jsonb END) AS item(line)
    WHERE o.entity = 'ecommerce.orders'
),
typed AS MATERIALIZED (
    SELECT file_id, row_number, entity, source_system, record,
           etl.clean_code(transaction_id) AS transaction_id,
           etl.to_count(line_number) AS line_number,
           etl.to_timestamp_strict(sold_at) AS sold_at,
           etl.clean_code(store_code) AS store_code,
           etl.clean_code(customer_code) AS customer_code,
           etl.clean_code(employee_code) AS employee_code,
           etl.clean_code(product_code) AS product_code,
           etl.to_count(quantity) AS quantity,
           etl.to_amount(unit_price) AS unit_price,
           etl.to_amount(discount_amount) AS discount_amount
    FROM source
),
validated AS MATERIALIZED (
    SELECT t.*,
           CASE
               WHEN transaction_id IS NULL OR line_number IS NULL THEN 'missing_key'
               WHEN sold_at IS NULL THEN 'invalid_timestamp'
               WHEN coalesce(quantity, 0) = 0 THEN 'invalid_quantity'
               WHEN unit_price IS NULL OR discount_amount IS NULL
                    OR discount_amount > quantity::numeric * unit_price THEN 'invalid_amount'
               WHEN NOT EXISTS (SELECT 1 FROM silver.store_version AS s
                                WHERE s.store_code = t.store_code) THEN 'unknown_store'
               WHEN NOT EXISTS (SELECT 1 FROM silver.product_version AS p
                                WHERE p.product_code = t.product_code) THEN 'unknown_product'
           END AS error
    FROM typed AS t
)
-- The newest copy of a key wins. Repeats inside its file are duplicates; copies in older
-- files are superseded, which is a normal redelivery.
SELECT v.*,
       coalesce(error, CASE
           WHEN row_number() OVER copies = 1 THEN NULL
           WHEN file_id = first_value(file_id) OVER copies THEN 'duplicate'
           ELSE 'superseded'
       END) AS reject_reason
FROM validated AS v
WINDOW copies AS (PARTITION BY source_system, transaction_id, line_number, error IS NULL
                  ORDER BY file_id DESC, row_number DESC);

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, reject_reason, record
FROM staged_sale
WHERE reject_reason IS NOT NULL;

INSERT INTO silver.sales_line AS target
    (source_system, transaction_id, line_number, sold_at, store_code, customer_code,
     employee_code, product_code, quantity, unit_price, discount_amount, run_id)
SELECT source_system, transaction_id, line_number, sold_at, store_code, customer_code,
       employee_code, product_code, quantity, unit_price, discount_amount, etl.current_run_id()
FROM staged_sale
WHERE reject_reason IS NULL
ON CONFLICT (source_system, transaction_id, line_number) DO UPDATE
SET sold_at = excluded.sold_at, store_code = excluded.store_code,
    customer_code = excluded.customer_code, employee_code = excluded.employee_code,
    product_code = excluded.product_code, quantity = excluded.quantity,
    unit_price = excluded.unit_price, discount_amount = excluded.discount_amount,
    run_id = excluded.run_id
WHERE (target.sold_at, target.store_code, target.customer_code, target.employee_code,
       target.product_code, target.quantity, target.unit_price, target.discount_amount)
      IS DISTINCT FROM
      (excluded.sold_at, excluded.store_code, excluded.customer_code, excluded.employee_code,
       excluded.product_code, excluded.quantity, excluded.unit_price, excluded.discount_amount);

ANALYZE silver.sales_line;
