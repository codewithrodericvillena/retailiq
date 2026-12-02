-- How much of the period's net sales an employee is recorded against. The rest is online, which
-- has no cashier. Both come from marts that count a sale once, on its day and store.
SELECT (SELECT coalesce(sum(net_sales), 0) FROM analytics.daily_employee_sales
        WHERE full_date BETWEEN %(start)s::date AND %(end)s::date
          AND (%(region)s::text IS NULL OR region = %(region)s::text)) AS attributed_net_sales,
       (SELECT coalesce(sum(net_sales), 0) FROM analytics.daily_store_performance
        WHERE full_date BETWEEN %(start)s::date AND %(end)s::date
          AND (%(region)s::text IS NULL OR region = %(region)s::text)) AS all_net_sales;
