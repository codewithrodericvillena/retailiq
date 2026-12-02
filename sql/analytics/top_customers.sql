-- The customers with the most net revenue in the period, with their segment at its end.
-- Names are shown as they are in the customer dimension; email addresses are never selected.
SELECT c.customer_code, c.first_name || ' ' || c.last_name AS customer_name, c.region,
       p.orders, p.net_revenue, p.net_sales / nullif(p.orders, 0) AS average_order_value,
       r.last_order, r.lifetime_value, r.segment
FROM (SELECT customer_code, sum(orders) AS orders, sum(net_sales) AS net_sales,
             sum(net_revenue) AS net_revenue
      FROM analytics.daily_customer_activity
      WHERE full_date BETWEEN %(start)s::date AND %(end)s::date
      GROUP BY customer_code
      HAVING sum(orders) > 0) AS p
JOIN gold.dim_customer AS c ON c.customer_code = p.customer_code AND c.is_current
JOIN analytics.customer_rfm(%(end)s::date, %(region)s::text) AS r
  ON r.customer_code = p.customer_code
ORDER BY p.net_revenue DESC, c.customer_code
LIMIT %(limit)s;
