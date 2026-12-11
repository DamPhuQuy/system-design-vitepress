"""Replay two synthetic regions. No network, shell commands or production writes."""
import argparse
import csv
import json
import unittest
from pathlib import Path

FIELDS = ["minute", "site", "revision", "due", "bad", "cumulative_due", "cumulative_bad"]
OBS = ["minute", "site", "revision", "checkpoint_age_s", "cumulative_due",
       "cumulative_bad", "unverified_slots", "exact_5m_burn", "exact_1h_burn",
       "evidence_missing", "decision"]
THRESHOLD = 14.4

def burn(counts, window):
    if len(counts) < window or None in counts[-window:]:
        return None
    return sum(counts[-window:]) / (1000 * window) / .001

def replay(action):
    if action not in {"rollback", "wait"}:
        raise ValueError(action)
    ledger, visible, changes = [], [], []
    for site in ("A", "B"):
        history = []
        total_bad = verified = checkpoint = streak = 0
        previous = "observe"
        withdrawn = False
        for t in range(1, 76):
            # 1,000 newly matured intents per site per minute. The harmful
            # revision delays 200 replies. Each intent is counted exactly once.
            candidate = site == "B" and t >= 61 and not withdrawn
            revision = "r2" if candidate else "r1"
            bad = 200 if candidate else 0
            total_bad += bad
            ledger.append([t, site, revision, 1000, bad, 1000*t, total_bad])
            reporting = not (site == "B" and 66 <= t <= 68)
            if reporting:
                # Synthetic independent ledger replay resolves the entire gap.
                history = [r[4] for r in ledger if r[1] == site]
                checkpoint, verified = t, total_bad
            else:
                history.append(None)
            age = (t-checkpoint)*60
            unknown = (t-checkpoint)*1000
            short, long = burn(history, 5), burn(history, 60)
            fast = short is not None and long is not None and min(short,long) > THRESHOLD
            streak = streak + 1 if reporting and bad == 0 and not candidate else 0
            decision = "observe"
            if site == "B" and t >= 61:
                if unknown:
                    decision = "hold, verify independently"
                elif fast and not withdrawn and action == "rollback":
                    decision = "withdraw r2 after this minute"
                    withdrawn = True
                elif fast and not withdrawn:
                    decision = "page, no intervention in control"
                elif not withdrawn:
                    decision = "investigate canary"
                elif streak >= 5:
                    decision = "service recovered, hold release"
                else:
                    decision = "verify recovery"
            current = [t, site, revision, age, 1000*checkpoint, verified, unknown,
                       short, long, age > 90, decision]
            visible.append(current)
            if decision != previous:
                changes.append((t,site,decision))
            previous = decision
    return sorted(ledger), sorted(visible), sorted(changes)

def summary(ledger):
    b = [row for row in ledger if row[1] == "B"]
    return dict(site="B", eligible=b[-1][5], bad=b[-1][6],
                good=b[-1][5]-b[-1][6], last_revision=b[-1][2])

def write_case(folder, action):
    ledger, visible, changes = replay(action)
    folder.mkdir(parents=True, exist_ok=False)
    for name, fields, rows in [
        ("observer.csv", OBS, visible), ("audit-after-replay.csv", FIELDS, ledger),
        ("timeline.csv", ["minute","site","decision"], changes)]:
        with (folder/name).open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(fields)
            writer.writerows(rows)
    (folder/"review.json").write_text(json.dumps(summary(ledger),indent=2)+"\n", encoding="utf-8")
    print("Read observer.csv first. Keep timeline.csv, audit-after-replay.csv and review.json closed until review.")

class Drill(unittest.TestCase):
    def setUp(self):
        self.audit, obs, self.timeline = replay("rollback")
        self.b = {r[0]:dict(zip(OBS,r)) for r in obs if r[1]=="B"}
        self.a = [r for r in obs if r[1]=="A"]

    def test_detection(self):
        self.assertLess(self.b[64]["exact_1h_burn"], THRESHOLD)
        self.assertAlmostEqual(self.b[65]["exact_1h_burn"], 1000/60)
        self.assertEqual(self.b[65]["exact_5m_burn"], 200)
        self.assertEqual(self.b[65]["revision"], "r2")
        self.assertEqual(self.b[66]["revision"], "r1")

    def test_missing_is_unknown(self):
        self.assertFalse(self.b[66]["evidence_missing"])
        self.assertTrue(self.b[67]["evidence_missing"])
        self.assertIsNone(self.b[68]["exact_5m_burn"])
        self.assertEqual(self.b[68]["unverified_slots"], 3000)
        self.assertEqual(self.b[69]["unverified_slots"], 0)
        self.assertEqual(self.b[69]["cumulative_bad"], 1000)

    def test_recovery_is_separate_from_release(self):
        self.assertEqual(self.b[72]["decision"], "verify recovery")
        self.assertEqual(self.b[73]["decision"], "service recovered, hold release")
        self.assertGreater(self.b[73]["exact_1h_burn"], THRESHOLD)
        self.assertEqual(self.b[73]["exact_5m_burn"], 0)

    def test_counterfactual(self):
        self.assertEqual(summary(self.audit)["bad"],1000)
        self.assertEqual(summary(replay("wait")[0])["bad"],3000)
        self.assertTrue(all(r[5]==0 and r[6]==0 for r in self.a))

    def test_accounting(self):
        for site in ("A","B"):
            rows = [r for r in self.audit if r[1]==site]
            self.assertEqual(sum(r[3] for r in rows),rows[-1][5])
            self.assertEqual(sum(r[4] for r in rows),rows[-1][6])

if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--test",action="store_true")
    group.add_argument("--out",type=Path)
    parser.add_argument("--action",choices=("rollback","wait"),default="rollback")
    args=parser.parse_args()
    if args.test:
        result=unittest.TextTestRunner().run(unittest.defaultTestLoader.loadTestsFromTestCase(Drill))
        raise SystemExit(0 if result.wasSuccessful() else 1)
    write_case(args.out,args.action)
