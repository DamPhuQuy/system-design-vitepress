set -eu
mkdir -p src store staging live .github/workflows
cat > src/__main__.py <<'PY'
import sys
values = [int(line) for line in sys.stdin]
print(sum(values))
PY
printf '60\n40\n' > staging/sample
printf '60\n44\n-4\n' > live/sample
