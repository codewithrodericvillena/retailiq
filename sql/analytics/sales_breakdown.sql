-- One pass over the selected rows yields, per period: the total and the split by category,
-- region and product. Ratios are computed from summed values, never averaged.
-- Product rows group every version of a product and carry its current name and category;
-- category rows use the category the product had when it was sold.
-- The rows are first reduced to one per period, category, region and product, so the grouping
-- sets work on a few thousand rows instead of every day in the range.
WITH scoped AS (
    SELECT CASE WHEN full_date BETWEEN %(start)s AND %(end)s
                THEN 'current' ELSE 'comparison' END AS period,
           category, region, product_code,
           sum(gross_sales) AS gross_sales,
           sum(discounts) AS discounts,
           sum(refunds) AS refunds,
           sum(net_revenue) AS net_revenue,
           sum(gross_profit) AS gross_profit,
           sum(units_sold) AS units_sold,
           sum(units_returned) AS units_returned
    FROM analytics.daily_product_sales
    WHERE (full_date BETWEEN %(start)s AND %(end)s
           OR full_date BETWEEN %(comparison_start)s::date AND %(comparison_end)s::date)
      AND (%(region)s::text IS NULL OR region = %(region)s)
      AND (%(category)s::text IS NULL OR category = %(category)s)
    GROUP BY 1, 2, 3, 4
),
totals AS (
    SELECT period,
           CASE WHEN grouping(category) = 0 THEN 'category'
                WHEN grouping(region) = 0 THEN 'region'
                WHEN grouping(product_code) = 0 THEN 'product'
                ELSE 'total' END AS breakdown,
           coalesce(category, region, product_code) AS member,
           sum(gross_sales) AS gross_sales,
           sum(discounts) AS discounts,
           sum(refunds) AS refunds,
           sum(net_revenue) AS net_revenue,
           sum(gross_profit) AS gross_profit,
           sum(units_sold) AS units_sold,
           sum(gross_profit) / nullif(sum(net_revenue), 0) AS gross_margin,
           sum(discounts) / nullif(sum(gross_sales), 0) AS discount_rate,
           sum(units_returned) / nullif(sum(units_sold), 0) AS return_rate
    FROM scoped
    GROUP BY GROUPING SETS ((period), (period, category), (period, region),
                            (period, product_code))
)
SELECT t.*, coalesce(p.product_name, t.member) AS name, p.category AS product_category
FROM totals AS t
LEFT JOIN gold.dim_product AS p
  ON t.breakdown = 'product' AND p.product_code = t.member AND p.is_current
ORDER BY t.net_revenue DESC, t.member;
