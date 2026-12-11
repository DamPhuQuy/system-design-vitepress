
<a id="sec-1-8"></a>

### 1.8. Prove an invariant, then check the implementation

A warehouse has fixed stock $C$. Let $F,H,D$ count free, held, and shipped units. Each active hold covers one unit. Require nonnegative integers with $F+H+D=C$ and exactly $H$ active holds.

- Initially $(C,0,0)$ satisfies the invariant.
- A fresh hold requires $F>0$ and changes counts by $(-1,+1,0)$. Shipping consumes the matching live hold and applies $(0,-1,+1)$. Canceling consumes it and applies $(+1,-1,0)$. Each transition updates the hold set and counts together. Replaying a completed action changes nothing.
- Every permitted atomic step preserves the invariant. By induction, so does every sequence of those steps.

Now map the code to the steps. Two workers reading the same last unit can break atomicity. An admin editing $C$ adds an unmodeled transition. A carrier shipping twice can leave local counts perfectly balanced. Track effects by order, reconcile independently, and ask whether valid work can starve.

Read [Lamport on proving safety](https://lamport.azurewebsites.net/tla/proving-safety.pdf) and [Saltzer, Reed, and Clark on end-to-end checks](https://web.mit.edu/saltzer/www/publications/endtoend/endtoend.pdf). TCP can deliver bytes while the recipient still fails to save the order.

For your own service, write two invariants, a condition for progress, and one promise you currently lack evidence to make. Add a measurement that distinguishes two possible failures.
