#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PYTHONDONTWRITEBYTECODE=1
command -v promtool
command -v prometheus
(cd 27-sre && promtool check rules alerts.yml && promtool test rules alerts.test.yml)
python3 27-sre/python/replay_dashboard.py
python3 27-sre/python/replay_dashboard.py --action wait
for mode in normal link drift; do python3 29-field/python/monitor.py "$mode"; done
echo "Prometheus checks passed. No Grafana rendering or notification delivery was tested."
