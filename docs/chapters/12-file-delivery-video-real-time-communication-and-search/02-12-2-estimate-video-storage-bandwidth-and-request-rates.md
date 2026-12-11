
<a id="sec-12-2"></a>

### 12.2. Estimate video storage, bandwidth and request rates

In decimal units, TủĐề's two million PDFs at 2 MB each and 20,000 videos at 500 MB each total **14 TB of originals**. The slides round the estimate to about 15 TB. For provisioning, add renditions, thumbnails, old versions, incomplete uploads, growth and any replicas you manage. If the provider bills logical bytes, avoid multiplying by its internal replication factor.

For duration $D$ seconds and mean rendition bitrates $b_i$ in bits/s, output storage is about $D\sum_i b_i/8$ bytes plus overhead. Account for audio according to packaging. One hour at three complete bitrates of 0.8, 1.5 and 3 Mb/s takes about 2.385 GB beyond the original. Storage adds the renditions together. Each viewer usually downloads one quality level at a time, so delivery estimates need the actual mix.

[HTTP Live Streaming (HLS), RFC 8216](https://www.rfc-editor.org/rfc/rfc8216) uses playlists describing media segments. Players can switch quality as network and buffer conditions change. Short segments permit earlier switches but increase requests, metadata and packaging work. Immutable video-on-demand files can stay cached for a long time. Refresh changing live playlists often enough to meet the live delay target.

Suppose 10,000 viewers average 2 Mb/s each, fetching one combined four-second segment per cycle.

- Viewer traffic averages 20 Gb/s, or 9 TB over one sustained hour. The average segment contains 1 MB.
- Segment traffic averages $10000/4=2500$ requests/s before playlists, separate audio, retries and seeks. If everyone requests a new segment in the same half second, that interval sees 20,000 requests/s.
- If edges serve 97% of bytes from cache, the origin sends about 0.6 Gb/s under the simplified model. Edge delivery charges still reflect 20 Gb/s. Check origin and CDN counters separately.

**Why can playback stall on a fast connection?** Model a player already running at normal speed. It downloads one complete segment at a time and cannot play a segment until it finishes downloading. Let $B_i$ be playable seconds buffered before fetch $i$, $d_i$ elapsed seconds until that segment is ready, including delays and retries, and $L_i$ its duration. Playback consumes up to $B_i$ seconds during the wait. The excess wait is a stall. Once ready, the segment adds $L_i$ seconds to whatever remains.

$$
stall_i=\max(0,d_i-B_i),\qquad B_{i+1}=\max(0,B_i-d_i)+L_i.
$$

A four-second segment at 2 Mb/s holds 8 Mbit. At 1 Mb/s of useful throughput (goodput), it takes eight seconds to fetch, ignoring other overhead. With three seconds buffered, playback stalls for five seconds. At 8 Mb/s the next segment takes one second. Combined goodput over the two fetches is only $16/9\approx1.78$ Mb/s because the slow fetch occupied most of the time. A third one-second fetch raises aggregate goodput to 2.4 Mb/s, above the video bitrate, yet the viewer already lost five seconds. Divide total useful bits by total time when durations differ.

Lowering the bitrate helps when transfer time dominates. It may do little if the player waits for decryption rights or lacks decoding capacity. More startup buffering reduces the chance of running dry but can delay startup or put a live viewer further behind. Check predictions against per-segment sizes, download times, buffer levels and player events. Account for playback speed changes, parallel fetches, partial segments and seeking when present.

Measure time from play to first frame, startup failure rate, delivered bitrate, capture-to-display delay and rebuffering at the player. One explicit stall ratio is

$$
R_{stall}=\frac{\sum t_{stall}}{\sum(t_{play}+t_{stall})}.
$$

Use elapsed time for both terms. Avoid overlapping intervals, exclude deliberate pauses and measure startup separately. Report insufficient observation time when the denominator is zero. A session with 540 seconds playing and 60 stalled has a 10% stall ratio. The ratio of sums weights sessions by observed duration. An average of individual ratios gives each session equal weight. Report poor-network groups and failures before first frame so the measurements also cover viewers who leave.
