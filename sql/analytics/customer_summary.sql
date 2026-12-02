-- Active customers in the selected period and in the comparison period, split three ways:
-- all customers, new and returning, and by number of orders. A customer is active with at least
-- one order in the period; "new" means they signed up inside it. Ratios come from summed values.
-- Region is the customer's current region. Orders without a customer are not in the mart.
WITH scoped AS (
    SELECT CASE WHEN a.full_date BETWEEN %(start)s AND %(end)s
                THEN 'current' ELSE 'comparison' END AS period,
           a.customer_code,
           coalesce(c.signup_date BETWEEN
                    CASE WHEN a.full_date BETWEEN %(start)s AND %(end)s
                         THEN %(start)s::date ELSE %(comparison_start)s::date END
                    AND CASE WHEN a.full_date BETWEEN %(start)s AND %(end)s
                             THEN %(end)s::date ELSE %(comparison_end)s::date END,
                    false) AS is_new,
           sum(a.orders) AS orders,
           sum(a.units_sold) AS units_sold,
           sum(a.net_sales) AS net_sales,
           sum(a.net_revenue) AS net_revenue
    FROM analytics.daily_customer_activity AS a
    JOIN gold.dim_customer AS c ON c.customer_code = a.customer_code AND c.is_current
    WHERE (a.full_date BETWEEN %(start)s AND %(end)s
           OR a.full_date BETWEEN %(comparison_start)s::date AND %(comparison_end)s::date)
      AND (%(region)s::text IS NULL OR c.region = %(region)s::text)
    GROUP BY 1, 2, 3
    -- A customer with refunds but no orders in the period is not active.
    HAVING sum(a.orders) > 0
),
banded AS (
    SELECT *, CASE WHEN orders = 1 THEN '1 order'
                   WHEN orders = 2 THEN '2 orders'
                   WHEN orders <= 4 THEN '3 to 4 orders'
                   ELSE '5 or more orders' END AS order_band
    FROM scoped
),
grouped AS (
    SELECT period,
           CASE WHEN grouping(is_new) = 0 THEN CASE WHEN is_new THEN 'new' ELSE 'returning' END
                WHEN grouping(order_band) = 0 THEN order_band
                ELSE 'total' END AS member,
           CASE WHEN grouping(is_new) = 0 THEN 'group'
                WHEN grouping(order_band) = 0 THEN 'frequency'
                ELSE 'total' END AS breakdown,
           count(*) AS active_customers,
           count(*) FILTER (WHERE is_new) AS new_customers,
           count(*) FILTER (WHERE NOT is_new) AS returning_customers,
           count(*) FILTER (WHERE orders >= 2) AS repeat_customers,
           sum(orders) AS orders,
           sum(units_sold) AS units_sold,
           sum(net_sales) AS net_sales,
           sum(net_revenue) AS net_revenue
    FROM banded
    GROUP BY GROUPING SETS ((period), (period, is_new), (period, order_band))
)
SELECT g.*,
       g.orders::numeric / nullif(g.active_customers, 0) AS orders_per_customer,
       g.net_sales / nullif(g.orders, 0) AS average_order_value,
       g.repeat_customers::numeric / nullif(g.active_customers, 0) AS repeat_rate,
       g.net_revenue / nullif(g.active_customers, 0) AS revenue_per_customer
FROM grouped AS g
ORDER BY g.period, g.breakdown, g.member;
