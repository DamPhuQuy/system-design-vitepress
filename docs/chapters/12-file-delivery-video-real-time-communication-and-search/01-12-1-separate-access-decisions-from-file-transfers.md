
<a id="sec-12-1"></a>

### 12.1. Separate access decisions from file transfers

The application decides who can upload or download, how much they may transfer and which version to publish. Object storage handles large byte streams. Keep ownership, key, version, size, checksum, status and permissions in the database. At small scale, streaming uploads through the app is reasonable if you enforce limits and measure enough spare capacity.

| Interface | Typical operation | Example and checks |
|---|---|---|
| Block storage | Read and write logical blocks. The OS often puts a filesystem on top | For a database volume, measure synchronous write latency and IOPS. Test host loss |
| File storage | Access paths, directories and byte ranges through a filesystem | Processes sharing a document tree need known locking, rename atomicity and network filesystem semantics |
| Object storage | PUT, GET and DELETE by bucket and key, often with versions, metadata and range reads | For images, builds and backups, check conditional writes, version support, request costs and provider limits |

Slashes in an object key may be a naming convention. Check before assuming an atomic directory rename or a transaction across objects. Read consistency varies too. [Amazon S3 documents its per-object consistency model](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html#ConsistencyModel). Even if a direct GET after a successful PUT sees the new version, external caches and database records have separate lifecycles. For small files that must commit with metadata, keeping both in one database can simplify correctness. Measure the impact on backups, replication and the hot working set.

A direct upload can follow this sequence.

1. The client requests an upload session. The app checks authorization and quota, records a `pending` object and generates a hard-to-guess temporary key scoped to the owner. Grant short-lived permission for the exact operation and object. Enforce size limits at ingress where supported. Reserve quota so concurrent sessions cannot spend the same allowance. Release unused reservations on completion or expiry.
2. The client streams bytes to private staging storage. Multipart uploads let it retry individual parts. Schedule cleanup of abandoned multipart uploads. An ETag need not equal the MD5 of the full file. For [S3 checksums](https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity-upload.html), distinguish a whole-object checksum from one composed from part checksums.
3. When the client reports completion, the server independently verifies the object, version, size and checksum using the agreed algorithm. Inspect the actual format, limit decoder resources and complete validation before publication. A checksum checks bytes against a reference. Unsafe content can match its checksum.
4. Bind the job to the **exact version checked** or conditionally copy that version to an immutable key the client cannot write. An [S3 presigned URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) can be reused while valid, and a write to the same key may replace the object. A worker that reads “latest” after validation could process different bytes.
5. The worker writes separate output, verifies readability and then switches the published database pointer. Handle duplicate events safely. Periodically reconcile in both directions. Find files without records and records pointing to missing files. Allow a grace period and recheck references before deletion.
6. For a download, authorize the viewer and grant time-limited read access through storage or the CDN. Restrict direct origin access. For [private content on CloudFront](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/PrivateContent.html), consider signed cookies for sets of segments and signed URLs for individual files. Redact query credentials from logs. State the maximum revocation delay. Users may retain bytes already downloaded.

Interrupt the workflow separately after upload, after output creation and after committing the pointer. After recovery, account for each remaining object and verify that only one version is current. Detect silent corruption by periodically reading samples through the actual download path and checking their checksums.

**Resuming downloads safely.** An updater has the first 1,000,000 bytes of a 5,000,000-byte package. Another build may replace it at the same URL. Under [RFC 9110 §13.1.5 and §14](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.5), send If-Range with the strong ETag of the stored representation.

```http
GET /release/app.bin HTTP/1.1
Host: files.example.test
Range: bytes=1000000-
If-Range: "build-47"
Accept-Encoding: identity
```

Assume the original also used identity encoding. A conservative client appends only on 206 with a matching Content-Range, representation and validator. The range `1000000-4999999/5000000` contains $4999999-1000000+1=4000000$ bytes because both endpoints count. If the condition fails, the server ignores Range and may send the full current representation with 200. It can also ignore unsupported ranges. Treat either 200 as a complete replacement. For 416, recheck size and version. Verify integrity after assembly. A weak ETag can indicate semantic equivalence, which is insufficient for joining exact bytes with If-Range.

**Apply the same idea to exports.** A monthly report consists of 30 CSV parts. Write them under an immutable version prefix. Check the part count and checksums, then write a manifest listing exact keys and versions. Publish a database pointer with a conditional update. Each client captures one manifest ID for the entire download. Keep old versions long enough for active readers. Replacing files individually at fixed paths can mix months even if each PUT is atomic.
