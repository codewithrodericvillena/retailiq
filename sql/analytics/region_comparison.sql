-- One row per period and region. Regions are those of the stores when the sale happened.
-- Revenue per store divides by the stores that traded in the region, from the same mart.
WITH scoped AS (
    SELECT CASE WHEN full_date BETWEEN %(start)s AND %(end)s
                THEN 'current' ELSE 'comparison' END AS period, *
    FROM analytics.daily_store_performance
    WHERE (full_date BETWEEN %(start)s AND %(end)s
           OR full_date BETWEEN %(comparison_start)s::date AND %(comparison_end)s::date)
      AND (%(region)s::text IS NULL OR region = %(region)s::text)
),
grouped AS (
    SELECT period, region,
           count(DISTINCT store_code) FILTER (WHERE orders > 0) AS stores_trading,
           sum(net_revenue) AS net_revenue,
           sum(gross_profit) AS gross_profit,
           sum(net_sales) AS net_sales,
           sum(orders) AS orders,
           sum(units_sold) AS units_sold,
           sum(units_returned) AS units_returned
    FROM scoped
    GROUP BY period, region
)
SELECT g.*,
       g.gross_profit / nullif(g.net_revenue, 0) AS gross_margin,
       g.net_revenue / nullif(g.stores_trading, 0) AS revenue_per_store,
       g.units_returned::numeric / nullif(g.units_sold, 0) AS return_rate,
       g.net_revenue / nullif(sum(g.net_revenue) OVER (PARTITION BY g.period), 0)
           AS revenue_share
FROM grouped AS g
ORDER BY g.period, g.net_revenue DESC, g.region;
