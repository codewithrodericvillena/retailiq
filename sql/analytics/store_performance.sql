-- One row per period (the grand total, store_code NULL) and one per period and store.
-- Ratios are computed from summed values, never averaged.
WITH scoped AS (
    SELECT CASE WHEN full_date BETWEEN %(start)s AND %(end)s
                THEN 'current' ELSE 'comparison' END AS period, *
    FROM analytics.daily_store_performance
    WHERE (full_date BETWEEN %(start)s AND %(end)s
           OR full_date BETWEEN %(comparison_start)s::date AND %(comparison_end)s::date)
      AND (%(region)s::text IS NULL OR region = %(region)s)
),
totals AS (
    SELECT period, store_code,
           sum(net_revenue) AS net_revenue,
           sum(gross_profit) AS gross_profit,
           sum(orders) AS orders,
           sum(gross_profit) / nullif(sum(net_revenue), 0) AS gross_margin,
           sum(net_sales) / nullif(sum(orders), 0) AS average_order_value,
           sum(units_returned)::numeric / nullif(sum(units_sold), 0) AS return_rate
    FROM scoped
    GROUP BY GROUPING SETS ((period), (period, store_code))
)
SELECT t.*, s.store_name, s.region, s.store_type
FROM totals AS t
LEFT JOIN gold.dim_store AS s ON s.store_code = t.store_code AND s.is_current
ORDER BY t.net_revenue DESC, t.store_code;
