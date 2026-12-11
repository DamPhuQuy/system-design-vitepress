
<a id="sec-29-7"></a>

### 29.7. Investigate a running two-site service

The companion adds a network boundary and persistent files to the in-memory exercise. Save the evidence in a new directory.

```sh
python3 29-field/rehearse.py --out my-field
```

The service accepts a site credential on each loopback request. It checks the route against that site, serializes competing writes in SQLite and preserves the original observation on retry. An independent schedule identifies missing slots. Use `29-field/README.md` to start the server manually, issue requests with curl and repeat the experiment after stopping it.

#### Three decisions to make before opening the report

1. A sender loses the reply after commit. Its local queue still contains the event. What evidence lets it remove the item after reopening both stores? Compare the stored first timestamp with the retry time. A later replay must not rewrite a timely result into a late one.
2. Two writers disagree about one slot. Which response indicates a conflict? Check the stored payload and determine who should resolve it. First arrival wins in the fixture. Arrival order cannot establish the truth of a classification.
3. A restored copy passes its integrity check and serves requests. Compare the source and restored sets of site and slot identifiers. Which acknowledged result is absent? Explain why this blocks a claim of complete recovery.

The observed run returned 201 and 409 for competing submissions. The backup held three observations. The source held four after one additional acknowledged write. Reopening the backup verified a recoverable point. It left a later obligation to reconcile. Retrying against restored state without checking external effects can compound that loss.

#### Inspect the customer outcome

With the Prometheus executable on PATH, run these separately.

```sh
python3 29-field/monitor.py link --keep
python3 29-field/monitor.py drift --keep
```

Each command starts its own HTTP service and Prometheus process. Use the printed address, inspect the data, then press Enter. The program checks a live query against the expected site totals.

```promql
sum by (site) (field_slots{state="timely"}) / sum by (site) (field_slots)
```

The link case gives 75% at B. The drift case gives 100%. Yet all ten timely flags in that second case disagree with the independent inspection labels. The rehearsal disables recommendations at B and verifies that A still serves its results. Write a customer update that distinguishes delivery recovery from confidence in the recommendations.

This gauge describes a fixed cohort whose deadlines have passed. The HTTP transport, storage, retries, database backup and Prometheus queries run locally. Clocks, devices, labels, identities and model behavior are controlled fixtures. The code treats insertion as publication and uses site-wide secrets. A production design needs measured UI visibility, separate read and write privileges, credential lifecycle management and independent operator acceptance. The registration dashboard in Chapter 27 uses different metrics.

[Chapter 29 overview](#ch-29) · [Role paths](#sec-24-4) · [Contents](#contents)
