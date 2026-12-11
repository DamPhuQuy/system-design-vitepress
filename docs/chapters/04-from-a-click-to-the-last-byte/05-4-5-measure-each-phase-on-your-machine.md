
<a id="sec-4-5"></a>

### 4.5. Measure each phase on your machine

Substitute a test HTTPS URL that returns 200 without a redirect. Two transfers in one curl process allow connection reuse. For plain HTTP on a fresh TCP connection, use `first − tcp` instead of `first − tls` and omit the TLS calculation. If a CDN serves the URL, compare cache status across requests.

```bash
url='https://example.org/'
fmt='status=%{http_code} ip=%{remote_ip} http=%{http_version} new=%{num_connects} dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} first=%{time_starttransfer} total=%{time_total}\n'
curl --http1.1 -sS -w "$fmt" -o /dev/null "$url" -o /dev/null "$url"
ss -s
ss -tin
```

Curl reports cumulative seconds. For a fresh direct HTTPS connection, estimate TCP as `tcp − dns`, TLS as `tls − tcp`, the wait after the handshake as `first − tls`, and the remaining transfer as `total − first`. The wait after the handshake includes network time. Check `new` before interpreting the second transfer. Compare upstream timings in Nginx and the application span for that same request. See [curl write-out](https://curl.se/docs/manpage.html#-w).

**Exercise.** The five cumulative readings are 0.020, 0.070, 0.125, 0.205, and 1.205 seconds. Where would you investigate first to shorten the download?

**Answer.** DNS took 20 ms, TCP 50 ms, TLS 55 ms, the wait after setup 80 ms, and the remaining transfer 1,000 ms. Check the payload size, origin send rate, and client receive rate. Serve the same bytes from a static file next to the application to isolate generation cost. The readings alone cannot establish that the network is slow. If the goal changes to TTFB, the last 1,000 ms fall outside that measure.
