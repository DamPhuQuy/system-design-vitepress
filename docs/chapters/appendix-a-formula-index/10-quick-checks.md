### Quick checks

- Convert resource-seconds/s (for example, requests·ms/s) to mean concurrent resource units by dividing by the time-unit scale.
- Try zero retries, hit fractions of zero and one, full domain loss, a denominator near zero, and load approaching or exceeding capacity. For a finite retry limit, test $p=1$ as well as $p=0$.
- Reconcile arrivals with all terminal departures and changes in backlog. Keep logical work, attempts, and dropped or unresolved work separate.
- Finish the sentence “out of all …” before quoting a percentage; make unknowns and exclusions explicit.
- Look for shared power, shared garbage-collection pauses, and samples from the same burst before assuming independence.
- Compare a result with a measurement that has a different blind spot, such as an external probe and an application counter, or database state and success logs.
- Treat a plausible estimate as a hypothesis: state what measurement or adverse case would make you revise it.
