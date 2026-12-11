
<a id="sec-19-6"></a>

### 19.6. Diagnose flaky tests and interpret coverage

An intermittent failure may reveal a real race. Preserve the failing run's seed, operation schedule, time zone, test IDs, logs, database state, timeouts, and configuration. Run it alone and reorder the suite to expose hidden dependencies. Wait for a readiness signal with a deadline. Fixed sleeps invite timing failures. If you quarantine a test, keep running and monitoring it, assign an owner, and set a review date.

For independent runs with failure probability $p$, the chance of seeing at least one failure in $n$ runs is $1-(1-p)^n$. At $p=1\%$, even 20 runs give only an 18.2% chance. Accepting a test whenever **any** retry passes hides many failures. If a specific lock schedule triggers the bug, reproduce that schedule directly.

Suppose tests cover 18 of 20 branches and catch 8 of 12 compiling mutants. If 2 are provably equivalent and the other 2 survive, the adjusted score is $8/(12-2)=80\%$. Report unexecuted mutants, timeouts, and the tool's denominator convention separately. Neither 80% nor 90% estimates the probability that the system is correct. See [PIT's mutation test outcomes](https://pitest.org/quickstart/basic_concepts/).
