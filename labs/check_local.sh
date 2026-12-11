#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
unset PYTHONOPTIMIZE
export PYTHONDONTWRITEBYTECODE=1

LANG_FILTER="all"
if [[ "${1:-}" == "--lang" ]]; then
  LANG_FILTER="${2:?usage: check_local.sh [--lang all|python|typescript|golang|cpp|java]}"
elif [[ -n "${1:-}" ]]; then
  LANG_FILTER="$1"
fi

run_python() {
  echo "=== [python] ==="
  python3 -c 'import sys; assert sys.version_info >= (3,11), "Use Python 3.11+"'
  python3 00-math/python/checks.py
  python3 04-runtime/python/process_scope.py
  python3 04-runtime/python/runtime_lab.py
  python3 11-brokers/python/replay.py ledger
  (cd 13-recovery/python && python3 -m unittest -v test_evidence.py)
  (
    scratch="$(mktemp -d)"
    trap 'rm -rf -- "$scratch"' EXIT
    python3 13-recovery/python/repair_drill.py --out "$scratch/evidence"
  )
  (cd 20-benchmark/python && python3 -m unittest -v && python3 gate.py ../sample.json)
  python3 25-kubernetes/python/test_offline.py
  python3 26-delivery/python/rehearse.py test
  python3 27-sre/python/budget.py
  python3 27-sre/python/check_query.py
  python3 27-sre/python/rehearse.py --test
  python3 28-fde/python/importer.py
  python3 28-fde/python/rehearse.py
  for mode in normal link drift; do python3 29-field/python/pilot.py "$mode"; done
  python3 29-field/python/rehearse.py
}

run_typescript() {
  echo "=== [typescript] ==="
  node 00-math/typescript/checks.ts
  node 04-runtime/typescript/process_scope.ts
  node 04-runtime/typescript/runtime_lab.ts
  node 11-brokers/typescript/replay.ts ledger
  node --test 13-recovery/typescript/test_evidence.ts
  (
    scratch="$(mktemp -d)"
    trap 'rm -rf -- "$scratch"' EXIT
    node 13-recovery/typescript/repair_drill.ts --out "$scratch/evidence"
  )
  node --test 20-benchmark/typescript/test_gate.ts
  node 20-benchmark/typescript/gate.ts 20-benchmark/sample.json
  node --test 25-kubernetes/typescript/test_offline.ts
  node 26-delivery/typescript/rehearse.ts test
  node 27-sre/typescript/budget.ts
  node 27-sre/typescript/check_query.ts
  node 27-sre/typescript/rehearse.ts --test
  node 28-fde/typescript/importer.ts
  node 28-fde/typescript/rehearse.ts
  for mode in normal link drift; do node 29-field/typescript/pilot.ts "$mode"; done
  node 29-field/typescript/rehearse.ts
}

run_golang() {
  echo "=== [golang] ==="
  go run ./00-math/golang
  go run ./04-runtime/golang/process_scope
  go run ./04-runtime/golang/runtime_lab
  go run ./11-brokers/golang ledger
  go test -v ./13-recovery/golang
  (
    scratch="$(mktemp -d)"
    trap 'rm -rf -- "$scratch"' EXIT
    go run ./13-recovery/golang/cmd/repair_drill --out "$scratch/evidence"
  )
  go test -v ./20-benchmark/golang
  go run ./20-benchmark/golang/cmd/gate 20-benchmark/sample.json
  go test -v ./25-kubernetes/golang
  go run ./26-delivery/golang/rehearse test
  go run ./27-sre/golang/budget
  go run ./27-sre/golang/check_query
  go test -v ./27-sre/golang
  go run ./28-fde/golang/importer
  go run ./28-fde/golang/rehearse
  for mode in normal link drift; do go run ./29-field/golang/pilot "$mode"; done
  go run ./29-field/golang/rehearse
}

run_cpp() {
  echo "=== [cpp] ==="
  local scratch
  scratch="$(mktemp -d)"
  trap 'rm -rf -- "$scratch"' RETURN
  local CXX="g++ -std=c++20 -O2 -Wall -Wextra -Icommon/cpp"
  $CXX 00-math/cpp/checks.cpp -o "$scratch/checks" && "$scratch/checks"
  $CXX 04-runtime/cpp/process_scope.cpp -o "$scratch/proc" && "$scratch/proc"
  $CXX 04-runtime/cpp/runtime_lab.cpp -pthread -o "$scratch/rt" && "$scratch/rt"
  $CXX 11-brokers/cpp/replay.cpp -lsqlite3 -o "$scratch/replay" && "$scratch/replay" ledger
  $CXX 13-recovery/cpp/repair_drill.cpp -lsqlite3 -lcrypto -o "$scratch/repair_drill_bin"
  $CXX 13-recovery/cpp/test_evidence.cpp -lsqlite3 -lcrypto -o "$scratch/test_evidence"
  "$scratch/test_evidence"
  "$scratch/repair_drill_bin" --out "$scratch/evidence"
  $CXX 20-benchmark/cpp/test_gate.cpp -o "$scratch/test_gate" && "$scratch/test_gate"
  $CXX 20-benchmark/cpp/gate.cpp -o "$scratch/gate" && "$scratch/gate" 20-benchmark/sample.json
  $CXX 25-kubernetes/cpp/test_offline.cpp -pthread -o "$scratch/k8s_test" && "$scratch/k8s_test"
  $CXX 26-delivery/cpp/rehearse.cpp -lcrypto -o "$scratch/del_reh" && "$scratch/del_reh" test
  $CXX 27-sre/cpp/budget.cpp -o "$scratch/budget" && "$scratch/budget"
  $CXX 27-sre/cpp/check_query.cpp -lsqlite3 -o "$scratch/chkq" && "$scratch/chkq"
  $CXX 27-sre/cpp/rehearse.cpp -o "$scratch/sre_reh" && "$scratch/sre_reh" --test
  $CXX 28-fde/cpp/importer.cpp -lsqlite3 -o "$scratch/imp" && "$scratch/imp"
  $CXX 28-fde/cpp/rehearse.cpp -lsqlite3 -lcrypto -o "$scratch/fde_reh" && "$scratch/fde_reh"
  $CXX 29-field/cpp/pilot.cpp -lsqlite3 -o "$scratch/pilot"
  for mode in normal link drift; do "$scratch/pilot" "$mode"; done
  $CXX 29-field/cpp/rehearse.cpp -lsqlite3 -lcrypto -pthread -o "$scratch/fld_reh" && "$scratch/fld_reh"
}

run_java() {
  echo "=== [java] ==="
  local scratch
  scratch="$(mktemp -d)"
  trap 'rm -rf -- "$scratch"' RETURN
  mkdir -p "$scratch/common"
  javac -d "$scratch/common" common/java/labcommon/*.java
  for topic in 00-math 04-runtime 11-brokers 13-recovery 20-benchmark 25-kubernetes 26-delivery 27-sre 28-fde 29-field; do
    mkdir -p "$scratch/$topic"
    javac -cp "$scratch/common" -d "$scratch/$topic" "$topic"/java/*.java
  done
  run_j() {
    local t="$1"; shift
    java --enable-native-access=ALL-UNNAMED -cp "$scratch/$t:$scratch/common" "$@"
  }
  run_j 00-math Checks
  run_j 04-runtime ProcessScope
  run_j 04-runtime RuntimeLab
  run_j 11-brokers Replay ledger
  run_j 13-recovery TestEvidence
  run_j 13-recovery RepairDrill --out "$scratch/evidence"
  run_j 20-benchmark TestGate
  run_j 20-benchmark Gate 20-benchmark/sample.json
  run_j 25-kubernetes TestOffline
  run_j 26-delivery Rehearse test
  run_j 27-sre Budget
  run_j 27-sre CheckQuery
  run_j 27-sre Rehearse --test
  run_j 28-fde Importer
  run_j 28-fde Rehearse
  for mode in normal link drift; do run_j 29-field Pilot "$mode"; done
  run_j 29-field Rehearse
}

case "$LANG_FILTER" in
  all)
    run_python
    run_typescript
    run_golang
    run_cpp
    run_java
    ;;
  python) run_python ;;
  typescript) run_typescript ;;
  golang) run_golang ;;
  cpp) run_cpp ;;
  java) run_java ;;
  *)
    echo "Unknown language: $LANG_FILTER (use all, python, typescript, golang, cpp, java)" >&2
    exit 1
    ;;
esac

echo "Local checks passed ($LANG_FILTER). Cluster, hosted CI, Grafana, Prometheus and customer acceptance require separate checks."
