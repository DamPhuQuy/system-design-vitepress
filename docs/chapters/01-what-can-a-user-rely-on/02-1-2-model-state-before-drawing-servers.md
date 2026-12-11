
<a id="sec-1-2"></a>

### 1.2. Model state before drawing servers

Let $C$ be capacity, $E$ the set of active bookings, and $F$ the free seats. Without holds, $0\le |E|\le C$ and $F+|E|=C$. With a disjoint set of temporary holds $H$, require $F\ge0$ and $F+|E|+|H|=C$. Each hold or booking uses one seat. Which clock decides expiry? If confirmation races expiry, only one transition may win.

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Confirmed : allocate and commit
    Pending --> Rejected : full
    Confirmed --> Cancelled : release once
    Rejected --> [*]
    Cancelled --> [*]
```

A browser timeout leaves the outcome unknown to the caller. Look up the operation ID. If students can book again after canceling, distinguish the booking ID from the student–class pair. Enforce uniqueness on active rows when keeping history.

Assign authority per fact. The database owns access rights and bookings. Object storage owns file bytes. You can rebuild search and cache entries if the source and rebuild process survive. Restoring the database cannot recall an email. Reconcile external effects after recovery.
