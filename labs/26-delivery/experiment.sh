set -euo pipefail
old=$(bash ci.sh)
python3 release.py promote staging empty "$old"
python3 release.py probe staging
python3 release.py promote live empty "$old"
python3 release.py probe live

sed -i 's/sum(values)/sum(max(0, n) for n in values)/' src/__main__.py
bad=$(bash ci.sh)
python3 release.py promote staging "$old" "$bad"
python3 release.py probe staging
python3 release.py promote live "$old" "$bad"
if python3 release.py probe live; then
    echo 'unexpected success, inspect the fixture' >&2
    exit 1
else
    python3 release.py promote live "$bad" "$old"
    python3 release.py probe live
fi
