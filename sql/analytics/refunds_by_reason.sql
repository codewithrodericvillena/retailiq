-- What was refunded and why, in the selected period and the comparison period. Refunds are dated
-- by the return and use the region of the store that took it back. The total of the refunds here
-- equals the refunds in finance_summary, which a test checks.
SELECT CASE WHEN r.date_key BETWEEN etl.date_key(%(start)s::date) AND etl.date_key(%(end)s::date)
            THEN 'current' ELSE 'comparison' END AS period,
       r.reason,
       count(*) AS returns,
       sum(r.quantity) AS units_returned,
       sum(r.refund_amount) AS refunds
FROM gold.fact_returns AS r
JOIN gold.dim_store AS s USING (store_key)
WHERE (r.date_key BETWEEN etl.date_key(%(start)s::date) AND etl.date_key(%(end)s::date)
       OR r.date_key BETWEEN etl.date_key(%(comparison_start)s::date)
                         AND etl.date_key(%(comparison_end)s::date))
  AND (%(region)s::text IS NULL OR s.region = %(region)s::text)
GROUP BY 1, 2
ORDER BY 1, sum(r.refund_amount) DESC, r.reason;
