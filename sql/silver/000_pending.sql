-- Freeze the set of files this run handles; files ingested while it runs wait for the next one.
CREATE TEMP TABLE pending_file ON COMMIT DROP AS
SELECT file_id, entity
FROM bronze.ingested_file
WHERE processed_run_id IS NULL;
ANALYZE pending_file;

INSERT INTO silver.rejected_record (run_id, file_id, row_number, entity, reason, record)
SELECT etl.current_run_id(), f.file_id, r.row_number, f.entity, 'unparseable', r.payload
FROM pending_file AS f
JOIN bronze.raw_record AS r USING (file_id)
WHERE r.payload ? '_parse_error';

CREATE TEMP TABLE pending ON COMMIT DROP AS
SELECT f.file_id, f.entity, r.row_number, r.payload
FROM pending_file AS f
JOIN bronze.raw_record AS r USING (file_id)
WHERE NOT r.payload ? '_parse_error';

CREATE INDEX ON pending (entity);
ANALYZE pending;
