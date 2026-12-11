
<a id="sec-29-1"></a>

### 29.1. Turn a complaint into a testable agreement

Start a discovery meeting with “Show me the last room you inspected unnecessarily.” Ask to see the order of checks, the time available and the record used when the network fails. Then watch one actual round with permission. A manager may count closed tickets while an operator cares about the room list being ready before departure.

These are fictional interview notes. Identify what each statement still leaves open.

| Person | What they say | Follow-up that changes the design |
|---|---|---|
| Operator | “The list is often empty.” | How do you tell a healthy room from a room with no recent observation? |
| Site IT | “Devices can send outbound HTTPS. We cannot open inbound ports.” | Which proxy, trust roots, identities, rate limits and maintenance windows apply at each site? |
| Operations lead | “Fewer inspections would save a shift.” | What does one missed issue cost? Who signs off before manual checks can change? |
| Privacy reviewer | “Equipment status may leave the site.” | Which fields, recipients, retention periods and diagnostic samples are permitted? |
| Support lead | “Send us an alert if it breaks.” | Who can switch back to the manual list, and when is that person available? |

**Pilot agreement.** Run in shadow mode. Keep the manual round. Staff record independent outcomes for a sample that includes rooms the classifier did not flag. The pilot produces a prioritized review list. It never closes a task automatically. The site owns local equipment access. The service team owns ingestion and presentation. Both name a rollback contact.

Propose two provisional checks. At each site, at least 95% of scheduled checks should produce a visible decision within 60 seconds. At least 90% of independently confirmed issues should be flagged within that deadline. These are illustrative pilot thresholds. The customer must also agree on the review workload, uncertainty and evidence needed to change the manual process. A ten-issue demonstration is too small to justify removing it.

Agree on a visible **unknown** state. A missing result cannot turn a room green. When delivery degrades, the UI lists stale rooms and the timestamp of the last reliable round. A staff member can print a manual list even if the service is down. Test that path with the person who will use it.
