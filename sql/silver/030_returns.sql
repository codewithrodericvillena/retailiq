-- A return is accepted only when it points at a known sales line that happened before it.

CREATE TEMP TABLE staged_return ON COMMIT DROP AS
WITH source AS (
    SELECT file_id, row_number, entity, 'POS' AS source_system, payload AS record,
           payload ->> 'return_no' AS return_id,
           payload ->> 'receipt_no' AS transaction_id,
           payload ->> 'line_no' AS line_number,
           payload ->> 'returned_at' AS returned_at,
           payload ->> 'qty' AS quantity,
           payload ->> 'refund_amount' AS refund_amount,
           payload ->> 'reason' AS reason
    FROM pending
    WHERE entity = 'pos.returns'
    UNION ALL
    SELECT file_id, row_number, entity, 'ECOM', payload,
           payload ->> 'return_id',
           payload ->> 'order_id',
           payload ->> 'line',
           payload ->> 'returned_at',
           payload ->> 'quantity',
           payload ->> 'refund',
           payload ->> 'reason'
    FROM pending
    WHERE entity = 'ecommerce.returns'
),
typed AS MATERIALIZED (
    SELECT file_id, row_number, entity, source_system, record,
           etl.clean_code(return_id) AS return_id,
           etl.clean_code(transaction_id) AS transaction_id,
           etl.to_count(line_number) AS line_number,
           etl.to_timestamp_strict(returned_at) AS returned_at,
           etl.to_count(quantity) AS quantity,
           etl.to_amount(refund_amount) AS refund_amount,
           coalesce(etl.clean_text(reason), 'Not stated') AS reason
    FROM source
),
validated AS MATERIALIZED (
    SELECT t.*,
           CASE
               WHEN t.return_id IS NULL OR t.transaction_id IS NULL OR t.line_number IS NULL
                   THEN 'missing_key'
               WHEN t.returned_at IS NULL THEN 'invalid_timestamp'
               WHEN s.transaction_id IS NULL THEN 'unknown_sale'
               WHEN t.returned_at < s.sold_at THEN 'return_before_sale'
               WHEN coalesce(t.quantity, 0) = 0 OR t.quantity > s.quantity THEN 'invalid_quantity'
               WHEN t.refund_amount IS NULL THEN 'invalid_amount'
           END AS error
    FROM typed AS t
    LEFT JOIN silver.sales_line AS s USING (source_system, transaction_id, line_number)
)
SELECT v.*,
       coalesce(error, CASE
           WHEN row_number() OVER copies = 1 THEN NULL
           WHEN file_id = first_value(file_id) OVER copies THEN 'duplicate'
           ELSE 'superseded'
       END) AS reject_reason
FROM validated AS v
WINDOW copies AS (PARTITION BY source_system, return_id, error IS NULL
                  ORDER BY file_id DESC, row_number DESC);

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, reject_reason, record
FROM staged_return
WHERE reject_reason IS NOT NULL;

INSERT INTO silver.sales_return AS target
    (source_system, return_id, transaction_id, line_number, returned_at, quantity,
     refund_amount, reason, run_id)
SELECT source_system, return_id, transaction_id, line_number, returned_at, quantity,
       refund_amount, reason, etl.current_run_id()
FROM staged_return
WHERE reject_reason IS NULL
ON CONFLICT (source_system, return_id) DO UPDATE
SET transaction_id = excluded.transaction_id, line_number = excluded.line_number,
    returned_at = excluded.returned_at, quantity = excluded.quantity,
    refund_amount = excluded.refund_amount, reason = excluded.reason, run_id = excluded.run_id
WHERE (target.transaction_id, target.line_number, target.returned_at, target.quantity,
       target.refund_amount, target.reason)
      IS DISTINCT FROM
      (excluded.transaction_id, excluded.line_number, excluded.returned_at, excluded.quantity,
       excluded.refund_amount, excluded.reason);

ANALYZE silver.sales_return;
