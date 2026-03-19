# TODO - weewx-kiosk

This is the working backlog for turning `kiosk` into a stable, releasable WeeWX skin/extension.

## P0 (do first)

- [ ] Confirm baseline install works on WeeWX 5.3+ with a clean `weewx.conf` report stanza:
  - `[[kiosk]]`
  - `skin = kiosk`
  - `HTML_ROOT = kiosk`
- [ ] Add graceful fallback in forecast rendering when forecast data is unavailable (no hard failure, clear user-facing message).
- [ ] Validate generated files are always produced:
  - `index.html`
  - `assets/weather.json`
  - `assets/curves.json`
  - `assets/forecast.json`
  - `js/appConfig.js`
- [ ] Freeze a reproducible release baseline (`v0.1.x`) and keep release notes current.

## P1 (packaging + distribution)

- [ ] Add extension packaging structure for `weectl extension install`:
  - top-level extension directory (`weewx-kiosk/`)
  - `skins/kiosk/...` content
  - `install.py`
  - `changelog`
  - `readme.md`
- [ ] Implement `install.py` with a `[StdReport][[kiosk]]` stanza that can be enabled/disabled safely.
- [ ] Provide defaults in installer config for optional settings (`[Extras]`) and document overrides.
- [ ] Add release artifact build step (`tar.gz`) and install verification from archive.

## P2 (quality and maintainability)

- [ ] Add language/label parameterization where practical (`[Labels]` / `[Extras]`) for strings currently hardcoded in templates.
- [ ] Reduce external runtime dependency risk (optional local fallback for CDN JS/CSS).
- [ ] Add small sample data fixtures for quick browser-only checks.
- [ ] Add contribution notes for branch naming, commit format, and release process.

## P3 (later enhancements)

- [ ] Optional dark/light or high-contrast readability presets for distance viewing.
- [ ] Optional narrower/smaller-layout variant for tablets.
- [ ] Optional health/status panel for stale source data detection.
- [ ] Optional TV/EPG panel: a separate, clearly optional "What's on TV?" carousel view that does not complicate the core weather-only install.

## Definition of done for each release

- [ ] Passes all checks in `TESTING.md`.
- [ ] README and config examples match the shipped files.
- [ ] Fresh install path and upgrade path both validated.
