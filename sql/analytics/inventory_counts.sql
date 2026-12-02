-- The stock count each period is read from: the latest count on or before the period's end.
-- Counts are weekly, so a period seldom ends on one. date_key keeps this on the primary key.
SELECT 'current' AS period,
       to_date(max(date_key)::text, 'YYYYMMDD') AS as_of
FROM gold.fact_inventory
WHERE date_key <= etl.date_key(%(end)s::date)
UNION ALL
SELECT 'comparison',
       to_date(max(date_key)::text, 'YYYYMMDD')
FROM gold.fact_inventory
WHERE %(comparison_end)s::date IS NOT NULL
  AND date_key <= etl.date_key(%(comparison_end)s::date);
