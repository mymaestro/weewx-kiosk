# Vendored third-party dependencies

All runtime JS/CSS is vendored here so the kiosk comes up with flaky or no
internet. Nothing is loaded from a CDN at runtime. Versions are pinned to what
the skin was already using; nothing is upgraded in this phase.

| Library | Version | File(s) | Source URL | License |
|---|---|---|---|---|
| Bootstrap | 5.3.8 | `bootstrap-5.3.8/css/bootstrap.min.css`, `bootstrap-5.3.8/js/bootstrap.bundle.min.js` | https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/ | MIT |
| jQuery | 3.7.1 | `jquery-3.7.1/jquery.min.js` | https://code.jquery.com/jquery-3.7.1.min.js | MIT |
| MQTT.js | 5.18.0 | `mqtt-5.18.0/mqtt.min.js` | https://cdn.jsdelivr.net/npm/mqtt@5.18.0/dist/mqtt.min.js (npm package `mqtt`, `dist/`) | MIT (`mqtt-5.18.0/LICENSE.md`) |

## Removed

Chart.js 2.9.4 and its colorschemes and labels plugins were removed when the
24-hour graph was redrawn as a plain SVG (`js/display.js`).

To refresh a file, re-download from the Source URL above at the pinned version.

## MQTT.js

Added for optional live readings over MQTT (see `js/mqtt-live.js` and the
`mqtt_*` options in `skin.conf`). Only loaded when `mqtt_url` is set. The browser
build connects over WebSockets (`ws://` or `wss://`), so the broker needs a
WebSockets listener.
