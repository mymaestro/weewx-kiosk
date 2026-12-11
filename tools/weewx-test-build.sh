#!/usr/bin/env bash

set -Eeuo pipefail

usage() {
  cat <<'EOF'
Usage: weewx-test-build.sh [options]

Build and install the kiosk extension in an isolated WeeWX test station.

Options:
  --repo PATH                 Kiosk checkout (default: ../kiosk next to this
                              script's directory)
  --venv PATH                 WeeWX virtual environment (default: ~/weewx-venv)
  --station-root PATH         Station directory (default: ~/weewx-data, where weewxd
                              and weectl look without --config)
  --forecast-extension PATH   Optional forecast extension archive or directory
  --overrides PATH            weewx.conf-style settings merged in after the
                              extensions are installed: API keys, station IDs,
                              anything else (default:
                              ~/.config/weewx-test/overrides.conf, if it exists)
  --run-seconds N             How long to run weewxd (default: 5, or 90 with
                              a forecast extension so the first download can
                              finish)
  --package-only              Build the extension archive without installing or running WeeWX
  -h, --help                  Show this help
EOF
}

#
# sudo weectl extension uninstall MQTTPublish
# sudo weectl extension install https://github.com/weewx-mqtt/publish/archive/refs/tags/v2.0.0-rc01b.zip
#

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="${KIOSK_REPO:-$SCRIPT_DIR/../kiosk}"
VENV="${WEEWX_VENV:-$HOME/weewx-venv}"
STATION_ROOT="${WEEWX_TEST_ROOT:-$HOME/weewx-data}"
FORECAST_EXTENSION="${FORECAST_EXTENSION:-}"
DEFAULT_OVERRIDES="$HOME/.config/weewx-test/overrides.conf"
OVERRIDES="${WEEWX_TEST_OVERRIDES:-}"
RUN_SECONDS="${WEEWX_TEST_RUN_SECONDS:-}"
PACKAGE_ONLY=false

while (($#)); do
  case "$1" in
    --repo)
      REPO_ROOT="$2"
      shift 2
      ;;
    --venv)
      VENV="$2"
      shift 2
      ;;
    --station-root)
      STATION_ROOT="$2"
      shift 2
      ;;
    --forecast-extension)
      FORECAST_EXTENSION="$2"
      shift 2
      ;;
    --overrides)
      OVERRIDES="$2"
      shift 2
      ;;
    --run-seconds)
      RUN_SECONDS="$2"
      shift 2
      ;;
    --package-only)
      PACKAGE_ONLY=true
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

REPO_ROOT="$(cd "$REPO_ROOT" && pwd)"
VENV="${VENV/#\~/$HOME}"
STATION_ROOT="${STATION_ROOT/#\~/$HOME}"

# An overrides file named explicitly must exist; the default one is optional.
if [[ -n "$OVERRIDES" ]]; then
  OVERRIDES="${OVERRIDES/#\~/$HOME}"
  if [[ ! -f "$OVERRIDES" ]]; then
    echo "Overrides file not found: $OVERRIDES" >&2
    exit 1
  fi
elif [[ -f "$DEFAULT_OVERRIDES" ]]; then
  OVERRIDES="$DEFAULT_OVERRIDES"
fi

if [[ -z "$RUN_SECONDS" ]]; then
  if [[ -n "$FORECAST_EXTENSION" ]]; then RUN_SECONDS=90; else RUN_SECONDS=5; fi
fi

for required in install.py skins/kiosk bin/user/kiosk_forecast.py; do
  if [[ ! -e "$REPO_ROOT/$required" ]]; then
    echo "Missing required kiosk file: $REPO_ROOT/$required" >&2
    exit 1
  fi
done

KIOSK_ARCHIVE="$SCRIPT_DIR/kiosk-extension.tar.gz"
rm -f "$KIOSK_ARCHIVE"

echo "Building $KIOSK_ARCHIVE"
tar -czf "$KIOSK_ARCHIVE" \
  -C "$(dirname "$REPO_ROOT")" \
  "$(basename "$REPO_ROOT")/install.py" \
  "$(basename "$REPO_ROOT")/changelog" \
  "$(basename "$REPO_ROOT")/README.md" \
  "$(basename "$REPO_ROOT")/LICENSE" \
  "$(basename "$REPO_ROOT")/bin/user/kiosk_forecast.py" \
  "$(basename "$REPO_ROOT")/skins"

echo "Archive contents:"
tar -tzf "$KIOSK_ARCHIVE"

if "$PACKAGE_ONLY"; then
  echo "Package-only build complete: $KIOSK_ARCHIVE"
  exit 0
fi

mkdir -p "$(dirname "$VENV")"
if [[ ! -x "$VENV/bin/python" ]]; then
  python3 -m venv "$VENV"
fi

source "$VENV/bin/activate"
python -m pip install --upgrade pip
python -m pip install --upgrade weewx

CONF="$STATION_ROOT/weewx.conf"
if [[ -f "$CONF" ]]; then
  echo "Using existing test station: $STATION_ROOT"
else
  mkdir -p "$STATION_ROOT"
  echo "Creating test station: $STATION_ROOT"
  weectl station create "$STATION_ROOT" \
    --driver='weewx.drivers.simulator' \
    --location='Austin, Texas' \
    --altitude='440,foot' \
    --latitude='30.2475' \
    --longitude='-97.5833' \
    --register=n \
    --units=us \
    --no-prompt
fi

sed -i \
  '/^\[Simulator\]/,/^ *\[/ s/^ *mode = .*/    mode = generator/' \
  "$CONF"

if [[ -n "$FORECAST_EXTENSION" ]]; then
  if [[ ! -e "$FORECAST_EXTENSION" ]]; then
    echo "Forecast extension not found: $FORECAST_EXTENSION" >&2
    exit 1
  fi
  echo "Installing forecast extension: $FORECAST_EXTENSION"
  weectl extension install "$FORECAST_EXTENSION" --config="$CONF" --yes
fi

echo "Installing kiosk extension"
weectl extension install "$KIOSK_ARCHIVE" --config="$CONF" --yes

if [[ -n "$OVERRIDES" ]]; then
  if [[ -n "$(find "$OVERRIDES" -perm /077)" ]]; then
    echo "Warning: $OVERRIDES is readable by others; it may hold API keys (chmod 600)" >&2
  fi
  echo "Applying overrides: $OVERRIDES"
  # Merge with configobj (bundled with WeeWX) so nested [[sections]] and
  # repeated key names are handled correctly; comments in weewx.conf are kept.
  python - "$CONF" "$OVERRIDES" <<'PY'
import re
import shutil
import sys
import time

from configobj import ConfigObj

conf_path, overrides_path = sys.argv[1], sys.argv[2]
conf = ConfigObj(conf_path, encoding="utf-8", interpolation=False, file_error=True)
overrides = ConfigObj(overrides_path, encoding="utf-8", interpolation=False, file_error=True)
secret = re.compile(r"key|secret|password|token", re.IGNORECASE)


def show(section, path=""):
    for name, value in section.items():
        dotted = path + name
        if isinstance(value, dict):
            show(value, dotted + ".")
        else:
            print("  %s = %s" % (dotted, "****" if secret.search(name) else value))


show(overrides)
shutil.copy2(conf_path, "%s.%s.bak" % (conf_path, time.strftime("%Y%m%d%H%M%S")))
conf.merge(overrides)
conf.write()
PY
fi

echo "Generating simulator data (${RUN_SECONDS}s)"
set +e
timeout "${RUN_SECONDS}s" weewxd --config="$CONF" --loop-on-init \
  >"$STATION_ROOT/simulator.log" 2>&1
DAEMON_STATUS=$?
set -e
if [[ $DAEMON_STATUS -ne 0 && $DAEMON_STATUS -ne 124 ]]; then
  echo "Simulator engine failed with status $DAEMON_STATUS" >&2
  exit "$DAEMON_STATUS"
fi

echo "Running the kiosk report"
weectl report run kiosk --config="$CONF"

HTML_ROOT="$(python - "$CONF" <<'PY'
import os
import sys

root = os.path.dirname(os.path.abspath(sys.argv[1]))
html_root = "public_html"
in_kiosk = False

with open(sys.argv[1], encoding="utf-8") as config:
    for raw_line in config:
        line = raw_line.strip()
        if line == "[[kiosk]]":
            in_kiosk = True
            continue
        if in_kiosk and line.startswith("["):
            break
        if in_kiosk and "=" in line:
            key, value = (part.strip() for part in line.split("=", 1))
            if key == "HTML_ROOT":
                html_root = value
                break

print(os.path.join(root, html_root))
PY
)"

echo "Kiosk report output: $HTML_ROOT"
MISSING=false
for file in index.html data/weather.json data/curves.json data/forecast.json js/appConfig.js; do
  if [[ -f "$HTML_ROOT/$file" ]]; then
    echo "  OK $file"
  else
    echo "  MISSING $file" >&2
    MISSING=true
  fi
done

if "$MISSING"; then
  exit 1
fi
