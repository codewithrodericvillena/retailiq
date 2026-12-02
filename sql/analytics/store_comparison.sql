-- One row per period for all stores in scope (member 'total') and one per period and store.
-- Ratios are computed from summed values, never averaged. Trading days are the days a store
-- had at least one order, so a store that opened part-way through is not judged on days it was
-- closed. "Peer" figures are those of all stores of the same type in scope: physical stores are
-- compared with each other, and the online channel has no peers.
WITH scoped AS (
    SELECT CASE WHEN full_date BETWEEN %(start)s AND %(end)s
                THEN 'current' ELSE 'comparison' END AS period, *
    FROM analytics.daily_store_performance
    WHERE (full_date BETWEEN %(start)s AND %(end)s
           OR full_date BETWEEN %(comparison_start)s::date AND %(comparison_end)s::date)
      AND (%(region)s::text IS NULL OR region = %(region)s::text)
),
grouped AS (
    SELECT period,
           coalesce(store_code, 'total') AS member,
           count(DISTINCT store_code) FILTER (WHERE orders > 0) AS stores_trading,
           count(DISTINCT full_date) FILTER (WHERE orders > 0) AS trading_days,
           sum(net_revenue) AS net_revenue,
           sum(gross_profit) AS gross_profit,
           sum(gross_sales) AS gross_sales,
           sum(discounts) AS discounts,
           sum(net_sales) AS net_sales,
           sum(orders) AS orders,
           sum(units_sold) AS units_sold,
           sum(units_returned) AS units_returned
    FROM scoped
    GROUP BY GROUPING SETS ((period), (period, store_code))
),
ratios AS (
    SELECT g.*,
           g.gross_profit / nullif(g.net_revenue, 0) AS gross_margin,
           g.net_sales / nullif(g.orders, 0) AS average_order_value,
           g.discounts / nullif(g.gross_sales, 0) AS discount_rate,
           g.units_returned::numeric / nullif(g.units_sold, 0) AS return_rate,
           g.net_revenue / nullif(g.trading_days, 0) AS revenue_per_day,
           g.net_revenue / nullif(g.stores_trading, 0) AS revenue_per_store
    FROM grouped AS g
),
stores AS (
    SELECT r.*, d.store_name, d.region, d.store_type,
           r.net_revenue / nullif(sum(r.net_revenue) OVER (PARTITION BY r.period), 0)
               AS revenue_share,
           -- Sums over the store's peers, itself included.
           sum(r.net_revenue) OVER peers / nullif(sum(r.trading_days) OVER peers, 0)
               AS peer_revenue_per_day,
           sum(r.gross_profit) OVER peers / nullif(sum(r.net_revenue) OVER peers, 0)
               AS peer_gross_margin,
           count(*) OVER peers AS peer_count
    FROM ratios AS r
    JOIN gold.dim_store AS d ON d.store_code = r.member AND d.is_current
    WHERE r.member <> 'total'
    WINDOW peers AS (PARTITION BY r.period, d.store_type)
)
SELECT r.period, r.member, r.stores_trading, r.trading_days, r.net_revenue, r.gross_profit,
       r.gross_sales, r.discounts, r.net_sales, r.orders, r.units_sold, r.units_returned,
       r.gross_margin, r.average_order_value, r.discount_rate, r.return_rate,
       r.revenue_per_day, r.revenue_per_store,
       NULL::text AS store_name, NULL::text AS region, NULL::text AS store_type,
       NULL::numeric AS revenue_share, NULL::numeric AS peer_revenue_per_day,
       NULL::numeric AS peer_gross_margin, NULL::bigint AS peer_count
FROM ratios AS r
WHERE r.member = 'total'
UNION ALL
SELECT period, member, stores_trading, trading_days, net_revenue, gross_profit,
       gross_sales, discounts, net_sales, orders, units_sold, units_returned,
       gross_margin, average_order_value, discount_rate, return_rate, revenue_per_day,
       revenue_per_store, store_name, region, store_type, revenue_share, peer_revenue_per_day,
       peer_gross_margin, peer_count
FROM stores
ORDER BY period, net_revenue DESC, member;
