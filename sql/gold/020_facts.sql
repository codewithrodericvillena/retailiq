-- Each fact resolves the dimension version that was valid on its event date.

INSERT INTO gold.fact_sales
    (source_system, transaction_id, line_number, date_key, product_key, customer_key,
     store_key, employee_key, sold_at, quantity, unit_price, discount_amount, cost_amount)
SELECT s.source_system, s.transaction_id, s.line_number, etl.date_key(s.sold_at::date),
       p.product_key, coalesce(c.customer_key, -1), st.store_key, coalesce(e.employee_key, -1),
       s.sold_at, s.quantity, s.unit_price, s.discount_amount, s.quantity * p.unit_cost
FROM silver.sales_line AS s
JOIN gold.dim_product AS p
  ON p.product_code = s.product_code
 AND s.sold_at::date BETWEEN p.effective_from AND p.effective_to
JOIN gold.dim_store AS st
  ON st.store_code = s.store_code
 AND s.sold_at::date BETWEEN st.effective_from AND st.effective_to
LEFT JOIN gold.dim_customer AS c
  ON c.customer_code = s.customer_code
 AND s.sold_at::date BETWEEN c.effective_from AND c.effective_to
LEFT JOIN gold.dim_employee AS e
  ON e.employee_code = s.employee_code
 AND s.sold_at::date BETWEEN e.effective_from AND e.effective_to
WHERE s.run_id = etl.current_run_id()
ON CONFLICT (source_system, transaction_id, line_number) DO UPDATE
SET date_key = excluded.date_key, product_key = excluded.product_key,
    customer_key = excluded.customer_key, store_key = excluded.store_key,
    employee_key = excluded.employee_key, sold_at = excluded.sold_at,
    quantity = excluded.quantity, unit_price = excluded.unit_price,
    discount_amount = excluded.discount_amount, cost_amount = excluded.cost_amount;

ANALYZE gold.fact_sales;

-- Returns and payments inherit store and customer from the sale, and follow corrections to it.
INSERT INTO gold.fact_returns
    (source_system, return_id, transaction_id, line_number, date_key, product_key,
     customer_key, store_key, returned_at, quantity, refund_amount, cost_amount, reason)
SELECT r.source_system, r.return_id, r.transaction_id, r.line_number,
       etl.date_key(r.returned_at::date), f.product_key, f.customer_key, f.store_key,
       r.returned_at, r.quantity, r.refund_amount,
       round(f.cost_amount * r.quantity / f.quantity, 2), r.reason
FROM silver.sales_return AS r
JOIN silver.sales_line AS s USING (source_system, transaction_id, line_number)
JOIN gold.fact_sales AS f USING (source_system, transaction_id, line_number)
WHERE etl.current_run_id() IN (r.run_id, s.run_id)
ON CONFLICT (source_system, return_id) DO UPDATE
SET transaction_id = excluded.transaction_id, line_number = excluded.line_number,
    date_key = excluded.date_key, product_key = excluded.product_key,
    customer_key = excluded.customer_key, store_key = excluded.store_key,
    returned_at = excluded.returned_at, quantity = excluded.quantity,
    refund_amount = excluded.refund_amount, cost_amount = excluded.cost_amount,
    reason = excluded.reason;

WITH changed_transaction AS (
    SELECT source_system, transaction_id
    FROM silver.sales_line WHERE run_id = etl.current_run_id()
    UNION
    SELECT source_system, transaction_id
    FROM silver.payment WHERE run_id = etl.current_run_id()
)
INSERT INTO gold.fact_payments
    (source_system, payment_id, transaction_id, date_key, payment_key, customer_key,
     store_key, paid_at, amount)
SELECT p.source_system, p.payment_id, p.transaction_id, etl.date_key(p.paid_at::date),
       m.payment_key, sale.customer_key, sale.store_key, p.paid_at, p.amount
FROM changed_transaction
JOIN silver.payment AS p USING (source_system, transaction_id)
JOIN gold.dim_payment AS m USING (payment_method)
CROSS JOIN LATERAL (
    SELECT f.customer_key, f.store_key
    FROM gold.fact_sales AS f
    WHERE f.source_system = p.source_system AND f.transaction_id = p.transaction_id
    ORDER BY f.line_number
    LIMIT 1
) AS sale
ON CONFLICT (source_system, payment_id) DO UPDATE
SET transaction_id = excluded.transaction_id, date_key = excluded.date_key,
    payment_key = excluded.payment_key, customer_key = excluded.customer_key,
    store_key = excluded.store_key, paid_at = excluded.paid_at, amount = excluded.amount;

INSERT INTO gold.fact_inventory
    (date_key, store_code, product_code, store_key, product_key, quantity_on_hand,
     reorder_point, inventory_value)
SELECT etl.date_key(i.snapshot_date), i.store_code, i.product_code, st.store_key,
       p.product_key, i.quantity_on_hand, i.reorder_point, i.quantity_on_hand * p.unit_cost
FROM silver.inventory_snapshot AS i
JOIN gold.dim_product AS p
  ON p.product_code = i.product_code
 AND i.snapshot_date BETWEEN p.effective_from AND p.effective_to
JOIN gold.dim_store AS st
  ON st.store_code = i.store_code
 AND i.snapshot_date BETWEEN st.effective_from AND st.effective_to
WHERE i.run_id = etl.current_run_id()
ON CONFLICT (date_key, store_code, product_code) DO UPDATE
SET store_key = excluded.store_key, product_key = excluded.product_key,
    quantity_on_hand = excluded.quantity_on_hand, reorder_point = excluded.reorder_point,
    inventory_value = excluded.inventory_value;

ANALYZE gold.fact_returns;
ANALYZE gold.fact_payments;
ANALYZE gold.fact_inventory;
