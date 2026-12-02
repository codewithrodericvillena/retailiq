-- Rebuilt inside the run's transaction, so reports never disagree with the facts.
-- Order matters: the store mart reads the product mart.
REFRESH MATERIALIZED VIEW CONCURRENTLY analytics.daily_product_sales;
REFRESH MATERIALIZED VIEW CONCURRENTLY analytics.daily_store_performance;
REFRESH MATERIALIZED VIEW CONCURRENTLY analytics.daily_customer_activity;
REFRESH MATERIALIZED VIEW CONCURRENTLY analytics.daily_employee_sales;
REFRESH MATERIALIZED VIEW CONCURRENTLY analytics.daily_payments;
