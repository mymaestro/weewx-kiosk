# Testing Spec - weewx-kiosk

This document defines the manual validation plan for each release.

## 1) Scope

Validate that the skin:

- installs cleanly,
- generates all expected output files,
- degrades gracefully when optional forecast data is missing,
- renders correctly in a browser for kiosk use.

## 2) Test environments

Run at least these scenarios:

- WeeWX 5.3.x on Linux (primary target)
- Fresh install path (new report stanza)
- Existing station path (add kiosk report to current config)

## 3) Preconditions

- WeeWX service is operational.
- `kiosk` skin directory is present under `skins/`.
- Report stanza exists in `weewx.conf`:

```ini
[StdReport]
    [[kiosk]]
        skin = kiosk
        HTML_ROOT = kiosk
        enable = true
```

## 4) Core functional tests

### A. Generation test

1. Trigger report generation (`weectl report run` or restart WeeWX).
2. Confirm output files exist in `HTML_ROOT/kiosk`:
   - `index.html`
   - `data/weather.json`
   - `data/curves.json`
   - `data/forecast.json`
   - `js/appConfig.js`
3. Validate every generated JSON file:

```bash
python -m json.tool HTML_ROOT/kiosk/data/weather.json  > /dev/null
python -m json.tool HTML_ROOT/kiosk/data/curves.json   > /dev/null
python -m json.tool HTML_ROOT/kiosk/data/forecast.json > /dev/null
```

4. Confirm no runtime requests go to any external host:

```bash
grep -E "https?://(cdn|code|cdnjs|unpkg)" HTML_ROOT/kiosk/index.html || echo "no external hosts"
```

5. Open `index.html` in a browser and confirm no fatal JS errors.

Pass criteria:
- All files generated, every JSON file is valid, no external hosts referenced,
  and the page loads with no hard errors.

### B. Current conditions mapping test

1. Verify key fields render from `weather.json`:
   - temperature, feels-like, humidity, barometer, dew point
   - the wind compass: speed, direction pip, gust; "Calm" when the wind is under 0.5 mph.
     With live MQTT, an arc along the ring spans the last few minutes' directions,
     and the pip and arc turn smoothly, the short way round
2. Confirm timestamps update and current time display ticks every minute.

Pass criteria:
- Values populate correctly; stale placeholders (`--`) only appear when source data is absent.

### C. Chart and forecast test

1. Verify the 24-hour graph renders from `curves.json` behind the first two
   slides, with a dot at the latest reading and no numbers. With the cold or
   hot fixtures (see `dev/README.md`), a dashed wind chill or heat index line
   and its legend appear too.
2. Verify the forecast list renders from `forecast.json` (up to 5 days).
3. Confirm weather icon mapping appears reasonable for representative forecast codes.

Pass criteria:
- Chart and forecast are visible and readable.

### D. Degraded-mode test

Fastest path: use the fixtures (see `dev/README.md`). Swap in the degraded
variants and reload:

```bash
cp dev/fixtures/weather.nulls.json        skins/kiosk/data/weather.json
cp dev/fixtures/curves.nulls.json         skins/kiosk/data/curves.json
cp dev/fixtures/forecast.unavailable.json skins/kiosk/data/forecast.json
```

1. With `forecast.unavailable.json` (`{"available": false}`), reload the page.
2. Confirm the forecast slide and indicator are removed from carousel
   navigation, and the other slides keep working.
3. With `curves.nulls.json`, confirm the chart slide and indicator are removed
   from carousel navigation.
4. With `weather.nulls.json`, confirm the greenhouse slide and indicator are
   removed because both extra-sensor values are missing.
5. Confirm missing values on the remaining slides render as `--` instead of
   crashing (no `NaN`, no `undefined`, no JS errors).
6. Confirm the browser console shows no errors.

Pass criteria:
- No page crash; missing data shows `--`; the forecast slide is hidden when the
  forecast is unavailable; chart and greenhouse slides are omitted when their
  data is absent; failures are isolated.

### E. Extras override test

1. Set custom values in `[[[Extras]]]` for:
   - `weather_link`
   - `weather_data_url` (default `data/weather.json`)
   - `curves_data_url` (default `data/curves.json`)
   - `forecast_data_url` (default `data/forecast.json`)
2. Regenerate report.
3. Inspect generated `js/appConfig.js` for expected values.

Pass criteria:
- Overrides are applied exactly as configured.

## 5) Visual/kiosk checks

- Readability at intended viewing distance.
- Carousel transitions are stable.
- Forecast rows do not overflow or clip critical data.
- No obstructive warnings under normal conditions.

Pass criteria:
- Display is legible and stable for unattended kiosk operation.

## 6) Release gate checklist

- [ ] Core functional tests A-E pass
- [ ] No new console errors in normal operation
- [ ] README install instructions verified line-by-line
- [ ] Tag/release notes updated
