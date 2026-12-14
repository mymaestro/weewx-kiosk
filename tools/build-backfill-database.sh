#!/usr/bin/env bash

set -Eeuo pipefail

usage() {
  cat <<'EOF'
Usage: build-backfill-database.sh [--remove-old-database]

Build the WeeWX database, run the fast backfill, and rebuild daily summaries.
The existing database is preserved by default.

Options:
  --remove-old-database  Remove the existing database before rebuilding
  -h, --help             Show this help
EOF
}

REMOVE_OLD_DATABASE=false

while (($#)); do
  case "$1" in
    --remove-old-database)
      REMOVE_OLD_DATABASE=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

sudo systemctl stop weewx

if [[ "$REMOVE_OLD_DATABASE" == true ]]; then
  sudo rm -f /var/lib/weewx/weewx.sdb*
fi

sudo weectl database create -y
sudo python3 /usr/local/bin/fast-backfill.py
sudo weectl database rebuild-daily -y
sudo chown weewx:weewx /var/lib/weewx/weewx.sdb
sudo systemctl start weewx
