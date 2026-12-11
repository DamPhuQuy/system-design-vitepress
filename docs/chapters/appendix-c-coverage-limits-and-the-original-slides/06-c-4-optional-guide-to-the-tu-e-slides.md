### C.4. Optional guide to the TủĐề slides

The 61-slide Vietnamese talk *Thiết kế hệ thống chịu tải cao — Xây TủĐề* supplies one example. You can use this guide without the slides.

| Slides | Question | Chapters |
|---|---|---|
| 1–6 | What peak traffic comes from a million accounts? | 1–3 |
| 7 | What survives disk loss? | 6, 13 |
| 8–13 | Can three apps sharing a database lose one host? | 3, 6 |
| 14–22 | Which query plan changed? Who may read stale data? | 7–8, 10 |
| 23–26 | Who checks access on a cache hit and pays for egress? | 10, 12, 14, 22 |
| 27–33 | Who recovers work after a crash between insert and enqueue? | 11 |
| 34–42 | Which limit binds first for long connections? | 4, 12 |
| 43–47 | How much write traffic belongs to the largest school? How can it move? | 9 |
| 48–52 | Which transaction decides the last seat? When must writes stop? | 7–8, 13 |
| 53 | Who is affected, and should the on-call engineer wake up? | 15–18 |
| 54–61 | What could you remove while keeping the promise? | 19–24 |

A few slide details matter. Slide 6 adds 4 TB of PDFs and 10 TB of video to exactly 14 decimal TB before overhead. The 15 TB figure is approximate. Slide 15 uses MySQL-style `EXPLAIN` fields. The labs use PostgreSQL. On slide 18, TTL starts at insertion, so a stale replica can extend staleness on refill. On slide 20, distinguish received, durable, and applied writes. On slide 36, a thread limit can still leave a growing queue. On slide 49, an update affecting zero rows might mean the class does not exist. On slide 53, separate latency and error panels cannot tell you how many operations were both correct and fast.
