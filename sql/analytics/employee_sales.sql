-- What each employee sold at the till in the period, and in the comparison period. Net sales are
-- after discounts and before refunds, because a return does not record who made the sale.
-- Online orders have no cashier and are not here. The store shown is where the employee sold
-- most in the period; the name and title are the latest in the employee dimension.
WITH scoped AS (
    SELECT CASE WHEN full_date BETWEEN %(start)s AND %(end)s
                THEN 'current' ELSE 'comparison' END AS period,
           employee_code, store_code, orders, units_sold, gross_sales, discounts, net_sales
    FROM analytics.daily_employee_sales
    WHERE (full_date BETWEEN %(start)s AND %(end)s
           OR full_date BETWEEN %(comparison_start)s::date AND %(comparison_end)s::date)
      AND (%(region)s::text IS NULL OR region = %(region)s::text)
),
by_employee AS (
    SELECT period, employee_code,
           sum(orders) AS orders,
           sum(units_sold) AS units_sold,
           sum(gross_sales) AS gross_sales,
           sum(discounts) AS discounts,
           sum(net_sales) AS net_sales
    FROM scoped
    GROUP BY period, employee_code
),
main_store AS (
    SELECT DISTINCT ON (employee_code) employee_code, store_code
    FROM (SELECT employee_code, store_code, sum(net_sales) AS net_sales
          FROM scoped WHERE period = 'current'
          GROUP BY employee_code, store_code) AS per_store
    ORDER BY employee_code, net_sales DESC, store_code
)
SELECT b.employee_code, e.full_name AS employee_name, e.job_title,
       m.store_code, s.store_name,
       b.orders, b.units_sold, b.net_sales,
       b.net_sales / nullif(b.orders, 0) AS average_order_value,
       b.units_sold::numeric / nullif(b.orders, 0) AS units_per_order,
       b.discounts / nullif(b.gross_sales, 0) AS discount_rate,
       earlier.net_sales AS comparison_net_sales
FROM by_employee AS b
JOIN gold.dim_employee AS e ON e.employee_code = b.employee_code AND e.is_current
LEFT JOIN main_store AS m ON m.employee_code = b.employee_code
LEFT JOIN gold.dim_store AS s ON s.store_code = m.store_code AND s.is_current
LEFT JOIN by_employee AS earlier
  ON earlier.employee_code = b.employee_code AND earlier.period = 'comparison'
WHERE b.period = 'current'
ORDER BY b.net_sales DESC, b.employee_code
LIMIT %(limit)s;
