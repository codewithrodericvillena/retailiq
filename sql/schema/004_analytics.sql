-- Reporting marts. Money and unit metrics are defined once, in daily_product_sales, and are
-- additive across days, stores and products; ratios are derived from their sums in
-- sql/analytics. The marts hold derived data only, so init-db drops and rebuilds them, which
-- is how a changed definition reaches an existing warehouse.
CREATE SCHEMA IF NOT EXISTS analytics;

DROP VIEW IF EXISTS analytics.inventory_position;
DROP FUNCTION IF EXISTS analytics.customer_rfm(date, text);
DROP MATERIALIZED VIEW IF EXISTS analytics.daily_employee_sales;
DROP MATERIALIZED VIEW IF EXISTS analytics.daily_payments;
DROP MATERIALIZED VIEW IF EXISTS analytics.daily_customer_activity;
DROP MATERIALIZED VIEW IF EXISTS analytics.daily_store_performance;
DROP MATERIALIZED VIEW IF EXISTS analytics.daily_product_sales;

-- One row per day, store and product version. Returns are dated by the return.
CREATE MATERIALIZED VIEW analytics.daily_product_sales AS
WITH sales AS (
    SELECT date_key, store_key, product_key,
           sum(quantity) AS units_sold,
           sum(gross_amount) AS gross_sales,
           sum(discount_amount) AS discounts,
           sum(net_amount) AS net_sales,
           sum(cost_amount) AS sales_cost
    FROM gold.fact_sales
    GROUP BY date_key, store_key, product_key
),
returned AS (
    SELECT date_key, store_key, product_key,
           sum(quantity) AS units_returned,
           sum(refund_amount) AS refunds,
           sum(cost_amount) AS returned_cost
    FROM gold.fact_returns
    GROUP BY date_key, store_key, product_key
),
combined AS (
    -- A product can have returns on a day without sales, and the reverse.
    SELECT date_key, store_key, product_key,
           coalesce(units_sold, 0) AS units_sold,
           coalesce(units_returned, 0) AS units_returned,
           coalesce(gross_sales, 0) AS gross_sales,
           coalesce(discounts, 0) AS discounts,
           coalesce(net_sales, 0) AS net_sales,
           coalesce(refunds, 0) AS refunds,
           coalesce(sales_cost, 0) - coalesce(returned_cost, 0) AS cost_of_goods_sold
    FROM sales
    FULL JOIN returned USING (date_key, store_key, product_key)
)
SELECT d.full_date, c.date_key, c.store_key, s.store_code, s.region,
       c.product_key, p.product_code, p.category,
       c.units_sold, c.units_returned, c.gross_sales, c.discounts, c.net_sales, c.refunds,
       c.net_sales - c.refunds AS net_revenue,
       c.cost_of_goods_sold,
       c.net_sales - c.refunds - c.cost_of_goods_sold AS gross_profit
FROM combined AS c
JOIN gold.dim_date AS d USING (date_key)
JOIN gold.dim_store AS s USING (store_key)
JOIN gold.dim_product AS p USING (product_key);

-- Required by REFRESH ... CONCURRENTLY, which lets reports keep reading during a load.
-- It also serves the date range filter every report applies.
CREATE UNIQUE INDEX daily_product_sales_key
    ON analytics.daily_product_sales (full_date, store_key, product_key);

-- One row per day and store. Orders cannot be split by product, so they join here.
CREATE MATERIALIZED VIEW analytics.daily_store_performance AS
WITH receipts AS (
    SELECT date_key, store_key,
           count(DISTINCT (source_system, transaction_id)) AS orders
    FROM gold.fact_sales
    GROUP BY date_key, store_key
),
totals AS (
    SELECT full_date, date_key, store_key, store_code, region,
           sum(units_sold) AS units_sold,
           sum(units_returned) AS units_returned,
           sum(gross_sales) AS gross_sales,
           sum(discounts) AS discounts,
           sum(net_sales) AS net_sales,
           sum(refunds) AS refunds,
           sum(net_revenue) AS net_revenue,
           sum(cost_of_goods_sold) AS cost_of_goods_sold,
           sum(gross_profit) AS gross_profit
    FROM analytics.daily_product_sales
    GROUP BY full_date, date_key, store_key, store_code, region
)
SELECT t.*, coalesce(r.orders, 0) AS orders
FROM totals AS t
LEFT JOIN receipts AS r USING (date_key, store_key);

CREATE UNIQUE INDEX daily_store_performance_key
    ON analytics.daily_store_performance (full_date, store_key);

-- One row per weekly count, store and product, with the stock rules defined once. A plain view:
-- a count is read for one date at a time through the fact table's primary key, so there is
-- nothing to gain from storing it again. Category and region are those in force at the count.
-- Items are store-product pairs; "below reorder" includes items exactly at their reorder point.
CREATE VIEW analytics.inventory_position AS
SELECT f.date_key, d.full_date AS snapshot_date,
       f.store_key, s.store_code, s.store_name, s.region,
       f.product_key, p.product_code, p.category,
       f.quantity_on_hand, f.reorder_point, f.inventory_value,
       f.quantity_on_hand <= f.reorder_point AS is_below_reorder,
       f.quantity_on_hand = 0 AS is_out_of_stock
FROM gold.fact_inventory AS f
JOIN gold.dim_date AS d USING (date_key)
JOIN gold.dim_store AS s USING (store_key)
JOIN gold.dim_product AS p USING (product_key);

-- One row per day and identified customer. Orders with no customer (customer_key -1) are left
-- out: they cannot be attributed to a person. A customer has one row per day however many
-- dimension versions they have had, because the customer code is the identity. Returns are
-- dated by the return, as in daily_product_sales, so a row can have refunds and no orders.
CREATE MATERIALIZED VIEW analytics.daily_customer_activity AS
WITH orders AS (
    SELECT s.date_key, c.customer_code,
           count(DISTINCT (s.source_system, s.transaction_id)) AS orders,
           sum(s.quantity) AS units_sold,
           sum(s.net_amount) AS net_sales
    FROM gold.fact_sales AS s
    JOIN gold.dim_customer AS c USING (customer_key)
    WHERE s.customer_key > 0
    GROUP BY s.date_key, c.customer_code
),
returned AS (
    SELECT r.date_key, c.customer_code, sum(r.refund_amount) AS refunds
    FROM gold.fact_returns AS r
    JOIN gold.dim_customer AS c USING (customer_key)
    WHERE r.customer_key > 0
    GROUP BY r.date_key, c.customer_code
)
SELECT d.full_date, k.date_key, k.customer_code,
       coalesce(o.orders, 0) AS orders,
       coalesce(o.units_sold, 0) AS units_sold,
       coalesce(o.net_sales, 0) AS net_sales,
       coalesce(x.refunds, 0) AS refunds,
       coalesce(o.net_sales, 0) - coalesce(x.refunds, 0) AS net_revenue
FROM (SELECT date_key, customer_code FROM orders
      UNION
      SELECT date_key, customer_code FROM returned) AS k
LEFT JOIN orders AS o USING (date_key, customer_code)
LEFT JOIN returned AS x USING (date_key, customer_code)
JOIN gold.dim_date AS d USING (date_key);

CREATE UNIQUE INDEX daily_customer_activity_key
    ON analytics.daily_customer_activity (full_date, customer_code);

-- Customers as at a date, scored on recency, frequency and monetary value. Everything about
-- RFM lives here: reports read segments from this function and add nothing of their own.
--   Recency   days from the last order on or before the date to the date.
--   Frequency orders in the 365 days ending on the date.
--   Monetary  net revenue in those 365 days.
-- Each is scored 1 (worst) to 5 (best) by position among the customers, so a score is relative to
-- the customers who are scored. Customers tied on a value share one score. The segment comes
-- from the recency and frequency scores only; monetary value is reported beside it.
-- Customers are those with an order on or before the date. Region is the customer's current one.
CREATE FUNCTION analytics.customer_rfm(as_of date, region_filter text DEFAULT NULL)
RETURNS TABLE (
    customer_code text, last_order date, recency_days integer, orders_12m integer,
    net_revenue_12m numeric, lifetime_value numeric,
    recency_score integer, frequency_score integer, segment text, segment_order integer
)
LANGUAGE sql STABLE AS $$
    WITH per_customer AS (
        SELECT a.customer_code,
               max(a.full_date) FILTER (WHERE a.orders > 0) AS last_order,
               coalesce(sum(a.orders) FILTER (WHERE a.full_date > as_of - 365), 0)::integer
                   AS orders_12m,
               coalesce(sum(a.net_revenue) FILTER (WHERE a.full_date > as_of - 365), 0)
                   AS net_revenue_12m,
               sum(a.net_revenue) AS lifetime_value
        FROM analytics.daily_customer_activity AS a
        JOIN gold.dim_customer AS c
          ON c.customer_code = a.customer_code AND c.is_current
        WHERE a.full_date <= as_of
          AND (region_filter IS NULL OR c.region = region_filter)
        GROUP BY a.customer_code
    ),
    scored AS (
        SELECT p.*, as_of - p.last_order AS recency_days,
               least(5, ceil(5 * cume_dist() OVER (ORDER BY (as_of - p.last_order) DESC)))::integer
                   AS recency_score,
               least(5, ceil(5 * cume_dist() OVER (ORDER BY p.orders_12m)))::integer
                   AS frequency_score
        FROM per_customer AS p
        WHERE p.last_order IS NOT NULL
    )
    SELECT s.customer_code, s.last_order, s.recency_days, s.orders_12m, s.net_revenue_12m,
           s.lifetime_value, s.recency_score, s.frequency_score, names.segment, names.segment_order
    FROM (SELECT scored.*,
                 CASE WHEN recency_score >= 4 AND frequency_score >= 4 THEN 1
                      WHEN recency_score >= 3 AND frequency_score >= 3 THEN 2
                      WHEN recency_score >= 4 THEN 3
                      WHEN recency_score = 3 THEN 4
                      WHEN frequency_score >= 3 THEN 5
                      ELSE 6 END AS segment_order
          FROM scored) AS s
    JOIN (VALUES (1, 'Champions'), (2, 'Loyal'), (3, 'Promising'), (4, 'Needs attention'),
                 (5, 'At risk'), (6, 'Hibernating')) AS names (segment_order, segment)
      USING (segment_order)
$$;

-- One row per day, employee and store: what each person sold at the till. Only sales made by an
-- identified employee are here; online orders have no cashier (employee_key -1) and are left
-- out. The employee code is the identity, and the store is where the sale happened, so a person
-- who transfers has rows for both stores. Returns carry no employee and are not netted off, so
-- the measure is net sales (after discounts, before refunds).
CREATE MATERIALIZED VIEW analytics.daily_employee_sales AS
SELECT d.full_date, f.date_key, e.employee_code, s.store_code, s.region,
       count(DISTINCT (f.source_system, f.transaction_id)) AS orders,
       sum(f.quantity) AS units_sold,
       sum(f.gross_amount) AS gross_sales,
       sum(f.discount_amount) AS discounts,
       sum(f.net_amount) AS net_sales
FROM gold.fact_sales AS f
JOIN gold.dim_employee AS e USING (employee_key)
JOIN gold.dim_store AS s USING (store_key)
JOIN gold.dim_date AS d USING (date_key)
WHERE f.employee_key > 0
GROUP BY d.full_date, f.date_key, e.employee_code, s.store_code, s.region;

CREATE UNIQUE INDEX daily_employee_sales_key
    ON analytics.daily_employee_sales (full_date, employee_code, store_code);

-- One row per day, store and payment method: the money received at the till and online. The
-- store's region is the one in force on the payment date. Payments are dated by when they were
-- made, which for these sources is the sale date, so they reconcile to net sales day by day.
CREATE MATERIALIZED VIEW analytics.daily_payments AS
SELECT d.full_date, f.date_key, s.store_code, s.region, m.payment_method,
       count(*) AS payments,
       sum(f.amount) AS amount
FROM gold.fact_payments AS f
JOIN gold.dim_date AS d USING (date_key)
JOIN gold.dim_store AS s USING (store_key)
JOIN gold.dim_payment AS m USING (payment_key)
GROUP BY d.full_date, f.date_key, s.store_code, s.region, m.payment_method;

CREATE UNIQUE INDEX daily_payments_key
    ON analytics.daily_payments (full_date, store_code, payment_method);
