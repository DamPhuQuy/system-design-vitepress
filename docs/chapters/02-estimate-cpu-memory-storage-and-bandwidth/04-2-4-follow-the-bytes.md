
<a id="sec-2-4"></a>

### 2.4. Follow the bytes

At 2 Mb/s each, 10,000 viewers need 20 Gb/s, or 9 TB per hour. A 95% CDN byte hit ratio could reduce origin traffic to 450 GB, ignoring validation, prefetch, and overhead. Viewers still receive 9 TB. Check which boundary the provider bills. Many small hits can hide large misses.

**Try it.** A quarter of 12,000 students download a 12 MB file within five minutes. Can a 1 Gb/s link handle twice the average? The average is 3,000 files over 300 seconds, or 120 MB/s and 960 Mb/s. The peak needs 1.92 Gb/s before overhead. More CPU cannot close that gap. Check repeats, size distribution, and byte hits.
