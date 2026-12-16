# Vendored third-party dependencies

All runtime JS/CSS is vendored here so the kiosk comes up with flaky or no
internet. Nothing is loaded from a CDN at runtime. Versions are pinned to what
the skin was already using; nothing is upgraded in this phase.

| Library | Version | File(s) | Source URL | License |
|---|---|---|---|---|
| Bootstrap | 5.3.8 | `bootstrap-5.3.8/css/bootstrap.min.css`, `bootstrap-5.3.8/js/bootstrap.bundle.min.js` | https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/ | MIT |
| jQuery | 3.7.1 | `jquery-3.7.1/jquery.min.js` | https://code.jquery.com/jquery-3.7.1.min.js | MIT |
| Chart.js | 2.9.4 | `chartjs-2.9.4/Chart.min.js` | https://cdnjs.cloudflare.com/ajax/libs/Chart.js/2.9.4/Chart.min.js | MIT |
| chartjs-plugin-colorschemes | 0.4.0 | `chartjs-plugin-colorschemes-0.4.0/chartjs-plugin-colorschemes.min.js` | https://cdn.jsdelivr.net/npm/chartjs-plugin-colorschemes@0.4.0/dist/chartjs-plugin-colorschemes.min.js | MIT |
| chartjs-plugin-labels | 1.1.0 | `chartjs-plugin-labels-1.1.0/chartjs-plugin-labels.js` | https://cdn.jsdelivr.net/gh/emn178/chartjs-plugin-labels@v1.1.0/src/chartjs-plugin-labels.js | MIT |
| MQTT.js | 5.18.0 | `mqtt-5.18.0/mqtt.min.js` | https://cdn.jsdelivr.net/npm/mqtt@5.18.0/dist/mqtt.min.js (npm package `mqtt`, `dist/`) | MIT (`mqtt-5.18.0/LICENSE.md`) |

## Notes on the two previously unpinned plugins

The old `index.html.tmpl` loaded these two plugins without a version:

- **chartjs-plugin-colorschemes** was loaded from
  `https://cdn.jsdelivr.net/npm/chartjs-plugin-colorschemes` (no version). Pinned
  here to **0.4.0**, the last release in the 0.x line. Its declared peer
  dependency is `chart.js >= 2.5.0 < 3`, so it is the newest release compatible
  with the vendored Chart.js 2.9.4. (The 1.x line requires Chart.js 3+.)
- **chartjs-plugin-labels** was loaded from
  `https://cdn.jsdelivr.net/gh/emn178/chartjs-plugin-labels/src/chartjs-plugin-labels.js`
  (no tag → repo default branch). Pinned here to **1.1.0**, the latest release
  of `emn178/chartjs-plugin-labels`. This is the Chart.js 2.x-era plugin (there
  is no 2.x/3.x split); the vendored file is the same `src/` build the old URL
  resolved to.

To refresh a file, re-download from the Source URL above at the pinned version.

## MQTT.js

Added for optional live readings over MQTT (see `js/mqtt-live.js` and the
`mqtt_*` options in `skin.conf`). Only loaded when `mqtt_url` is set. The browser
build connects over WebSockets (`ws://` or `wss://`), so the broker needs a
WebSockets listener.
