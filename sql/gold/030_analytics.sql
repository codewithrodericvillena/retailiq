-- Rebuilt inside the run's transaction, so reports never disagree with the facts.
REFRESH MATERIALIZED VIEW CONCURRENTLY analytics.daily_store_performance;
