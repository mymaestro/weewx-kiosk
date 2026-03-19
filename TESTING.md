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
   - `assets/weather.json`
   - `assets/curves.json`
   - `assets/forecast.json`
   - `js/appConfig.js`
3. Open `index.html` in browser and confirm no fatal JS errors.

Pass criteria:
- All files generated and page loads with no hard errors.

### B. Current conditions mapping test

1. Verify key fields render from `weather.json`:
   - outdoor temp, feels-like, humidity, wind, barometer, dewpoint
2. Confirm timestamps update and current time display ticks every minute.

Pass criteria:
- Values populate correctly; stale placeholders (`--`) only appear when source data is absent.

### C. Chart and forecast test

1. Verify 24-hour chart renders from `curves.json`.
2. Verify forecast table renders from `forecast.json`.
3. Confirm weather icon mapping appears reasonable for representative forecast codes.

Pass criteria:
- Chart and forecast are visible and readable.

### D. Degraded-mode test

1. Temporarily make `assets/forecast.json` unavailable.
2. Reload page.
3. Confirm weather/current views continue functioning.
4. Confirm warning/header messaging is understandable.

Pass criteria:
- No page crash; failure is isolated and communicated.

### E. Extras override test

1. Set custom values in `[[[Extras]]]` for:
   - `weather_link`
   - `weather_data_url`
   - `curves_data_url`
   - `forecast_data_url`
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
