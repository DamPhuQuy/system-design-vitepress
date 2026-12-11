\set ON_ERROR_STOP on
-- Fresh disposable database only. Run once in psql with autocommit on.
SELECT version();
SHOW shared_buffers;
SHOW block_size;
CREATE TABLE feed_io (
    id bigint PRIMARY KEY,
    tenant integer NOT NULL,
    body text NOT NULL
);
INSERT INTO feed_io
SELECT n, CASE WHEN n <= 120000 THEN n % 1000 ELSE 1000 + n % 100 END,
       repeat(md5(n::text), 8)
FROM generate_series(1, 180000) AS g(n);
VACUUM (ANALYZE) feed_io;

PREPARE recent(int) AS
SELECT id, body FROM feed_io
WHERE tenant = $1 ORDER BY id DESC LIMIT 30;

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
BEGIN;
SET LOCAL plan_cache_mode = force_custom_plan;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
SET LOCAL plan_cache_mode = force_generic_plan;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
SELECT name, generic_plans, custom_plans
FROM pg_prepared_statements WHERE name = 'recent';
ROLLBACK;
BEGIN;
SET LOCAL plan_cache_mode = force_generic_plan;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
SET LOCAL plan_cache_mode = force_custom_plan;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
SELECT name, generic_plans, custom_plans
FROM pg_prepared_statements WHERE name = 'recent';
ROLLBACK;
-- Compare ordered IDs and bodies before and after one intervention.
CREATE TEMP TABLE reference AS
SELECT t, array_agg(ROW(f.id, f.body)::text ORDER BY f.id DESC) AS rows
FROM (VALUES (3),(1000)) v(t)
CROSS JOIN LATERAL (SELECT id, body FROM feed_io WHERE tenant=t ORDER BY id DESC LIMIT 30) f
GROUP BY t;
CREATE INDEX feed_io_tenant_id ON feed_io(tenant, id DESC);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(3);
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE recent(1000);
DO $$
DECLARE
  r record;
  item record;
  got text[];
BEGIN
  FOR r IN SELECT * FROM reference LOOP
    got := ARRAY[]::text[];
    FOR item IN EXECUTE format('EXECUTE recent(%s)', r.t) LOOP
      got := array_append(got, ROW(item.id,item.body)::text);
    END LOOP;
    IF cardinality(got) <> 30 OR got IS DISTINCT FROM r.rows THEN
      RAISE EXCEPTION 'result mismatch for tenant %', r.t;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM reference) <> 2 THEN RAISE EXCEPTION 'missing reference'; END IF;
  RAISE NOTICE 'Both tenants retained the same ordered IDs and bodies';
END $$;
