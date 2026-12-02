-- One row per check: how many records violate it. Any failing critical check rolls the run back.
-- Known limit: reconciliations scan whole tables; limit them to changed rows past a few million facts.
WITH dimension_version AS (
    SELECT 'product' AS dimension, product_code AS code, effective_from, effective_to, is_current
    FROM gold.dim_product WHERE product_key > 0
    UNION ALL
    SELECT 'customer', customer_code, effective_from, effective_to, is_current
    FROM gold.dim_customer WHERE customer_key > 0
    UNION ALL
    SELECT 'store', store_code, effective_from, effective_to, is_current
    FROM gold.dim_store WHERE store_key > 0
    UNION ALL
    SELECT 'employee', employee_code, effective_from, effective_to, is_current
    FROM gold.dim_employee WHERE employee_key > 0
)
SELECT 'scd2_one_current_version' AS check_name, 'uniqueness' AS dimension,
       'critical' AS severity, count(*) AS failed_count
FROM (SELECT 1 FROM dimension_version
      GROUP BY dimension, code
      HAVING count(*) FILTER (WHERE is_current) <> 1) AS violation

UNION ALL
SELECT 'scd2_no_overlapping_ranges', 'consistency', 'critical', count(*)
FROM (SELECT effective_from,
             lag(effective_to) OVER (PARTITION BY dimension, code ORDER BY effective_from,
                                     effective_to) AS previous_to
      FROM dimension_version
      WHERE effective_from <= effective_to) AS ordered
WHERE effective_from <= previous_to

UNION ALL
SELECT 'sales_reconcile_silver_to_gold', 'accuracy', 'critical', count(*)
FROM silver.sales_line AS s
LEFT JOIN gold.fact_sales AS f USING (source_system, transaction_id, line_number)
WHERE f.sales_key IS NULL
   OR (f.quantity, f.unit_price, f.discount_amount)
      IS DISTINCT FROM (s.quantity, s.unit_price, s.discount_amount)

UNION ALL
SELECT 'returns_reconcile_silver_to_gold', 'accuracy', 'critical', count(*)
FROM silver.sales_return AS r
LEFT JOIN gold.fact_returns AS f USING (source_system, return_id)
WHERE f.return_key IS NULL
   OR (f.quantity, f.refund_amount) IS DISTINCT FROM (r.quantity, r.refund_amount)

UNION ALL
SELECT 'payments_reconcile_silver_to_gold', 'accuracy', 'critical', count(*)
FROM silver.payment AS p
LEFT JOIN gold.fact_payments AS f USING (source_system, payment_id)
WHERE f.payment_fact_key IS NULL OR f.amount <> p.amount

UNION ALL
SELECT 'inventory_reconcile_silver_to_gold', 'completeness', 'critical', count(*)
FROM silver.inventory_snapshot AS i
LEFT JOIN gold.fact_inventory AS f
  ON f.date_key = etl.date_key(i.snapshot_date)
 AND f.store_code = i.store_code AND f.product_code = i.product_code
WHERE f.date_key IS NULL OR f.quantity_on_hand <> i.quantity_on_hand

UNION ALL
SELECT 'returns_within_sale', 'consistency', 'critical', count(*)
FROM (SELECT 1
      FROM gold.fact_returns AS r
      JOIN gold.fact_sales AS s USING (source_system, transaction_id, line_number)
      GROUP BY s.sales_key
      HAVING sum(r.quantity) > min(s.quantity)
          OR sum(r.refund_amount) > min(s.net_amount)) AS violation

UNION ALL
SELECT 'reporting_marts_reconcile_to_facts', 'accuracy', 'critical', count(*)
FROM (SELECT coalesce(sum(net_sales), 0) AS net_sales, coalesce(sum(refunds), 0) AS refunds,
             coalesce(sum(units_sold), 0) AS units_sold,
             coalesce(sum(cost_of_goods_sold), 0) AS cost
      FROM analytics.daily_product_sales) AS product_mart,
     (SELECT coalesce(sum(net_sales), 0) AS net_sales, coalesce(sum(refunds), 0) AS refunds,
             coalesce(sum(units_sold), 0) AS units_sold,
             coalesce(sum(cost_of_goods_sold), 0) AS cost,
             coalesce(sum(orders), 0) AS orders
      FROM analytics.daily_store_performance) AS store_mart,
     (SELECT coalesce(sum(net_amount), 0) AS net_sales, coalesce(sum(quantity), 0) AS units_sold,
             coalesce(sum(cost_amount), 0) AS cost,
             count(DISTINCT (source_system, transaction_id)) AS orders
      FROM gold.fact_sales) AS sales,
     (SELECT coalesce(sum(refund_amount), 0) AS refunds,
             coalesce(sum(cost_amount), 0) AS cost
      FROM gold.fact_returns) AS returned
WHERE (product_mart.net_sales, product_mart.refunds, product_mart.units_sold, product_mart.cost)
      IS DISTINCT FROM
      (sales.net_sales, returned.refunds, sales.units_sold, sales.cost - returned.cost)
   OR (store_mart.net_sales, store_mart.refunds, store_mart.units_sold, store_mart.cost,
       store_mart.orders)
      IS DISTINCT FROM
      (sales.net_sales, returned.refunds, sales.units_sold, sales.cost - returned.cost,
       sales.orders)

UNION ALL
SELECT 'customer_mart_reconciles_to_facts', 'accuracy', 'critical', count(*)
FROM (SELECT coalesce(sum(orders), 0) AS orders, coalesce(sum(units_sold), 0) AS units,
             coalesce(sum(net_sales), 0) AS net_sales, coalesce(sum(refunds), 0) AS refunds
      FROM analytics.daily_customer_activity) AS mart,
     (SELECT count(DISTINCT (source_system, transaction_id)) AS orders,
             coalesce(sum(quantity), 0) AS units, coalesce(sum(net_amount), 0) AS net_sales
      FROM gold.fact_sales WHERE customer_key > 0) AS sold,
     (SELECT coalesce(sum(refund_amount), 0) AS refunds
      FROM gold.fact_returns WHERE customer_key > 0) AS returned
WHERE (mart.orders, mart.units, mart.net_sales, mart.refunds)
      IS DISTINCT FROM (sold.orders, sold.units, sold.net_sales, returned.refunds)

UNION ALL
SELECT 'employee_mart_reconciles_to_facts', 'accuracy', 'critical', count(*)
FROM (SELECT coalesce(sum(orders), 0) AS orders, coalesce(sum(units_sold), 0) AS units,
             coalesce(sum(gross_sales), 0) AS gross_sales,
             coalesce(sum(discounts), 0) AS discounts, coalesce(sum(net_sales), 0) AS net_sales
      FROM analytics.daily_employee_sales) AS mart,
     (SELECT count(DISTINCT (source_system, transaction_id)) AS orders,
             coalesce(sum(quantity), 0) AS units, coalesce(sum(gross_amount), 0) AS gross_sales,
             coalesce(sum(discount_amount), 0) AS discounts,
             coalesce(sum(net_amount), 0) AS net_sales
      FROM gold.fact_sales WHERE employee_key > 0) AS sold,
     (SELECT coalesce(sum(gross_sales), 0) AS gross_sales, coalesce(sum(discounts), 0) AS discounts
      FROM analytics.daily_store_performance) AS store_mart,
     (SELECT coalesce(sum(gross_amount), 0) AS gross_sales,
             coalesce(sum(discount_amount), 0) AS discounts
      FROM gold.fact_sales) AS all_sales
WHERE (mart.orders, mart.units, mart.gross_sales, mart.discounts, mart.net_sales)
      IS DISTINCT FROM (sold.orders, sold.units, sold.gross_sales, sold.discounts, sold.net_sales)
   OR (store_mart.gross_sales, store_mart.discounts)
      IS DISTINCT FROM (all_sales.gross_sales, all_sales.discounts)

UNION ALL
SELECT 'payment_mart_reconciles_to_facts', 'accuracy', 'critical', count(*)
FROM (SELECT coalesce(sum(payments), 0) AS payments, coalesce(sum(amount), 0) AS amount
      FROM analytics.daily_payments) AS mart,
     (SELECT count(*) AS payments, coalesce(sum(amount), 0) AS amount
      FROM gold.fact_payments) AS facts
WHERE (mart.payments, mart.amount) IS DISTINCT FROM (facts.payments, facts.amount)

UNION ALL
SELECT 'reject_rate_above_5_percent', 'validity', 'critical',
       CASE WHEN rejected.bad > 0.05 * (received.total - rejected.superseded)
            THEN rejected.bad ELSE 0 END
FROM (SELECT count(*) FILTER (WHERE reason <> 'superseded') AS bad,
             count(*) FILTER (WHERE reason = 'superseded') AS superseded
      FROM silver.rejected_record
      WHERE run_id = etl.current_run_id()) AS rejected,
     (SELECT coalesce(sum(record_count), 0) AS total
      FROM bronze.ingested_file JOIN pending_file USING (file_id)) AS received

UNION ALL
SELECT 'payments_match_sale_total', 'consistency', 'warning', count(*)
FROM (SELECT source_system, transaction_id, sum(net_amount) AS total
      FROM gold.fact_sales GROUP BY 1, 2) AS sale
FULL JOIN (SELECT source_system, transaction_id, sum(amount) AS total
           FROM gold.fact_payments GROUP BY 1, 2) AS paid
  USING (source_system, transaction_id)
WHERE sale.total IS DISTINCT FROM paid.total

UNION ALL
SELECT 'unresolved_customer_code', 'consistency', 'warning', count(*)
FROM silver.sales_line AS s
JOIN gold.fact_sales AS f USING (source_system, transaction_id, line_number)
WHERE s.customer_code IS NOT NULL AND f.customer_key = -1

UNION ALL
-- A short count would understate stock on every inventory report that reads it.
SELECT 'inventory_counts_are_complete', 'completeness', 'warning', count(*)
FROM (SELECT count(*) AS items FROM gold.fact_inventory GROUP BY date_key) AS count_size
WHERE items < (SELECT max(items)
               FROM (SELECT count(*) AS items FROM gold.fact_inventory
                     GROUP BY date_key) AS sizes)

UNION ALL
SELECT 'unresolved_employee_code', 'consistency', 'warning', count(*)
FROM silver.sales_line AS s
JOIN gold.fact_sales AS f USING (source_system, transaction_id, line_number)
WHERE s.employee_code IS NOT NULL AND f.employee_key = -1

UNION ALL
SELECT 'current_customers_without_email', 'completeness', 'warning', count(*)
FROM gold.dim_customer
WHERE is_current AND customer_key > 0 AND email IS NULL

ORDER BY severity, check_name;
