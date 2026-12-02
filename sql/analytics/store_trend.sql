-- Net revenue per store and per day, month or year, beside the comparison period shifted forward
-- by shift_by. A bucket cut by the selected range is partial: both series cover only the
-- selected days. Every store has a row for every bucket, so the charts line up.
WITH scoped AS MATERIALIZED (
    SELECT full_date, store_code, sum(net_revenue) AS net_revenue
    FROM analytics.daily_store_performance
    WHERE (full_date BETWEEN %(start)s::date AND %(end)s::date
           OR full_date BETWEEN (%(start)s::date - %(shift_by)s::text::interval)::date
                            AND (%(end)s::date - %(shift_by)s::text::interval)::date)
      AND (%(region)s::text IS NULL OR region = %(region)s::text)
    GROUP BY full_date, store_code
),
stores AS (
    SELECT DISTINCT store_code FROM scoped
),
bucket AS (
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
    SELECT store_code,
           date_trunc(%(grain)s::text, full_date::timestamp)::date AS period_start,
           sum(net_revenue) AS net_revenue
    FROM scoped
    WHERE full_date BETWEEN %(start)s::date AND %(end)s::date
    GROUP BY 1, 2
),
comparison_value AS (
    SELECT store_code,
           date_trunc(%(grain)s::text, shifted::timestamp)::date AS period_start,
           sum(net_revenue) AS net_revenue
    FROM (SELECT (full_date + %(shift_by)s::text::interval)::date AS shifted,
                 store_code, net_revenue
          FROM scoped) AS moved
    WHERE shifted BETWEEN %(start)s::date AND %(end)s::date
    GROUP BY 1, 2
)
SELECT s.store_code, b.period_start, b.is_partial,
       coalesce(c.net_revenue, 0) AS net_revenue,
       CASE WHEN (b.covered_from - %(shift_by)s::text::interval)::date >= %(first_date)s::date
            THEN coalesce(p.net_revenue, 0) END AS comparison_net_revenue
FROM stores AS s
CROSS JOIN bucket AS b
LEFT JOIN current_value AS c ON c.store_code = s.store_code AND c.period_start = b.period_start
LEFT JOIN comparison_value AS p ON p.store_code = s.store_code AND p.period_start = b.period_start
ORDER BY s.store_code, b.period_start;
