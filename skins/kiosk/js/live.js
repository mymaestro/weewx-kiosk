// Live current conditions over MQTT, on top of the 5-minute JSON polling in
// charts.js. Loaded only when mqtt_url is set in skin.conf (see index.html.tmpl).
//
// While live data is arriving and fresh, every packet updates the current
// conditions. When the broker is unreachable, or the newest data is older than
// mqtt_stale_seconds, the page goes back to the JSON values; the indicator in
// the navbar shows which one you're looking at.
(function () {
    'use strict';

    var cfg = window.appConfig && window.appConfig.mqtt;
    if (!cfg || !cfg.url) {
        return;
    }
    var $status = $('#liveStatus');
    if (!window.mqtt || !window.KioskLive || !window.KioskDisplay) {
        console.error('Live MQTT readings are configured, but mqtt.min.js, mqtt-live.js or display.js did not load.');
        return;
    }

    var KL = window.KioskLive;
    var staleSeconds = Number(cfg.staleSeconds) || 120;
    var format = cfg.format === 'individual' ? 'individual' : 'json';
    var topic = String(cfg.topic || (format === 'json' ? 'weather/loop' : 'weather')).replace(/\/+$/, '');
    var state = new KL.LiveState({ format: format, topic: topic, unitSystem: cfg.unitSystem });
    var wind = new KL.WindTracker();
    var latest = null;
    var connected = false;
    var wasLive = false;
    var renderTimer = null;
    // Highest and lowest live temperature since the last report, {v, t}.
    // Tracked per message, since several messages can arrive between redraws.
    var liveHigh = null, liveLow = null;

    function isLive() {
        return connected && !KL.isStale(latest, Date.now(), staleSeconds);
    }

    function showStatus(live) {
        $status.removeClass('d-none bg-success bg-secondary');
        if (live) {
            $status.addClass('bg-success').text('live')
                .attr('title', 'Updating from MQTT as the station reports');
        } else {
            var why = !connected ? 'MQTT broker not connected' : 'no recent MQTT data';
            $status.addClass('bg-secondary').text('5-min')
                .attr('title', why + '; showing the 5-minute report');
        }
    }

    // The fields a live packet can update. Anything else (highs, lows, monthly
    // rain, the forecast) stays as the JSON report has it.
    var LIVE_FIELDS = ['dateTime', 'outTemp', 'appTemp', 'outHumidity', 'dewpoint', 'barometer',
        'rainRate', 'dayRain', 'extraTemp1', 'extraHumid1'];

    function render() {
        renderTimer = null;
        var live = isLive();
        showStatus(live);
        if (!live) {
            if (wasLive && typeof getCurrentWeatherData === 'function') {
                getCurrentWeatherData(); // put the report's values back
            }
            wasLive = false;
            return;
        }
        wasLive = true;

        var values = {};
        LIVE_FIELDS.forEach(function (field) {
            // Only fields this packet carries: a station that doesn't publish
            // dayRain, say, keeps the report's value.
            if (Object.prototype.hasOwnProperty.call(latest, field)) {
                values[field] = latest[field];
            }
        });
        // A live reading past today's high or low moves it now, rather than at
        // the next report.
        var hi = window.KioskDisplay.get('tempHigh'), lo = window.KioskDisplay.get('tempLow');
        if (liveHigh && typeof hi === 'number' && liveHigh.v > hi) {
            values.tempHigh = liveHigh.v;
            values.tempHighTime = liveHigh.t;
        }
        if (liveLow && typeof lo === 'number' && liveLow.v < lo) {
            values.tempLow = liveLow.v;
            values.tempLowTime = liveLow.t;
        }
        window.KioskDisplay.update(values);
        var w = wind.summary();
        if (w) {
            window.KioskDisplay.setWind(w);
        }
        window.KioskDisplay.setCurrentTemperature(latest.dateTime, latest.outTemp);
    }

    // Packets can arrive as many messages at once; draw once they settle.
    function scheduleRender() {
        if (!renderTimer) {
            renderTimer = setTimeout(render, 250);
        }
    }

    // charts.js calls this after each JSON poll, so a poll can't overwrite
    // fresher live values with the 5-minute report's.
    window.KioskLiveView = {
        reapply: function () {
            // A new report already includes the readings so far, and starts a
            // new day at midnight, so live extremes start over from here.
            liveHigh = liveLow = null;
            if (isLive()) {
                render();
            }
        },
        isLive: isLive
    };

    showStatus(false);

    var client = window.mqtt.connect(cfg.url, {
        username: cfg.username || undefined,
        password: cfg.password || undefined,
        clientId: 'weewx-kiosk-' + Math.random().toString(16).slice(2, 10),
        clean: true,
        reconnectPeriod: 5000,
        connectTimeout: 10000
    });

    client.on('connect', function () {
        connected = true;
        var filter = format === 'json' ? topic : topic + '/#';
        client.subscribe(filter, { qos: 0 }, function (err) {
            if (err) {
                console.error('MQTT subscribe to ' + filter + ' failed:', err.message || err);
            } else {
                console.log('MQTT subscribed to ' + filter + ' at ' + cfg.url);
            }
        });
        scheduleRender();
    });

    client.on('message', function (msgTopic, payload) {
        if (!state.update(msgTopic, payload.toString())) {
            return;
        }
        var record = state.record();
        wind.add(record);
        latest = record;
        var t = record.outTemp;
        if (typeof t === 'number' && Number.isFinite(t) && !KL.isStale(record, Date.now(), staleSeconds)) {
            if (!liveHigh || t > liveHigh.v) {
                liveHigh = { v: t, t: record.dateTime };
            }
            if (!liveLow || t < liveLow.v) {
                liveLow = { v: t, t: record.dateTime };
            }
        }
        scheduleRender();
    });

    ['close', 'offline'].forEach(function (event) {
        client.on(event, function () {
            if (connected) {
                console.warn('MQTT connection lost (' + event + '); retrying every 5 seconds.');
            }
            connected = false;
            scheduleRender();
        });
    });

    client.on('error', function (err) {
        console.error('MQTT error:', err && err.message ? err.message : err);
    });

    // Notice when data stops arriving, even with no messages to trigger a redraw.
    setInterval(scheduleRender, 10000);
}());
