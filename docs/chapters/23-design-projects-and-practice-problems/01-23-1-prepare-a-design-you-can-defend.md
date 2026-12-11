
<a id="sec-23-1"></a>

### 23.1. Prepare a design you can defend

Design TủĐề for three hypothetical rates at the user-facing edge. Start at 60 requests/s, then plan for 1,000 and 10,000. Recalculate application traffic when you introduce a CDN. The first release supports exam search and downloads, moderated uploads, and class enrollment. Video comes later. A small team shares on-call duty.

Use the workload profile from Chapter 2 for the middle case. Specify file sizes, the share of users from outside the university, retention periods, and a budget. Distinguish measured values from assumptions that need testing.

Set targets before running the tests. For enrollment, show that none of the tested execution orders produced duplicate or excess seats. Explain why every identified write path preserves the invariant. At target load, report service indicators for each user journey, backlog, cost, and measurement uncertainty. Run separate tests for loss of an app instance, cache failure, and database recovery. If the design misses a target, report the measured limit and describe the next experiment.
