-- Active and new customers per day, month or year, beside the comparison period shifted forward
-- by shift_by. A customer is counted once per bucket. "New" means signed up inside the selected
-- period (or, for the comparison series, inside the comparison period), so new plus returning
-- always equals active. A bucket cut by the selected range is partial.
WITH rows_in_range AS MATERIALIZED (
    SELECT a.full_date, a.customer_code, c.signup_date
    FROM analytics.daily_customer_activity AS a
    JOIN gold.dim_customer AS c ON c.customer_code = a.customer_code AND c.is_current
    WHERE a.orders > 0
      AND (a.full_date BETWEEN %(start)s::date AND %(end)s::date
           OR a.full_date BETWEEN (%(start)s::date - %(shift_by)s::text::interval)::date
                              AND (%(end)s::date - %(shift_by)s::text::interval)::date)
      AND (%(region)s::text IS NULL OR c.region = %(region)s::text)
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
    SELECT date_trunc(%(grain)s::text, full_date::timestamp)::date AS period_start,
           count(DISTINCT customer_code) AS active_customers,
           count(DISTINCT customer_code)
               FILTER (WHERE signup_date BETWEEN %(start)s::date AND %(end)s::date)
               AS new_customers
    FROM rows_in_range
    WHERE full_date BETWEEN %(start)s::date AND %(end)s::date
    GROUP BY 1
),
comparison_value AS (
    SELECT date_trunc(%(grain)s::text, shifted::timestamp)::date AS period_start,
           count(DISTINCT customer_code) AS active_customers,
           count(DISTINCT customer_code)
               FILTER (WHERE (signup_date + %(shift_by)s::text::interval)::date
                             BETWEEN %(start)s::date AND %(end)s::date)
               AS new_customers
    FROM (SELECT (full_date + %(shift_by)s::text::interval)::date AS shifted,
                 customer_code, signup_date
          FROM rows_in_range) AS moved
    WHERE shifted BETWEEN %(start)s::date AND %(end)s::date
    GROUP BY 1
)
SELECT b.period_start, b.is_partial,
       coalesce(c.active_customers, 0) AS active_customers,
       coalesce(c.new_customers, 0) AS new_customers,
       CASE WHEN (b.covered_from - %(shift_by)s::text::interval)::date >= %(first_date)s::date
            THEN coalesce(p.active_customers, 0) END AS comparison_active_customers,
       CASE WHEN (b.covered_from - %(shift_by)s::text::interval)::date >= %(first_date)s::date
            THEN coalesce(p.new_customers, 0) END AS comparison_new_customers
FROM bucket AS b
LEFT JOIN current_value AS c USING (period_start)
LEFT JOIN comparison_value AS p USING (period_start)
ORDER BY b.period_start;
