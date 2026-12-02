-- How much of the period's trading can be attributed to a customer: orders with a customer
-- against all orders. The remainder are anonymous sales, which no customer figure includes.
-- Not limited by region, because an anonymous order has no customer region.
-- Both come from marts, which count an order once: on its day, for its customer or its store.
SELECT (SELECT coalesce(sum(orders), 0) FROM analytics.daily_customer_activity
        WHERE full_date BETWEEN %(start)s::date AND %(end)s::date) AS identified_orders,
       (SELECT coalesce(sum(orders), 0) FROM analytics.daily_store_performance
        WHERE full_date BETWEEN %(start)s::date AND %(end)s::date) AS all_orders;
