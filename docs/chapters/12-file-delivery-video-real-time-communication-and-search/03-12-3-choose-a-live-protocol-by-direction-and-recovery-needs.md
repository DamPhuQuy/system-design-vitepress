
<a id="sec-12-3"></a>

### 12.3. Choose a live protocol by direction and recovery needs

| Need | Starting point | What happens after disconnect? |
|---|---|---|
| Track a transcode lasting minutes | Periodic GET with backoff and jitter | Is the current state by job ID enough? |
| One-way notifications | [Server-sent events (SSE)](https://html.spec.whatwg.org/multipage/server-sent-events.html) over HTTP | Do IDs and retained history allow replay from Last-Event-ID? |
| Frequent two-way chat | [WebSocket](https://www.rfc-editor.org/rfc/rfc6455) | Who reauthorizes, replays, deduplicates and orders messages? |
| One source, many viewers, some delay acceptable | HLS through a CDN | Which playlist can a player rejoin? |
| Low-latency conversation | WebRTC, see [RFC 8835](https://www.rfc-editor.org/rfc/rfc8835) | Will clients need relay, quality adaptation or session recovery? |

A live stream can use several transports. HLS runs over HTTP, including HTTP/3 over QUIC where supported. WebRTC negotiates paths for interaction, handles network address translation (NAT) and offers alternatives where UDP is restricted. A class could use WebRTC for presenters, HLS for the audience and WebSocket for chat. Operating all three makes sense only if scale and interaction justify it.

For an interactive session, the app supplies signaling to exchange session information and candidate addresses. [Interactive Connectivity Establishment (ICE), RFC 8445](https://www.rfc-editor.org/rfc/rfc8445) tests candidate path pairs. STUN can reveal an externally visible address. TURN relays traffic when necessary, so budget relay bandwidth. Sending a copy directly to every participant can saturate a speaker's uplink. A [selective forwarding unit (SFU)](https://www.rfc-editor.org/rfc/rfc7667.html#section-3.7) receives media and forwards selected streams to subscribers, moving part of that cost to the server.

Six participants each send a 1 Mb/s stream to the other five. In a full mesh each uploads about 5 Mb/s. With one uplink stream per sender to an SFU, each uploads about 1 Mb/s. The SFU receives 6 Mb/s and sends about 30 Mb/s if it forwards everything. Each receiver still downloads five streams. Forwarding only the active speaker can reduce that load. Add audio, multiple quality layers, retransmissions and relay traffic as configured. Use the [WebRTC Statistics API](https://www.w3.org/TR/webrtc-stats/) to compare bytes, RTT, jitter, packet loss and dropped frames. Take counter differences over matching intervals on the same stream and detect stream changes. Falling decoded frame counts despite low loss may suggest device overload.

**Connection costs.** With $N$ clients polling every $P$ seconds, mean rate is $N/P$. Assume independent phases, changes uniformly distributed within a cycle, successful polls, changes that remain visible and negligible network delay. Detection then takes $P/2$ seconds on average and at most $P$. With 10,000 clients and $P=5$ seconds, the API handles 2,000 requests/s even when nothing changes. Push saves empty requests at the cost of open connections, buffers, heartbeats and routing state.

For WebSocket, estimate marginal memory per connection from several load levels using $m\approx(M_2-M_1)/(N_2-N_1)$ for memory $M$ and connection count $N$, holding other conditions stable. At 40 KiB per connection, 10,000 need about 391 MiB above baseline. Include socket, TLS and buffer costs outside your measurement. Check file descriptor limits at the proxy and app, proxy timeouts and upstream connection counts.

Fan-out can dominate connection costs. If room $i$ receives $r_i$ events/s with $n_i$ recipients on average **per event**, outbound sends/s are about $\sum_i r_i n_i$. One room sending 20 messages/s to 10,000 people requires 200,000 sends/s. At 400 B per message that is 80 MB/s, or 640 Mb/s before overhead. Multiplying global averages can understate demand if larger rooms are more active.

**Recovering a chat session.** Store durable messages with client-generated IDs. Enforce uniqueness by room, authenticated sender and ID. Assign server ordering within each room. Report “saved” only after durable storage. Device delivery and read receipts are separate states. Gateways subscribe to rooms with local connections. Pub/sub can notify them of changes while durable history supplies replay.

On reconnect, recheck membership, subscribe to the new stream and buffer arrivals. Capture a committed history position, then replay from the client's last processed cursor through that position. Merge buffered events by ID. Detect gaps according to the ordering contract. If valid sequence numbers can skip, use the source's replay cursor. Send a fresh snapshot when history expires. Reading history before subscribing can miss messages in between.

Bound slow receivers' buffers by bytes and age. Coalesce typing indicators. For durable chat, disconnect overloaded clients with a recovery path. Compare 10,000 reconnects spread over 20 seconds (500 handshakes/s on average) with all 10,000 in one second. Measure authentication, history query load and time to catch up.

**Drop the last notification.** Lose only the pub/sub notification for the last message in a room. Keep the socket open and send nothing else. Gap detection based on the next message never runs. Bounded recovery needs acknowledged replay or periodic comparison with a committed position. Include that position in heartbeats to save calls. It must identify a complete readable prefix under the contract. Taking the largest observed ID can skip a smaller ID that commits later. Also test access revocation during an open session and during replay.
