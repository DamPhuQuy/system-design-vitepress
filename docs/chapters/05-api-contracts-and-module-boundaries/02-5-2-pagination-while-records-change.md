
<a id="sec-5-2"></a>

### 5.2. Pagination while records change

Start with D, C, B, A in descending order. The first page returns D and C. Someone inserts E at the front. `OFFSET 2` now returns C and B, so the reader sees C twice. Keyset pagination resumes after the last sort key the reader saw.

For a public PostgreSQL listing, assume both sort columns are non-null and IDs are unique. The next page uses this query.

```sql
SELECT id, title, published_at
FROM documents
WHERE course_id = $1 AND visibility = 'public'
  AND (published_at, id) < ($2, $3)
ORDER BY published_at DESC, id DESC
LIMIT $4
```

Omit the tuple comparison on page one. For page size $k$, fetch $k+1$ rows to detect another page. Return at most $k$. If another page exists, build its cursor from row $k$. The ID breaks timestamp ties. Keep the timestamp's full precision and inspect the plan with an index that matches the filter and order.

Clients should pass the opaque cursor back unchanged. Bind it to the filters and sort version on the server. Signing can detect tampering. Base64 only changes the encoding. Check permissions on every request. See [Google AIP-158](https://google.aip.dev/158).

Changing a sort key between requests can still cause omissions. A grade export that must represent a particular instant needs a suitable snapshot or a fixed result set. Offset may suffice for a small, stable table where users need to jump to page 17. Tell readers whether they are browsing live results or a snapshot.
