-- Reporting marts. Money and unit metrics are defined once, in daily_product_sales, and are
-- additive across days, stores and products; ratios are derived from their sums in
-- sql/analytics. The marts hold derived data only, so init-db drops and rebuilds them, which
-- is how a changed definition reaches an existing warehouse.
CREATE SCHEMA IF NOT EXISTS analytics;

DROP VIEW IF EXISTS analytics.inventory_position;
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
