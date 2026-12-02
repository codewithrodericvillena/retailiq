-- Stock at every weekly count inside the selected period.
SELECT snapshot_date,
       sum(inventory_value) AS inventory_value,
       sum(quantity_on_hand) AS units_on_hand,
       count(*) FILTER (WHERE is_below_reorder) AS items_below_reorder
FROM analytics.inventory_position
WHERE date_key BETWEEN etl.date_key(%(start)s::date) AND etl.date_key(%(end)s::date)
  AND (%(region)s::text IS NULL OR region = %(region)s::text)
  AND (%(category)s::text IS NULL OR category = %(category)s::text)
GROUP BY snapshot_date
ORDER BY snapshot_date;
