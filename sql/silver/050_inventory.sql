CREATE TEMP TABLE staged_inventory ON COMMIT DROP AS
WITH typed AS MATERIALIZED (
    SELECT file_id, row_number, entity, payload AS record,
           etl.to_timestamp_strict(payload ->> 'snapshot_date')::date AS snapshot_date,
           etl.clean_code(payload ->> 'store_code') AS store_code,
           etl.clean_code(payload ->> 'sku') AS product_code,
           etl.to_count(payload ->> 'on_hand') AS quantity_on_hand,
           etl.to_count(payload ->> 'reorder_point') AS reorder_point
    FROM pending
    WHERE entity = 'inventory.stock_snapshots'
),
validated AS MATERIALIZED (
    SELECT t.*,
           CASE
               WHEN snapshot_date IS NULL THEN 'invalid_timestamp'
               WHEN quantity_on_hand IS NULL OR reorder_point IS NULL THEN 'invalid_quantity'
               WHEN NOT EXISTS (SELECT 1 FROM silver.store_version AS s
                                WHERE s.store_code = t.store_code) THEN 'unknown_store'
               WHEN NOT EXISTS (SELECT 1 FROM silver.product_version AS p
                                WHERE p.product_code = t.product_code) THEN 'unknown_product'
           END AS error
    FROM typed AS t
)
SELECT v.*,
       coalesce(error, CASE
           WHEN row_number() OVER copies = 1 THEN NULL
           WHEN file_id = first_value(file_id) OVER copies THEN 'duplicate'
           ELSE 'superseded'
       END) AS reject_reason
FROM validated AS v
WINDOW copies AS (PARTITION BY snapshot_date, store_code, product_code, error IS NULL
                  ORDER BY file_id DESC, row_number DESC);

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, reject_reason, record
FROM staged_inventory
WHERE reject_reason IS NOT NULL;

INSERT INTO silver.inventory_snapshot AS target
    (snapshot_date, store_code, product_code, quantity_on_hand, reorder_point, run_id)
SELECT snapshot_date, store_code, product_code, quantity_on_hand, reorder_point,
       etl.current_run_id()
FROM staged_inventory
WHERE reject_reason IS NULL
ON CONFLICT (snapshot_date, store_code, product_code) DO UPDATE
SET quantity_on_hand = excluded.quantity_on_hand, reorder_point = excluded.reorder_point,
    run_id = excluded.run_id
WHERE (target.quantity_on_hand, target.reorder_point)
      IS DISTINCT FROM (excluded.quantity_on_hand, excluded.reorder_point);

ANALYZE silver.inventory_snapshot;
