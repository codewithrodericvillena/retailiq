-- The income statement for the selected period and the comparison period: the total, and the same
-- lines split by category and by region. Every line is summed from analytics.daily_product_sales,
-- the single definition of the money measures; ratios are computed from the sums, never averaged.
--   net_sales = gross sales - discounts            net_revenue = net_sales - refunds
--   gross_profit = net_revenue - cost of goods sold (sold and not returned)
-- Category and region are those in force when the sale happened.
WITH scoped AS (
    SELECT CASE WHEN full_date BETWEEN %(start)s AND %(end)s
                THEN 'current' ELSE 'comparison' END AS period,
           category, region,
           sum(gross_sales) AS gross_sales,
           sum(discounts) AS discounts,
           sum(net_sales) AS net_sales,
           sum(refunds) AS refunds,
           sum(net_revenue) AS net_revenue,
           sum(cost_of_goods_sold) AS cost_of_goods_sold,
           sum(gross_profit) AS gross_profit
    FROM analytics.daily_product_sales
    WHERE (full_date BETWEEN %(start)s AND %(end)s
           OR full_date BETWEEN %(comparison_start)s::date AND %(comparison_end)s::date)
      AND (%(region)s::text IS NULL OR region = %(region)s::text)
    GROUP BY 1, 2, 3
),
totals AS (
    SELECT period,
           CASE WHEN grouping(category) = 0 THEN 'category'
                WHEN grouping(region) = 0 THEN 'region'
                ELSE 'total' END AS breakdown,
           coalesce(category, region, 'total') AS member,
           sum(gross_sales) AS gross_sales,
           sum(discounts) AS discounts,
           sum(net_sales) AS net_sales,
           sum(refunds) AS refunds,
           sum(net_revenue) AS net_revenue,
           sum(cost_of_goods_sold) AS cost_of_goods_sold,
           sum(gross_profit) AS gross_profit
    FROM scoped
    GROUP BY GROUPING SETS ((period), (period, category), (period, region))
)
SELECT t.*,
       t.gross_profit / nullif(t.net_revenue, 0) AS gross_margin,
       t.discounts / nullif(t.gross_sales, 0) AS discount_rate,
       t.refunds / nullif(t.net_sales, 0) AS refund_rate
FROM totals AS t
ORDER BY t.period, t.breakdown, t.gross_profit DESC, t.member;
