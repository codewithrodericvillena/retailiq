-- The money measures per day, month or year, beside the comparison period shifted forward by
-- shift_by. A bucket cut by the selected range is partial: both series cover only the selected
-- days. Margin is computed from the summed profit and revenue of each bucket.
-- Dates are cast to timestamp so that no session time zone can move a bucket boundary.
WITH scoped AS MATERIALIZED (
    -- One row per day, however many stores and products it covers.
    SELECT full_date,
           sum(net_revenue) AS net_revenue,
           sum(gross_profit) AS gross_profit,
           sum(cost_of_goods_sold) AS cost_of_goods_sold,
           sum(discounts) AS discounts,
           sum(refunds) AS refunds
    FROM analytics.daily_product_sales
    WHERE (%(region)s::text IS NULL OR region = %(region)s::text)
    GROUP BY full_date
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
           sum(net_revenue) AS net_revenue, sum(gross_profit) AS gross_profit,
           sum(cost_of_goods_sold) AS cost_of_goods_sold, sum(discounts) AS discounts,
           sum(refunds) AS refunds
    FROM scoped
    WHERE full_date BETWEEN %(start)s::date AND %(end)s::date
    GROUP BY 1
),
comparison_value AS (
    SELECT date_trunc(%(grain)s::text, shifted::timestamp)::date AS period_start,
           sum(net_revenue) AS net_revenue, sum(gross_profit) AS gross_profit,
           sum(cost_of_goods_sold) AS cost_of_goods_sold, sum(discounts) AS discounts,
           sum(refunds) AS refunds
    FROM (SELECT (full_date + %(shift_by)s::text::interval)::date AS shifted, *
          FROM scoped) AS moved
    WHERE shifted BETWEEN %(start)s::date AND %(end)s::date
    GROUP BY 1
),
joined AS (
    SELECT b.period_start, b.is_partial,
           (b.covered_from - %(shift_by)s::text::interval)::date >= %(first_date)s::date
               AS has_comparison,
           c AS cur, p AS prev
    FROM bucket AS b
    LEFT JOIN current_value AS c USING (period_start)
    LEFT JOIN comparison_value AS p USING (period_start)
)
SELECT period_start, is_partial,
       coalesce((cur).net_revenue, 0) AS net_revenue,
       coalesce((cur).gross_profit, 0) AS gross_profit,
       coalesce((cur).cost_of_goods_sold, 0) AS cost_of_goods_sold,
       coalesce((cur).discounts, 0) AS discounts,
       coalesce((cur).refunds, 0) AS refunds,
       (cur).gross_profit / nullif((cur).net_revenue, 0) AS gross_margin,
       CASE WHEN has_comparison THEN coalesce((prev).net_revenue, 0) END
           AS comparison_net_revenue,
       CASE WHEN has_comparison THEN coalesce((prev).gross_profit, 0) END
           AS comparison_gross_profit,
       CASE WHEN has_comparison THEN coalesce((prev).cost_of_goods_sold, 0) END
           AS comparison_cost_of_goods_sold,
       CASE WHEN has_comparison THEN coalesce((prev).discounts, 0) END AS comparison_discounts,
       CASE WHEN has_comparison THEN coalesce((prev).refunds, 0) END AS comparison_refunds,
       CASE WHEN has_comparison THEN (prev).gross_profit / nullif((prev).net_revenue, 0) END
           AS comparison_gross_margin
FROM joined
ORDER BY period_start;
