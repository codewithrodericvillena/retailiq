-- What the reports can cover: dates, filter values and the last successful load.
-- Every request reads this, so it uses the small store mart and the product dimension.
SELECT min(full_date) AS first_date,
       max(full_date) AS last_date,
       coalesce(array_agg(DISTINCT region ORDER BY region)
                FILTER (WHERE region IS NOT NULL), '{}') AS regions,
       (SELECT coalesce(array_agg(DISTINCT category ORDER BY category), '{}')
        FROM gold.dim_product) AS categories,
       (SELECT max(finished_at) FROM etl.pipeline_run
        WHERE status = 'succeeded') AS last_loaded_at
FROM analytics.daily_store_performance;
