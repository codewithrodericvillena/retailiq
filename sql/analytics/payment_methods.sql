-- Money received by payment method, in the selected period and the comparison period, with each
-- method's share of the period. The method 'total' is the sum of all methods.
WITH scoped AS (
    SELECT CASE WHEN full_date BETWEEN %(start)s AND %(end)s
                THEN 'current' ELSE 'comparison' END AS period,
           payment_method, payments, amount
    FROM analytics.daily_payments
    WHERE (full_date BETWEEN %(start)s AND %(end)s
           OR full_date BETWEEN %(comparison_start)s::date AND %(comparison_end)s::date)
      AND (%(region)s::text IS NULL OR region = %(region)s::text)
),
grouped AS (
    SELECT period, coalesce(payment_method, 'total') AS member,
           sum(payments) AS payments, sum(amount) AS amount
    FROM scoped
    GROUP BY GROUPING SETS ((period), (period, payment_method))
)
SELECT g.*,
       g.amount / nullif(g.payments, 0) AS average_payment,
       g.amount / nullif(sum(g.amount) FILTER (WHERE g.member = 'total')
                         OVER (PARTITION BY g.period), 0) AS share
FROM grouped AS g
ORDER BY g.period, g.member = 'total' DESC, g.amount DESC, g.member;
