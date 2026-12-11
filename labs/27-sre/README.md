# Rehearse a registration incident

Run these commands from this directory with Python 3.11+. Use fresh output directories. No command pages a person, changes a deployment or requires a cloud account.

```sh
python3 rehearse.py --test
python3 rehearse.py --out withdrawn
python3 rehearse.py --action wait --out unchanged
```

The drill models two sites with 1,000 newly matured user intents each minute per site. A good intent produces a correct confirmation by its deadline. Count an intent once even when it is retried. The local target is 99.9% over 30 days. The 75-minute fixture tests incident response. It cannot establish monthly compliance.

The first run withdraws the canary after a modeled fast-burn page. The second leaves it in place. Both experience the same interruption in evidence collection. The independent roster, deployment log and durable audit history are simulated. In the drill, resuming collection reconstructs missing intervals from the ledger. In a real service you must verify that capability.

## Operate before reading the review

Ask someone to reveal the rows one checkpoint at a time. Working alone, read only the observation columns through the chosen minute. This example stops at minute 65 and hides the simulator's decision.

```sh
awk -F, 'NR==1 || $1<=65' withdrawn/observer.csv | cut -d, -f1-10 | tail -12
```

Repeat for minutes 66, 68, 69 and 73. At each stop record an action before revealing more evidence. Use the incident and readiness forms under `../records/`. Treat the revision as the control plane's intended state. A blank burn value means the complete exact window is unavailable. Counter columns show the last verified totals. The unknown count comes from the independent schedule.

| Symptom | What the responder does | Evidence to request |
|---|---|---|
| One site burns rapidly | Assign a lead, halt expansion, check migration compatibility and use the approved containment path | Compare the affected revision with the control site and verify a real booking independently |
| Collection stalls | Keep containment active. Report uncertainty and contact the site through the agreed fallback | Compare due counts, raw receipts, current access and last collector checkpoint |
| Rollback is reported | Check actual serving revisions and run a permitted synthetic journey | Reconcile the interval the monitor missed. Inspect delayed writes and conflicting confirmations |
| User outcomes recover | Verify five consecutive fresh successful minutes after collection returns and check the original invariant | Keep the faulty release held. Assign an owner, regression test and next review |

Write a customer update giving scope, current uncertainty, containment, fallback and next update time. Transfer responsibility to a second operator and ask for acknowledgment. If no partner is available, mark that step untested. No customer message is sent by this lab.

After the exercise compare your timeline with `timeline.csv`. Reconcile counts from `audit-after-replay.csv` against `review.json`. Run `python3 budget.py` for a separate monthly decision under uncertainty. Its population differs from this incident. Run `python3 check_query.py` to see one independent database check and explain what its snapshot misses.

## Check the actual Prometheus rules

With a compatible promtool installed, run the following from this directory.

```sh
promtool check rules alerts.yml
promtool test rules alerts.test.yml
```

These checks ran with promtool 2.53.3. The fixture covers a sustained burn and recovery, a silent expected site alongside a reporting idle site, total inventory loss and a short spike that should not trigger the two-window rule. Tests use synthetic input and no external notification receiver. Run them again with the version you operate.

### Open the incident in Grafana

From the archive root, run `python3 27-sre/replay_dashboard.py --keep` with Prometheus and promtool on PATH. The program imports 75 minutes of synthetic history into an isolated, temporary Prometheus database. It checks all six dashboard queries using the HTTP range API. Add `--action wait` to replay the alternative. The process prints a loopback URL and the UTC time for minute 65.

In a Grafana instance that can reach the same loopback address, add that URL as a temporary Prometheus data source. Import `27-sre/dashboard.json`, select that source and inspect the last three hours. If Grafana runs in a different network namespace, its loopback points elsewhere. Use a local development setup with shared host networking or inspect the same expressions in the printed Prometheus UI. Remove the temporary data source afterward. Press Enter in the terminal to release the temporary database.

This historical replay holds cumulative readings and the last checkpoint constant during the gap, then catches up. The graphs deliberately show how a flat counter can hide missing evidence. The panels derive burn directly from raw samples. The replay runs no alert receiver. Test alert rules separately with promtool. The six queries ran on Prometheus 2.53.3. Grafana rendering and delivery to an actual on-call engineer remain unverified.

### Metric contract

Expose one authoritative aggregate stream per site, with bounded site names and a common `site` label. If you shard the stream, monitor each required shard independently before aggregating. The freshness rule here assumes one reporter per site.

| Name | Type | Meaning |
|---|---|---|
| `lab_registration_eligible_total` | Counter | All distinct matured intents covered through the checkpoint |
| `lab_registration_bad_total` | Counter | Bad subset of those intents. Emit zero initially |
| `lab_registration_checkpoint_seconds` | Gauge | Unix time in seconds through which accounting is complete, even if the site was idle |
| `lab_registration_site_expected` | Gauge | Independent roster emits one for each expected site |

Never advance a checkpoint merely because a scrape succeeded. Synchronize clocks. The missing-evidence rule also treats future checkpoints as suspect. Monitor the roster's own freshness and completeness externally. If one roster entry silently disappears while others remain, a global absence rule cannot infer the missing site's identity. Monitor Prometheus and notification delivery from an independent path. Add low-volume handling and slower burn alerts from Chapter 18 before considering a production policy.

At a constant eligible rate, consuming 2% of a 30-day allowance in one hour implies burn 0.02 × 720 = 14.4. The page requires both one-hour and five-minute burn above 14.4. Actual budget consumption depends on the request denominator. Zero traffic gives no usable ratio. The Python drill uses complete discrete cohort counts. Prometheus estimates counter rates over scrape samples, can emit values from partial windows and cannot reconstruct the exact timing of missed samples from a later cumulative total. Short-window values and clearing times can therefore differ. A stale or vanished burn alert alone is never recovery evidence.

See the [Google SRE alert design chapter](https://sre.google/workbook/alerting-on-slos/) and [Prometheus rule test reference](https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/).

## Review after recording a decision

Site B first misses deadlines in minute 61. By the end of minute 65, 1,000 of the last 60,000 intents have failed. The exact one-hour burn is approximately 16.67 and the five-minute burn is 200. Withdrawal takes effect for minute 66. At minute 68 the ledger has 3,000 unverified outcomes from the observer's perspective. The observed 1,000 bad outcomes could hide up to 3,000 more. The missing-evidence alert starts at minute 67 because checkpoint age first exceeds 90 seconds then.

At minute 69 the checkpoint catches up. At minute 73 the rehearsal has five consecutive verified healthy minutes since collection returned. This supports service recovery under the local drill rule. The defective release stays held. The counterfactual leaves 3,000 bad outcomes by minute 75 versus 1,000 with withdrawal. Those 2,000 avoided misses follow from the deliberately injected response pattern. They do not estimate the effect of rollback on a real deployment.

For transfer, remove ledger catch-up or delay rollback by two intervals. Predict the new uncertainty range and recovery conditions. Write the failing test first and keep the original checks as a control.
