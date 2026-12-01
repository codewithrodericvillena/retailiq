-- Silver: typed, standardised, de-duplicated records. run_id marks the last run that changed a row.

CREATE TABLE IF NOT EXISTS silver.rejected_record (
    rejected_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id      bigint NOT NULL REFERENCES etl.pipeline_run,
    file_id     bigint NOT NULL,
    row_number  integer NOT NULL,
    entity      text NOT NULL,
    reason      text NOT NULL,
    record      jsonb NOT NULL,
    FOREIGN KEY (file_id, row_number) REFERENCES bronze.raw_record
);
CREATE INDEX IF NOT EXISTS rejected_record_run_idx ON silver.rejected_record (run_id, reason);

CREATE TABLE IF NOT EXISTS silver.product_version (
    product_code      text NOT NULL,
    source_updated_at timestamp NOT NULL,
    product_name      text NOT NULL,
    category          text NOT NULL,
    subcategory       text NOT NULL,
    brand             text NOT NULL,
    unit_price        numeric(12, 2) NOT NULL,
    unit_cost         numeric(12, 2) NOT NULL,
    run_id            bigint NOT NULL,
    PRIMARY KEY (product_code, source_updated_at)
);

CREATE TABLE IF NOT EXISTS silver.customer_version (
    customer_code     text NOT NULL,
    source_updated_at timestamp NOT NULL,
    first_name        text NOT NULL,
    last_name         text NOT NULL,
    email             text,
    city              text NOT NULL,
    region            text NOT NULL,
    signup_date       date NOT NULL,
    run_id            bigint NOT NULL,
    PRIMARY KEY (customer_code, source_updated_at)
);

CREATE TABLE IF NOT EXISTS silver.store_version (
    store_code        text NOT NULL,
    source_updated_at timestamp NOT NULL,
    store_name        text NOT NULL,
    city              text NOT NULL,
    region            text NOT NULL,
    store_type        text NOT NULL,
    opened_date       date NOT NULL,
    run_id            bigint NOT NULL,
    PRIMARY KEY (store_code, source_updated_at)
);

CREATE TABLE IF NOT EXISTS silver.employee_version (
    employee_code     text NOT NULL,
    source_updated_at timestamp NOT NULL,
    full_name         text NOT NULL,
    job_title         text NOT NULL,
    store_code        text NOT NULL,
    hire_date         date NOT NULL,
    run_id            bigint NOT NULL,
    PRIMARY KEY (employee_code, source_updated_at)
);

CREATE TABLE IF NOT EXISTS silver.sales_line (
    source_system   text NOT NULL,
    transaction_id  text NOT NULL,
    line_number     integer NOT NULL,
    sold_at         timestamp NOT NULL,
    store_code      text NOT NULL,
    customer_code   text,
    employee_code   text,
    product_code    text NOT NULL,
    quantity        integer NOT NULL CHECK (quantity > 0),
    unit_price      numeric(12, 2) NOT NULL,
    discount_amount numeric(12, 2) NOT NULL,
    run_id          bigint NOT NULL,
    PRIMARY KEY (source_system, transaction_id, line_number)
);
CREATE INDEX IF NOT EXISTS sales_line_run_idx ON silver.sales_line (run_id);

CREATE TABLE IF NOT EXISTS silver.sales_return (
    source_system  text NOT NULL,
    return_id      text NOT NULL,
    transaction_id text NOT NULL,
    line_number    integer NOT NULL,
    returned_at    timestamp NOT NULL,
    quantity       integer NOT NULL CHECK (quantity > 0),
    refund_amount  numeric(12, 2) NOT NULL,
    reason         text NOT NULL,
    run_id         bigint NOT NULL,
    PRIMARY KEY (source_system, return_id)
);

CREATE TABLE IF NOT EXISTS silver.payment (
    source_system  text NOT NULL,
    payment_id     text NOT NULL,
    transaction_id text NOT NULL,
    paid_at        timestamp NOT NULL,
    payment_method text NOT NULL,
    amount         numeric(12, 2) NOT NULL CHECK (amount > 0),
    run_id         bigint NOT NULL,
    PRIMARY KEY (source_system, payment_id)
);

CREATE TABLE IF NOT EXISTS silver.inventory_snapshot (
    snapshot_date    date NOT NULL,
    store_code       text NOT NULL,
    product_code     text NOT NULL,
    quantity_on_hand integer NOT NULL,
    reorder_point    integer NOT NULL,
    run_id           bigint NOT NULL,
    PRIMARY KEY (snapshot_date, store_code, product_code)
);
CREATE INDEX IF NOT EXISTS inventory_snapshot_run_idx ON silver.inventory_snapshot (run_id);
