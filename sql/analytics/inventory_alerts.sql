-- Items at or below their reorder point at the count, most urgent first: stock-outs, then the
-- shortest cover, then the largest shortfall. Items that did not sell have no cover and follow.
SELECT i.store_code, i.store_name, i.region, i.product_code, p.product_name, i.category,
       i.quantity_on_hand, i.reorder_point, i.is_out_of_stock,
       coalesce(s.units_sold, 0) AS units_sold,
       i.quantity_on_hand / nullif(s.units_sold::numeric / %(cover_weeks)s, 0) AS weeks_of_cover
FROM analytics.inventory_position AS i
JOIN gold.dim_product AS p ON p.product_code = i.product_code AND p.is_current
LEFT JOIN (
    SELECT store_code, product_code, sum(units_sold) AS units_sold
    FROM analytics.daily_product_sales
    WHERE full_date BETWEEN %(as_of)s::date - %(cover_weeks)s * 7 AND %(as_of)s::date - 1
    GROUP BY 1, 2
) AS s ON s.store_code = i.store_code AND s.product_code = i.product_code
WHERE i.date_key = etl.date_key(%(as_of)s::date)
  AND i.is_below_reorder
  AND (%(region)s::text IS NULL OR i.region = %(region)s::text)
  AND (%(category)s::text IS NULL OR i.category = %(category)s::text)
ORDER BY i.is_out_of_stock DESC, weeks_of_cover NULLS LAST,
         i.reorder_point - i.quantity_on_hand DESC, i.store_code, i.product_code;
