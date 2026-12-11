import unittest

from gate import evaluate


def report(p95_changes, throughput_losses, correct=True):
    pairs = []
    for i, (p_change, t_loss) in enumerate(zip(p95_changes, throughput_losses), 1):
        scan_p95 = 100.0
        scan_rate = 1000.0
        pairs.append({
            "pair": i,
            "correct": correct,
            "scan": {"p95_us": scan_p95, "throughput_per_s": scan_rate},
            "indexed": {
                "p95_us": scan_p95 * (1 + p_change / 100.0),
                "throughput_per_s": scan_rate * (1 - t_loss / 100.0),
            },
        })
    for pair in pairs:
        for label in ("scan", "indexed"):
            pair[label].update(arm=label, queries=100, result_digest="a"*64)
    return {"format_version": 1, "pairs": pairs,
            "settings": {"pairs": len(pairs), "queries_per_run": 100, "correctness_checked": True}}


class GateTests(unittest.TestCase):
    def test_unverified_and_malformed_reports_cannot_pass(self):
        data = report([0]*6, [0]*6)
        data["settings"]["correctness_checked"] = False
        self.assertEqual(evaluate(data)[0], "INCONCLUSIVE")
        del data["settings"]
        self.assertEqual(evaluate(data)[0], "INCONCLUSIVE")
        for field, bad in [("result_digest", "unknown"), ("p95_us", True),
                           ("throughput_per_s", "100"), ("p95_us", float("inf")),
                           ("p95_us", float("nan")), ("arm", "swapped")]:
            with self.subTest(field=field, bad=bad):
                data = report([0]*6, [0]*6)
                for label in ("scan", "indexed"):
                    data["pairs"][0][label][field] = bad
                self.assertEqual(evaluate(data)[0], "INCONCLUSIVE")

    def test_throughput_loss(self):
        self.assertEqual(evaluate(report([0]*6,[10]*6))[0],"REGRESSION")

    def test_missing_or_invalid(self):
        for key, value in [("pair",2),("correct",None),("scan",{"p95_us":float("nan"),"throughput_per_s":1})]:
            data=report([0]*6,[0]*6)
            data["pairs"][0][key]=value
            self.assertEqual(evaluate(data)[0],"INCONCLUSIVE")

    def test_digest_and_count(self):
        import json
        from pathlib import Path
        data=json.loads((Path(__file__).resolve().parent.parent / "sample.json").read_text())
        arm=data["pairs"][0]["scan"]
        arm["result_digest"]="0"*64
        self.assertEqual(evaluate(data)[0],"REGRESSION")
        arm["queries"]=0
        self.assertEqual(evaluate(data)[0],"INCONCLUSIVE")

    def test_pass_when_intervals_inside_margins(self):
        status, _, _ = evaluate(report([0, 1, 0, -1, 1, 0], [0, 1, -1, 0, 1, 0]))
        self.assertEqual(status, "PASS")

    def test_regression_when_interval_beyond_latency_margin(self):
        status, _, _ = evaluate(report([9, 10, 11, 10, 9, 10], [0, 0, 0, 0, 0, 0]))
        self.assertEqual(status, "REGRESSION")

    def test_inconclusive_when_interval_crosses_margin(self):
        status, _, _ = evaluate(report([0, 2, 4, 6, 8, 10], [0, 0, 0, 0, 0, 0]))
        self.assertEqual(status, "INCONCLUSIVE")

    def test_correctness_failure_is_regression(self):
        status, _, _ = evaluate(report([0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], correct=False))
        self.assertEqual(status, "REGRESSION")

    def test_too_few_pairs_is_inconclusive(self):
        status, _, _ = evaluate(report([0, 0, 0, 0], [0, 0, 0, 0]))
        self.assertEqual(status, "INCONCLUSIVE")


if __name__ == "__main__":
    unittest.main()
