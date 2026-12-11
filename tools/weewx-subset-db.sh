#!/usr/bin/env bash
#
# Make a test database from a WeeWX SQLite backup, keeping only the most
# recent N months of archive records, and install it into a test station.

set -Eeuo pipefail

usage() {
  cat <<'EOF'
Usage: weewx-subset-db.sh [options] BACKUP.sdb[.gz]

Copy a WeeWX SQLite backup, keep the last N months of archive records (counted
back from the newest record in the backup, not from today), install it as the
test station's database, and rebuild the daily summaries.

The backup may be a plain .sdb file or a gzip-compressed .sdb.gz file.
The backup itself is never modified. Stop weewxd before running this.

Options:
  --months N            Months to keep (default: 12)
  --venv PATH           WeeWX virtual environment (default: ~/weewx-venv)
  --station-root PATH   Test station directory (default: ~/weewx-data)
  -h, --help            Show this help
EOF
}

MONTHS=12
VENV="${WEEWX_VENV:-$HOME/weewx-venv}"
STATION_ROOT="${WEEWX_TEST_ROOT:-$HOME/weewx-data}"
BACKUP=""

while (($#)); do
  case "$1" in
    --months) MONTHS="$2"; shift 2 ;;
    --venv) VENV="$2"; shift 2 ;;
    --station-root) STATION_ROOT="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    *) BACKUP="$1"; shift ;;
  esac
done

if [[ -z "$BACKUP" || ! -f "$BACKUP" ]]; then
  echo "Backup file not found: ${BACKUP:-<none given>}" >&2
  usage >&2
  exit 1
fi
if ! [[ "$MONTHS" =~ ^[1-9][0-9]*$ ]]; then
  echo "--months must be a positive whole number" >&2
  exit 2
fi

CONF="$STATION_ROOT/weewx.conf"
if [[ ! -f "$CONF" ]]; then
  echo "No station at $STATION_ROOT (run weewx-test-build.sh first)" >&2
  exit 1
fi
if pgrep -f "weewxd.*$CONF" >/dev/null || pgrep -x weewxd >/dev/null; then
  echo "weewxd is running; stop it first" >&2
  exit 1
fi

# shellcheck disable=SC1091
source "$VENV/bin/activate"

# Where the station keeps its main database, as WeeWX resolves it.
DB_PATH="$(python - "$CONF" <<'PY'
import os
import sys

from configobj import ConfigObj

conf_path = os.path.abspath(sys.argv[1])
conf = ConfigObj(conf_path, encoding="utf-8", interpolation=False)
root = conf.get("WEEWX_ROOT", os.path.dirname(conf_path))
root = os.path.join(os.path.dirname(conf_path), root)
binding = conf["StdArchive"].get("data_binding", "wx_binding")
db_name = conf["DataBindings"][binding]["database"]
db = conf["Databases"][db_name]
if conf["DatabaseTypes"][db.get("database_type", "SQLite")].get("driver") != "weedb.sqlite":
    sys.exit("The station's database is not SQLite")
sqlite_root = conf["DatabaseTypes"]["SQLite"].get("SQLITE_ROOT", "archive")
print(os.path.normpath(os.path.join(root, sqlite_root, db["database_name"])))
PY
)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
SUBSET="$WORK/subset.sdb"

# Decompress gzip-compressed backups (detected by extension or magic bytes).
if [[ "$BACKUP" == *.gz ]] || [[ "$(od -An -N2 -tx1 "$BACKUP" | tr -d ' \n')" == "1f8b" ]]; then
  echo "Decompressing $(basename "$BACKUP")"
  DECOMPRESSED="$WORK/backup.sdb"
  gunzip -c "$BACKUP" > "$DECOMPRESSED"
  BACKUP="$DECOMPRESSED"
fi

echo "Reading $BACKUP"
python - "$BACKUP" "$SUBSET" "$MONTHS" <<'PY'
import datetime
import sqlite3
import sys

backup, subset, months = sys.argv[1], sys.argv[2], int(sys.argv[3])

# Read the backup read-only, and copy it with SQLite's backup API so the copy
# is consistent even if the file was taken from a live station.
src = sqlite3.connect("file:%s?mode=ro" % backup, uri=True)
first, last, total = src.execute(
    "SELECT MIN(dateTime), MAX(dateTime), COUNT(*) FROM archive").fetchone()
if not total:
    sys.exit("The backup has no archive records")
dst = sqlite3.connect(subset)
src.backup(dst)
src.close()

# Cutoff: the same local date and time, N calendar months before the newest record.
end = datetime.datetime.fromtimestamp(last)
y, m = divmod(end.month - 1 - months, 12)
y, m = end.year + y, m + 1
for day in (end.day, 30, 29, 28):
    try:
        start = end.replace(year=y, month=m, day=day)
        break
    except ValueError:
        continue
cutoff = int(start.timestamp())

fmt = lambda ts: datetime.datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M")
print("  backup: %d records, %s to %s" % (total, fmt(first), fmt(last)))

dst.execute("DELETE FROM archive WHERE dateTime < ?", (cutoff,))
kept = dst.execute("SELECT COUNT(*) FROM archive").fetchone()[0]
print("  kept:   %d records, %s to %s" % (kept, fmt(max(first, cutoff)), fmt(last)))

# Daily summaries still cover the deleted years; drop them so WeeWX rebuilds
# them from the records that are left.
days = [r[0] for r in dst.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'archive\\_day\\_%' ESCAPE '\\'")]
for table in days:
    dst.execute('DROP TABLE "%s"' % table)
dst.commit()
dst.execute("VACUUM")
dst.close()
print("  dropped %d daily summary tables" % len(days))
PY

if [[ -f "$DB_PATH" ]]; then
  SAVED="$DB_PATH.$(date +%Y%m%d%H%M%S).bak"
  echo "Saving the current test database as $SAVED"
  mv "$DB_PATH" "$SAVED"
fi
mkdir -p "$(dirname "$DB_PATH")"
cp "$SUBSET" "$DB_PATH"
echo "Installed $DB_PATH ($(du -h "$DB_PATH" | cut -f1))"

echo "Rebuilding daily summaries"
weectl database rebuild-daily --config="$CONF" -y
echo "Done. Run the reports with: weectl report run --config=$CONF"