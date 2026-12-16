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
    if (!window.mqtt || !window.KioskLive) {
        console.error('Live MQTT readings are configured, but mqtt.min.js or mqtt-live.js did not load.');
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

    function num(value, decimals) {
        return (typeof value === 'number' && Number.isFinite(value)) ? value.toFixed(decimals) : null;
    }

    // Only overwrite an element when there's a value: a field this station
    // doesn't publish keeps what the JSON report put there.
    function put(id, text) {
        if (text !== null && text !== undefined) {
            $('#' + id).text(text);
        }
    }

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

        var r = latest;
        var temp = num(r.outTemp, 1);
        put('currentTemperature', temp);
        put('currentTemperature3', temp);
        put('feelslikeTemperature', num(r.appTemp, 1));
        var humidity = num(r.outHumidity, 0);
        put('humidity', humidity === null ? null : humidity + '%');
        put('humidity2', humidity === null ? null : humidity + '%');
        put('dewpoint', num(r.dewpoint, 1));
        put('barometer', num(r.barometer, 1));
        put('rain_rate', num(r.rainRate, 2));
        if (typeof r.rainRate === 'number') {
            (r.rainRate > 0) ? $('#warning-header').show() : $('#warning-header').hide();
        }

        var w = wind.summary();
        if (w) {
            if (w.calm) {
                put('wind_direction', 'Calm');
                put('wind_speed', '0');
            } else {
                put('wind_direction', KL.compassPoint(w.dir) || '--');
                put('wind_speed', num(w.speed, 0));
            }
            put('gust_speed', num(w.gust, 0));
            var gustDir = (!w.calm && typeof r.windGustDir === 'number')
                ? String(Math.round(r.windGustDir) % 360).padStart(3, '0') : '--';
            put('gust_direction', gustDir);
        }

        if (typeof r.dateTime === 'number') {
            $('#lastUpdate').text(new Date(r.dateTime * 1000).toLocaleString());
        }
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
