-- Reporting mart. Money and unit metrics are defined here once and are additive across
-- days and stores; ratios are derived from their sums in sql/analytics.
CREATE SCHEMA IF NOT EXISTS analytics;

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.daily_store_performance AS
WITH sales AS (
    SELECT date_key, store_key,
           count(DISTINCT (source_system, transaction_id)) AS orders,
           sum(quantity) AS units_sold,
           sum(net_amount) AS net_sales,
           sum(cost_amount) AS sales_cost
    FROM gold.fact_sales
    GROUP BY date_key, store_key
),
returned AS (
    SELECT date_key, store_key,
           sum(quantity) AS units_returned,
           sum(refund_amount) AS refunds,
           sum(cost_amount) AS returned_cost
    FROM gold.fact_returns
    GROUP BY date_key, store_key
),
combined AS (
    -- A day can have returns without sales, and the reverse.
    SELECT date_key, store_key,
           coalesce(orders, 0) AS orders,
           coalesce(units_sold, 0) AS units_sold,
           coalesce(units_returned, 0) AS units_returned,
           coalesce(net_sales, 0) AS net_sales,
           coalesce(refunds, 0) AS refunds,
           coalesce(sales_cost, 0) - coalesce(returned_cost, 0) AS cost_of_goods_sold
    FROM sales
    FULL JOIN returned USING (date_key, store_key)
)
SELECT d.full_date, c.store_key, s.store_code, s.region,
       c.orders, c.units_sold, c.units_returned, c.net_sales, c.refunds,
       c.net_sales - c.refunds AS net_revenue,
       c.cost_of_goods_sold,
       c.net_sales - c.refunds - c.cost_of_goods_sold AS gross_profit
FROM combined AS c
JOIN gold.dim_date AS d USING (date_key)
JOIN gold.dim_store AS s USING (store_key);

-- Required by REFRESH ... CONCURRENTLY, which lets reports keep reading during a load.
CREATE UNIQUE INDEX IF NOT EXISTS daily_store_performance_key
    ON analytics.daily_store_performance (full_date, store_key);
