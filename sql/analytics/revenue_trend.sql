-- Net revenue per day or month, beside the comparison period shifted forward by shift_by.
-- A bucket cut by the selected range is partial: both series cover only the selected days.
-- Dates are cast to timestamp so that no session time zone can move a bucket boundary.
WITH bucket AS (
    SELECT step::date AS period_start,
           greatest(step::date, %(start)s::date) AS covered_from,
           step::date < %(start)s::date
               OR (step + ('1 ' || %(grain)s::text)::interval)::date - 1 > %(end)s::date
               AS is_partial
    FROM generate_series(
        date_trunc(%(grain)s::text, %(start)s::date::timestamp),
        %(end)s::date::timestamp,
        ('1 ' || %(grain)s::text)::interval) AS step
),
current_value AS (
    SELECT date_trunc(%(grain)s::text, full_date::timestamp)::date AS period_start,
           sum(net_revenue) AS net_revenue
    FROM analytics.daily_store_performance
    WHERE full_date BETWEEN %(start)s::date AND %(end)s::date
      AND (%(region)s::text IS NULL OR region = %(region)s::text)
    GROUP BY 1
),
comparison_value AS (
    SELECT date_trunc(%(grain)s::text, shifted::timestamp)::date AS period_start,
           sum(net_revenue) AS net_revenue
    FROM (SELECT (full_date + %(shift_by)s::text::interval)::date AS shifted, net_revenue
          FROM analytics.daily_store_performance
          WHERE %(region)s::text IS NULL OR region = %(region)s::text) AS moved
    WHERE shifted BETWEEN %(start)s::date AND %(end)s::date
    GROUP BY 1
)
SELECT b.period_start, b.is_partial,
       coalesce(c.net_revenue, 0) AS net_revenue,
       CASE WHEN (b.covered_from - %(shift_by)s::text::interval)::date >= %(first_date)s::date
            THEN coalesce(p.net_revenue, 0) END AS comparison_net_revenue
FROM bucket AS b
LEFT JOIN current_value AS c USING (period_start)
LEFT JOIN comparison_value AS p USING (period_start)
ORDER BY b.period_start;
