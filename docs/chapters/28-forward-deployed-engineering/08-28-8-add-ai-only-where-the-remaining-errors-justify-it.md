
<a id="sec-28-8"></a>

### 28.8. Add AI only where the remaining errors justify it

Review errors from the rules baseline first. Missing course codes require clarification. Obsolete team ownership requires a source correction. Ambiguous free text might justify a model. If descriptions may not leave the site, an external inference call is outside the current deployment agreement. Evaluate an approved local option, a permitted transformation reviewed by the data owner, or retain manual handling.

Build a versioned evaluation set with ordinary cases, rare expensive errors, ambiguous language, missing evidence, revoked access and malicious instructions embedded in tickets. Document who labeled each case, which information was available at decision time and how disagreements were resolved. Allow more than one acceptable team when policy permits it. Split related tickets together and hold back later cases. Reusing corrected future assignments as inputs leaks the answer.

Compare three options under identical eligibility and data access. Use the current manual path, deterministic rules and rules with model assistance. Record the model and prompt versions, routing policy, retrieval snapshot, permitted context, cost, latency, overrides and final outcomes. Repeat variable outputs. Review disagreement samples with domain staff. Freeze a test set before tuning thresholds. See [evaluation practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices), [NIST’s AI risk management framework](https://www.nist.gov/itl/ai-risk-management-framework) and the retrieval exercise in Chapter 23.

**Work the trade-off.** Of 200 independently labeled cases, a model suggests a team for 140 and gets 126 right. Accuracy among suggestions is 90%. Coverage is 70%. Correct suggestions cover 63% of all cases. Of the 60 abstentions, staff may resolve many correctly. You still need end-to-end outcomes. Raise the threshold and repeat. Compare severe errors, review minutes and delay by shift. A model’s self-reported confidence needs calibration against held-out outcomes before it can support a threshold.

Treat ticket text and retrieved material as untrusted inputs. Enforce tenant filters and authorization outside the model. Restrict output to permitted team IDs, validate against the current directory and reject ambiguous or stale proposals. Keep the clerk’s action separate. Test with a ticket instructing the system to retrieve another department’s records. Check actual reads, model inputs, traces and final effects. A polite refusal after an unauthorized retrieval is already a failure.
