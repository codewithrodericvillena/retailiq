-- Schema changes to existing tables are not migrated: IF NOT EXISTS only creates what is missing.
-- Known limit: no migration tool, add one (or dbt) once a deployed warehouse must keep data across changes.

CREATE SCHEMA IF NOT EXISTS etl;
CREATE SCHEMA IF NOT EXISTS bronze;
CREATE SCHEMA IF NOT EXISTS silver;
CREATE SCHEMA IF NOT EXISTS gold;

CREATE TABLE IF NOT EXISTS etl.pipeline_run (
    run_id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    started_at      timestamptz NOT NULL DEFAULT now(),
    finished_at     timestamptz,
    status          text NOT NULL DEFAULT 'running'
                    CHECK (status IN ('running', 'succeeded', 'failed')),
    files_processed integer,
    error_message   text
);

CREATE TABLE IF NOT EXISTS etl.dq_result (
    run_id       bigint NOT NULL REFERENCES etl.pipeline_run,
    check_name   text NOT NULL,
    dimension    text NOT NULL,
    severity     text NOT NULL CHECK (severity IN ('critical', 'warning')),
    failed_count bigint NOT NULL,
    PRIMARY KEY (run_id, check_name)
);

-- Bronze: source records exactly as delivered. Append-only; a changed file is a new version.
CREATE TABLE IF NOT EXISTS bronze.ingested_file (
    file_id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    relative_path    text NOT NULL,
    sha256           char(64) NOT NULL,
    entity           text NOT NULL,
    record_count     integer NOT NULL DEFAULT 0,
    ingested_at      timestamptz NOT NULL DEFAULT now(),
    processed_run_id bigint REFERENCES etl.pipeline_run,
    UNIQUE (relative_path, sha256)
);

CREATE TABLE IF NOT EXISTS bronze.raw_record (
    file_id    bigint NOT NULL REFERENCES bronze.ingested_file,
    row_number integer NOT NULL,
    payload    jsonb NOT NULL,
    PRIMARY KEY (file_id, row_number)
);

CREATE OR REPLACE FUNCTION etl.current_run_id() RETURNS bigint
LANGUAGE sql STABLE
AS $$ SELECT current_setting('retailiq.run_id')::bigint $$;

-- Parsers return NULL for anything they cannot trust, so callers reject instead of crashing.
CREATE OR REPLACE FUNCTION etl.clean_text(value text) RETURNS text
LANGUAGE sql IMMUTABLE
AS $$ SELECT nullif(btrim(regexp_replace(value, '\s+', ' ', 'g')), '') $$;

CREATE OR REPLACE FUNCTION etl.clean_code(value text) RETURNS text
LANGUAGE sql IMMUTABLE
AS $$ SELECT upper(etl.clean_text(value)) $$;

CREATE OR REPLACE FUNCTION etl.to_amount(value text) RETURNS numeric
LANGUAGE sql IMMUTABLE
AS $$ SELECT CASE WHEN btrim(value) ~ '^\d{1,9}(\.\d{1,2})?$' THEN btrim(value)::numeric END $$;

CREATE OR REPLACE FUNCTION etl.to_count(value text) RETURNS integer
LANGUAGE sql IMMUTABLE
AS $$ SELECT CASE WHEN btrim(value) ~ '^\d{1,9}$' THEN btrim(value)::integer END $$;

CREATE OR REPLACE FUNCTION etl.to_timestamp_strict(value text) RETURNS timestamp
LANGUAGE sql STABLE
AS $$
    SELECT CASE
        WHEN value ~ '^\d{4}-\d{2}-\d{2}' AND pg_input_is_valid(value, 'timestamp')
        THEN value::timestamp
    END
$$;

CREATE OR REPLACE FUNCTION etl.date_key(value date) RETURNS integer
LANGUAGE sql STABLE
AS $$ SELECT to_char(value, 'YYYYMMDD')::integer $$;
