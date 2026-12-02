-- RFM segments as at the end of the period. Segment rules live in analytics.customer_rfm.
-- Lifetime value is net revenue from the first order in the data to the date.
SELECT segment,
       count(*) AS customers,
       sum(net_revenue_12m) AS net_revenue_12m,
       avg(lifetime_value) AS average_lifetime_value,
       avg(recency_days) AS average_recency_days,
       avg(orders_12m) AS average_orders_12m
FROM analytics.customer_rfm(%(as_of)s::date, %(region)s::text)
GROUP BY segment, segment_order
ORDER BY segment_order;
