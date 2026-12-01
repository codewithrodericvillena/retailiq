-- What the reports can cover: the date range, the regions and the last successful load.
SELECT min(full_date) AS first_date,
       max(full_date) AS last_date,
       coalesce(array_agg(DISTINCT region ORDER BY region)
                FILTER (WHERE region IS NOT NULL), '{}') AS regions,
       (SELECT max(finished_at) FROM etl.pipeline_run
        WHERE status = 'succeeded') AS last_loaded_at
FROM analytics.daily_store_performance;
