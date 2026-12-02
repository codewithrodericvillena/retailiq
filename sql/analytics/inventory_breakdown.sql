-- Stock at one count per period: the total and the split by category, region and product.
-- Cover is units on hand divided by the average weekly units sold over the weeks before the
-- count, taken from the same sales mart as the sales reports. It is computed from summed
-- values, never averaged. Items are store-product pairs.
-- Stock rows are reduced to one per period, category, region and product first, so the grouping
-- sets work on a few hundred rows. Sales join on region and product: a product has one category
-- at a count, so the join does not repeat rows.
WITH counts AS (
    SELECT * FROM (VALUES ('current', %(as_of)s::date),
                          ('comparison', %(comparison_as_of)s::date)) AS c (period, as_of)
    WHERE as_of IS NOT NULL
),
stock AS MATERIALIZED (
    SELECT c.period, c.as_of, i.category, i.region, i.product_code,
           count(*) AS items,
           sum(i.quantity_on_hand) AS units_on_hand,
           sum(i.inventory_value) AS inventory_value,
           count(*) FILTER (WHERE i.is_below_reorder) AS items_below_reorder,
           count(*) FILTER (WHERE i.is_out_of_stock) AS items_out_of_stock
    FROM counts AS c
    JOIN analytics.inventory_position AS i ON i.date_key = etl.date_key(c.as_of)
    WHERE (%(region)s::text IS NULL OR i.region = %(region)s::text)
      AND (%(category)s::text IS NULL OR i.category = %(category)s::text)
    GROUP BY 1, 2, 3, 4, 5
),
sold AS (
    SELECT c.period, s.region, s.product_code, sum(s.units_sold) AS units_sold
    FROM counts AS c
    JOIN analytics.daily_product_sales AS s
      ON s.full_date BETWEEN c.as_of - %(cover_weeks)s * 7 AND c.as_of - 1
    WHERE %(region)s::text IS NULL OR s.region = %(region)s::text
    GROUP BY 1, 2, 3
),
scoped AS (
    SELECT k.*, coalesce(s.units_sold, 0) AS units_sold
    FROM stock AS k
    LEFT JOIN sold AS s USING (period, region, product_code)
),
totals AS (
    SELECT period,
           CASE WHEN grouping(category) = 0 THEN 'category'
                WHEN grouping(region) = 0 THEN 'region'
                WHEN grouping(product_code) = 0 THEN 'product'
                ELSE 'total' END AS breakdown,
           coalesce(category, region, product_code) AS member,
           sum(items) AS items,
           sum(units_on_hand) AS units_on_hand,
           sum(inventory_value) AS inventory_value,
           sum(items_below_reorder) AS items_below_reorder,
           sum(items_out_of_stock) AS items_out_of_stock,
           sum(units_sold) AS units_sold,
           sum(units_on_hand) / nullif(sum(units_sold)::numeric / %(cover_weeks)s, 0)
               AS weeks_of_cover
    FROM scoped
    GROUP BY GROUPING SETS ((period), (period, category), (period, region),
                            (period, product_code))
)
SELECT t.*, coalesce(p.product_name, t.member) AS name, p.category AS product_category
FROM totals AS t
LEFT JOIN gold.dim_product AS p
  ON t.breakdown = 'product' AND p.product_code = t.member AND p.is_current
ORDER BY t.inventory_value DESC, t.member;
