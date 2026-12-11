# Which part of a query plan changed?

Use a new, empty, disposable PostgreSQL database that you own. Run once with psql and autocommit enabled. Allow a few hundred MiB for the table, indexes and write-ahead log. The script leaves objects in that database for inspection. It never selects or deletes a database. Retire the disposable database through your usual local workflow afterward.

```sh
psql -X -v ON_ERROR_STOP=1 -d YOUR_EMPTY_LOCAL_LAB_DB -f 23-postgres/plans.sql
```

First read Chapter 23.7. Predict the tenant that will require more filtering. Save the plans before reading the review. Look at rows removed, scan direction, shared hits and reads, loops and ordered results. A shared read can come from the OS page cache.

The script fixes the fixture, forces each plan mode in both orders and adds one index. A final check compares both tenants’ ordered IDs and bodies against a reference recorded before the change. Run in a fresh database each time. The transactions surrounding `SET LOCAL` restore session settings. They do not reset plan counters or caches.

As a negative control, replace `ORDER BY id DESC` in the prepared statement only with `ORDER BY id ASC` in a copy. The final check must fail even if both queries return 30 rows. Try the changed distribution in the chapter and adapt tenant IDs everywhere, including the reference query.

Tested on PostgreSQL 16.2. See [PREPARE](https://www.postgresql.org/docs/16/sql-prepare.html) and [EXPLAIN](https://www.postgresql.org/docs/16/using-explain.html). Measure real storage and write effects separately.
