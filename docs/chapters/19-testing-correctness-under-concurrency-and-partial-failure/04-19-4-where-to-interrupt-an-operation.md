
<a id="sec-19-4"></a>

### 19.4. Where to interrupt an operation

1. Fail the insert after decrementing the seat count. Recount to verify rollback.
2. Lose the response after commit. Retry with the same key and payload. Check the result ID and count the business effects. Change the payload under the same key and check the conflict policy.
3. Stop a worker after it writes the result but before it acknowledges the message. On redelivery, check state and downstream effects. One internal record leaves open how many times the email provider received the request.
4. Deliver version 8 before version 7, then a duplicate 8. Check for regression. If events carry deltas, skipping 7 may lose data. Replay the events or rebuild from the authoritative source.
5. Run old and new clients during migration. Verify that you can revert to the old application on the expanded schema before dropping old columns.

Branch coverage divides the branches exercised by the branches the tool can measure. A mutation score divides the faulty variants caught by tests by the eligible variants, subject to the tool's treatment of equivalent variants. Try changing `remaining > 0` to `remaining >= 0`. If the suite executes that line and still passes, it may lack a full-class case or an assertion about the result. Spend this effort on consequential rules. Simple field mapping rarely warrants thousands of variants.
