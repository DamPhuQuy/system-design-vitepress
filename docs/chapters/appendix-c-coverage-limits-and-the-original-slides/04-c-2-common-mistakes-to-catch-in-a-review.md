### C.2. Common mistakes to catch in a review

| If someone claims… | Ask… |
|---|---|
| Multiplying two averages gives demand | Did you weight time by visits? See 2.5. |
| Little’s law sizes the pool | What wait probability can users tolerate? See 3.1 and 3.7. |
| Lower variance gives a known p99 | Which distribution supports that claim? Pollaczek–Khinchine gives a mean. See 3.6. |
| Two workers equal one twice as fast | Can they share one job? Is the queue shared? See 3.7. |
| The inventory total proves correctness | Did you check identities, every write path, and external effects? See 1.8, 7, and 11. |
| A flushed replica can serve the new value | Has replay reached the commit? See 8. |
| An expired lease stops the old worker | Which destination rejects the stale generation? See 8 and 11. |
| TTL bounds staleness and 202 guarantees durability | How fresh was the refill? What did the application persist? See 10–11. |
| Multiplying availability figures gives service availability | Are dependencies independent, and can survivors carry the load? See 13. |
| Signed links expire with account access | Who holds the URL and where is permission checked after revocation? See 14. |
| Missing measurements mean zero failures | Is traffic absent, a series missing, a counter reset, or the alert channel down? See 15–18. |
| Burn times elapsed fraction always gives budget spent | What share of events arrived? Which ones left the rolling window? See 18. |
| A clean test proves zero risk | What bound follows from sample size, dependence, and censored observations? See 19–21. |
| CPU seconds divided by time guarantees enough hosts | What about serial work, arrival order, and individual deadlines? See 3 and 23.4. |

