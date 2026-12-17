# Dev: browser-only testing with fixtures

You can check the kiosk page in a browser without running WeeWX by serving the
skin directory and dropping sample JSON into the place the page fetches it from
(`data/`).

The page fetches three files, relative to `index.html`:

- `data/weather.json`
- `data/curves.json`
- `data/forecast.json`

(These paths come from `js/appConfig.js`, which WeeWX generates. When that file
is absent — as it is in a fresh checkout — `js/charts.js` falls back to the same
`data/...` defaults, so you don't need it for dev.)

## Fixtures

`dev/fixtures/` contains realistic samples, including degraded variants:

| File | Purpose |
|---|---|
| `weather.json` | Normal current conditions / highs / lows |
| `curves.json` | Normal 24-hour + monthly series |
| `forecast.json` | Normal 7-day forecast (`"available": true`) |
| `weather.nulls.json` | Current conditions with missing values (`null`) |
| `curves.nulls.json` | Series with missing values (`null`) |
| `forecast.unavailable.json` | Forecast extension not installed (`{"available": false}`) |
| `weather.cold.json` + `curves.cold.json` | A cold, windy day: the graph shows a wind chill line |
| `weather.hot.json` + `curves.hot.json` | A hot, humid day: the graph shows a heat index line |
| `weather.rain.json` | Raining hard, with long values: the rain banner and the fullest rain slide. The tightest layout, so check it at small sizes |

## Serve it

From the repo root:

```bash
# 1. Put fixtures where the page looks for them
mkdir -p skins/kiosk/data
cp dev/fixtures/weather.json   skins/kiosk/data/weather.json
cp dev/fixtures/curves.json    skins/kiosk/data/curves.json
cp dev/fixtures/forecast.json  skins/kiosk/data/forecast.json

# 2. Serve the skin directory
cd skins/kiosk
python -m http.server 8080
```

Then open <http://localhost:8080/index.html>. The `index.html.tmpl` is valid
HTML on its own (the only Cheetah tag in the body is `$Extras.weather_link` in
the navbar link, which simply renders as literal text in the browser), so you
can open `index.html.tmpl` directly, or copy it to `index.html` first if you
prefer a clean URL:

```bash
cp index.html.tmpl index.html   # optional
```

### Try a cold or hot day

The temperature graph adds a dashed wind chill or heat index line when it
differs from the temperature by 3°F or more. The normal fixtures are mild, so
there's no second line; these pairs show each case:

```bash
cp dev/fixtures/weather.cold.json  skins/kiosk/data/weather.json
cp dev/fixtures/curves.cold.json   skins/kiosk/data/curves.json
# or weather.hot.json / curves.hot.json
```

### Try the degraded cases

Swap in the degraded fixtures and reload:

```bash
cp dev/fixtures/weather.nulls.json          skins/kiosk/data/weather.json
cp dev/fixtures/curves.nulls.json           skins/kiosk/data/curves.json
cp dev/fixtures/forecast.unavailable.json   skins/kiosk/data/forecast.json
```

Expected behavior:

- Missing values render as the `--` placeholder instead of crashing.
- With `forecast.unavailable.json`, the forecast slide and its indicator are
  removed from carousel navigation.
- With `curves.nulls.json`, the 24-hour chart slide is removed from carousel
  navigation because it has no plottable values.
- With `weather.nulls.json`, the greenhouse slide is removed because neither
  extra-sensor value is available.
- The browser console shows no errors.

## Note

`skins/kiosk/data/*.json` is git-ignored (it's generated output), so copying
fixtures there won't show up as repo changes.

## Tests

`skins/kiosk/js/mqtt-live.js` (live readings over MQTT) has no DOM or network
code, so it is tested with Node's built-in test runner (Node 18 or newer, no
packages to install). From the repo root:

```bash
node --test dev/tests/*.test.js
```

The fixtures in `dev/fixtures/mqtt/` are real `mosquitto_sub` captures of the
publishers the kiosk supports:

| File | Publisher | Shape |
|---|---|---|
| `felddy-individual.txt` | felddy/weewx-home-assistant | one topic per field (`weather/outTemp`), retained batch first |
| `publish-json-labeled.txt` | weewx-mqtt/publish | JSON on `weather/loop`, unit labels on names (`outTemp_F`) |
| `publish-json-plain.txt` | weewx-mqtt/publish | JSON on `weather/loop`, plain names, plus `weather/status` and `weather/archive` |

Each line is `[retain ]topic payload`, as written by
`mosquitto_sub -v` (with `-F '%r %t %p'` for the retain flag).
