
<a id="incidents"></a>

### Investigate an incident before reading the diagnosis

Pick one case. Open only its brief. Before looking at the reproduction or source, write what you would protect first, two possible causes and one observation that separates them. Mark evidence as supplied, simulated or measured by you. Keep a failed hypothesis in your report.

| Case | Question | What you need |
|---|---|---|
| [A. Database reads](#sec-23-7) | Is the volume limit the cause, a consequence or a distraction? | PostgreSQL 16 and a disposable database |
| [B. Growing memory](#sec-23-8) | What grew outside the heap, and how long can you investigate? | Linux, a JDK 21 development kit and a C compiler for reproduction. Start with the supplied observations |
| [C. A promotion](#sec-23-9) | Why can successful requests hide duplicate claims? | Python 3.11+ with SQLite |
| [D. Hidden constraint](#sec-23-10) | Can you isolate a bottleneck using only observations you request? | Python 3.11+. No service setup |
| [E. Regional isolation](#sec-23-11) | Which operations can continue without leaking data or paying twice? | Paper first, then one service you control |

A and B begin with partial observations. C asks you to design controls before inspecting code. D lets you work alone without seeing the fault. E combines several failures. The [reviews](#sd-28) are at the end of the book. Use them after recording your decision.

For each case submit a short incident record. Include impact and unknowns, a timed sequence, the raw observation that changed your diagnosis, the safest reversible mitigation, a verification query independent of the failed component and a rollback condition. If you followed the reproduction, repeat with the changed case before claiming independent diagnosis.
