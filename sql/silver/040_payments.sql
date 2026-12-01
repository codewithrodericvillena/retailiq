-- Payment method spellings differ per source ("Credit Card", "credit_card", "CREDIT CARD").

CREATE TEMP TABLE staged_payment ON COMMIT DROP AS
WITH source AS (
    SELECT file_id, row_number, entity, 'POS' AS source_system, payload AS record,
           payload ->> 'payment_no' AS payment_id,
           payload ->> 'receipt_no' AS transaction_id,
           payload ->> 'paid_at' AS paid_at,
           payload ->> 'method' AS payment_method,
           payload ->> 'amount' AS amount
    FROM pending
    WHERE entity = 'pos.payments'
    UNION ALL
    SELECT o.file_id, o.row_number, o.entity, 'ECOM',
           jsonb_build_object('order_id', o.payload -> 'order_id', 'payment', item.payment),
           item.payment ->> 'payment_id',
           o.payload ->> 'order_id',
           item.payment ->> 'paid_at',
           item.payment ->> 'method',
           item.payment ->> 'amount'
    FROM pending AS o
    CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(o.payload -> 'payments') = 'array'
             THEN o.payload -> 'payments' ELSE '[]'::jsonb END) AS item(payment)
    WHERE o.entity = 'ecommerce.orders'
),
typed AS MATERIALIZED (
    SELECT file_id, row_number, entity, source_system, record,
           etl.clean_code(payment_id) AS payment_id,
           etl.clean_code(transaction_id) AS transaction_id,
           etl.to_timestamp_strict(paid_at) AS paid_at,
           CASE lower(regexp_replace(payment_method, '[\s_-]+', '', 'g'))
               WHEN 'cash' THEN 'Cash'
               WHEN 'creditcard' THEN 'Credit Card'
               WHEN 'debitcard' THEN 'Debit Card'
               WHEN 'ewallet' THEN 'E-Wallet'
               WHEN 'banktransfer' THEN 'Bank Transfer'
           END AS payment_method,
           etl.to_amount(amount) AS amount
    FROM source
),
validated AS MATERIALIZED (
    SELECT t.*,
           CASE
               WHEN payment_id IS NULL OR transaction_id IS NULL THEN 'missing_key'
               WHEN paid_at IS NULL THEN 'invalid_timestamp'
               WHEN payment_method IS NULL THEN 'unknown_payment_method'
               WHEN coalesce(amount, 0) = 0 THEN 'invalid_amount'
               WHEN NOT EXISTS (SELECT 1 FROM silver.sales_line AS s
                                WHERE s.source_system = t.source_system
                                  AND s.transaction_id = t.transaction_id) THEN 'unknown_sale'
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
WINDOW copies AS (PARTITION BY source_system, payment_id, error IS NULL
                  ORDER BY file_id DESC, row_number DESC);

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), file_id, row_number, entity, reject_reason, record
FROM staged_payment
WHERE reject_reason IS NOT NULL;

INSERT INTO silver.payment AS target
    (source_system, payment_id, transaction_id, paid_at, payment_method, amount, run_id)
SELECT source_system, payment_id, transaction_id, paid_at, payment_method, amount,
       etl.current_run_id()
FROM staged_payment
WHERE reject_reason IS NULL
ON CONFLICT (source_system, payment_id) DO UPDATE
SET transaction_id = excluded.transaction_id, paid_at = excluded.paid_at,
    payment_method = excluded.payment_method, amount = excluded.amount, run_id = excluded.run_id
WHERE (target.transaction_id, target.paid_at, target.payment_method, target.amount)
      IS DISTINCT FROM
      (excluded.transaction_id, excluded.paid_at, excluded.payment_method, excluded.amount);

ANALYZE silver.payment;
