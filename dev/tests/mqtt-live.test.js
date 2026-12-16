// Tests for skins/kiosk/js/mqtt-live.js. Run from the repo root:
//   node --test dev/tests/*.test.js
// The fixtures in dev/fixtures/mqtt/ are real captures (mosquitto_sub -v, some
// with the retain flag in front via -F '%r %t %p'):
//   felddy-individual.txt     production: felddy/weewx-home-assistant, one topic per field
//   publish-json-labeled.txt  weewx-mqtt/publish, JSON with unit labels (outTemp_F)
//   publish-json-plain.txt    weewx-mqtt/publish, JSON, plain names, plus status and archive topics
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const KioskLive = require('../../skins/kiosk/js/mqtt-live.js');

const FIXTURES = path.join(__dirname, '..', 'fixtures', 'mqtt');

// Each line is "[retain ]topic payload".
function messages(name) {
    return fs.readFileSync(path.join(FIXTURES, name), 'utf8')
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => {
            const parts = line.match(/^(?:([01]) )?(\S+) ?(.*)$/);
            return { retain: parts[1] === '1', topic: parts[2], payload: parts[3] };
        });
}

function feed(state, msgs) {
    msgs.forEach((m) => state.update(m.topic, m.payload));
    return state;
}

function close(actual, expected, tolerance = 0.01) {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
}

test('felddy individual topics: fields gathered, ISO time, unit system from the usUnits topic', () => {
    const state = feed(new KioskLive.LiveState({ format: 'individual', topic: 'weather' }), messages('felddy-individual.txt'));
    const r = state.record();
    assert.equal(r.dateTime, Date.parse('2026-12-08T01:37:51Z') / 1000);
    assert.equal(state.unitSystem, KioskLive.US);
    assert.equal(r.outTemp, 45.6);
    close(r.appTemp, 43.09);
    assert.equal(r.windSpeed, 0);
    assert.equal(r.windSpeed10, 0);
    assert.equal(r.dayRain, 0);
    assert.equal(r.barometer, 30.113);
    // weather/status and the alarm, battery and forecast topics aren't kiosk fields
    assert.equal(r.status, undefined);
    assert.equal(r.forecastRule, undefined);
});

test('felddy: retained wind direction from before it went calm is not shown', () => {
    const msgs = messages('felddy-individual.txt');
    // The only windDir in the capture is the retained 107; every live packet has speed 0.
    assert.ok(msgs.some((m) => m.retain && m.topic === 'weather/windDir' && m.payload === '107.0'));
    assert.ok(!msgs.some((m) => !m.retain && m.topic === 'weather/windDir'));

    const state = new KioskLive.LiveState({ format: 'individual', topic: 'weather' });
    const wind = new KioskLive.WindTracker();
    msgs.forEach((m) => {
        state.update(m.topic, m.payload);
        wind.add(state.record());
    });
    assert.equal(state.record().windDir, 107); // still in the state...
    const w = wind.summary();
    assert.equal(w.calm, true); // ...but calm wins
    assert.equal(w.dir, null);
    assert.deepEqual(w.trail, []);
});

test('publish JSON with unit labels: labels stripped and used', () => {
    const state = feed(new KioskLive.LiveState({ format: 'json', topic: 'weather/loop' }), messages('publish-json-labeled.txt'));
    const r = state.record();
    assert.equal(r.dateTime, 1796693930);
    close(r.outTemp, 32.30, 0.01);           // outTemp_F
    close(r.appTemp, 28.04, 0.01);           // appTemp_F
    close(r.barometer, 31.10, 0.01);         // barometer_inHg
    assert.equal(r.rain, 0);                  // rain_in
    assert.equal(r.rainRate, 0);              // rainRate_inch_per_hour, not "rain"
    close(r.windDir, 359.97, 0.01);
    assert.equal(r.outTemp_F, undefined);
});

test('publish JSON, plain names: only the configured topic is read', () => {
    const msgs = messages('publish-json-plain.txt');
    assert.ok(msgs.some((m) => m.topic === 'weather/archive'));
    assert.ok(msgs.some((m) => m.topic === 'weather/status'));

    const state = new KioskLive.LiveState({ format: 'json', topic: 'weather/loop' });
    const used = msgs.map((m) => state.update(m.topic, m.payload));
    assert.deepEqual(used, msgs.map((m) => m.topic === 'weather/loop'));

    const r = state.record();
    assert.equal(r.dateTime, 1796701124);
    assert.equal(state.unitSystem, KioskLive.US);
    close(r.outTemp, 32.66, 0.01);
    close(r.inTemp, 63.0, 0.01);
});

test('publish JSON: the simulator\'s near-zero wind counts as calm', () => {
    const wind = new KioskLive.WindTracker();
    const state = new KioskLive.LiveState({ format: 'json', topic: 'weather/loop' });
    messages('publish-json-plain.txt').forEach((m) => {
        if (state.update(m.topic, m.payload)) {
            wind.add(state.record());
        }
    });
    const w = wind.summary();
    assert.ok(w.speed > 0 && w.speed < KioskLive.CALM_MPH);
    assert.equal(w.calm, true);
    assert.equal(w.dir, null);
});

test('a JSON packet without windDir clears the previous direction', () => {
    const state = new KioskLive.LiveState({ format: 'json', topic: 'weather/loop' });
    state.update('weather/loop', JSON.stringify({ dateTime: 100, usUnits: 1, windSpeed: 8, windDir: 90 }));
    assert.equal(state.record().windDir, 90);
    state.update('weather/loop', JSON.stringify({ dateTime: 102, usUnits: 1, windSpeed: 0 }));
    assert.equal(state.record().windDir, undefined);
});

test('METRICWX and METRIC values are converted to US units', () => {
    const wx = new KioskLive.LiveState({ format: 'json', topic: 'weather/loop' });
    wx.update('weather/loop', JSON.stringify({
        dateTime: 1, usUnits: 17, outTemp: 10, windSpeed: 5, dayRain: 25.4, rainRate: 2.54, barometer: 1013.25, outHumidity: 80
    }));
    let r = wx.record();
    close(r.outTemp, 50);
    close(r.windSpeed, 11.18);
    close(r.dayRain, 1);
    close(r.rainRate, 0.1);
    close(r.barometer, 29.92);
    assert.equal(r.outHumidity, 80);

    const metric = new KioskLive.LiveState({ format: 'individual', topic: 'weather' });
    metric.update('weather/usUnits', 'METRIC');
    metric.update('weather/windSpeed', '36');
    metric.update('weather/rain', '2.54');
    r = metric.record();
    close(r.windSpeed, 22.37);
    close(r.rain, 1);
});

test('unit labels win over the unit system, and work without usUnits', () => {
    const state = new KioskLive.LiveState({ format: 'json', topic: 'weather/loop', unitSystem: 'US' });
    state.update('weather/loop', JSON.stringify({ dateTime: 1, outTemp_C: 0, windSpeed_meter_per_second: 10, barometer_mbar: 1000 }));
    const r = state.record();
    close(r.outTemp, 32);
    close(r.windSpeed, 22.37);
    close(r.barometer, 29.53);
});

test('a configured unit system is used when the publisher sends no usUnits', () => {
    const state = new KioskLive.LiveState({ format: 'individual', topic: 'weather', unitSystem: 'METRICWX' });
    state.update('weather/outTemp', '20');
    close(state.record().outTemp, 68);
});

test('a unit label never makes one field look like another', () => {
    assert.deepEqual(KioskLive.splitKey('windSpeed10_mph'), { field: 'windSpeed10', unit: 'mph' });
    assert.deepEqual(KioskLive.splitKey('windSpeed_mph'), { field: 'windSpeed', unit: 'mph' });
    assert.deepEqual(KioskLive.splitKey('rainRate_inch_per_hour'), { field: 'rainRate', unit: 'in/h' });
    assert.deepEqual(KioskLive.splitKey('rain_in'), { field: 'rain', unit: 'in' });
    assert.deepEqual(KioskLive.splitKey('windGustDir'), { field: 'windGustDir', unit: null });
    assert.equal(KioskLive.splitKey('consBatteryVoltage_volt'), null);
});

test('unit systems and times in every form publishers use', () => {
    ['US', 'us', 1, 1.0, '1'].forEach((v) => assert.equal(KioskLive.parseUnitSystem(v), 1));
    ['METRICWX', 17, '17.0'].forEach((v) => assert.equal(KioskLive.parseUnitSystem(v), 17));
    assert.equal(KioskLive.parseUnitSystem('IMPERIAL'), null);
    assert.equal(KioskLive.parseDateTime(1796701114), 1796701114);
    assert.equal(KioskLive.parseDateTime(1796700900.0), 1796700900);
    assert.equal(KioskLive.parseDateTime('1796700900.0'), 1796700900);
    assert.equal(KioskLive.parseDateTime('2026-12-08T01:37:49+00:00'), Date.parse('2026-12-08T01:37:49Z') / 1000);
    assert.equal(KioskLive.parseDateTime('garbage'), null);
});

test('bad payloads are ignored rather than thrown', () => {
    const state = new KioskLive.LiveState({ format: 'json', topic: 'weather/loop' });
    assert.equal(state.update('weather/loop', 'not json'), false);
    assert.equal(state.update('weather/loop', '[1,2,3]'), false);
    assert.equal(state.update('weather/loop', '{"somethingElse": 1}'), false);
    const ind = new KioskLive.LiveState({ format: 'individual', topic: 'weather' });
    assert.equal(ind.update('weather/outTemp', 'None'), true);
    assert.equal(ind.record().outTemp, null);
    assert.equal(ind.update('weather/sub/topic', '1'), false);
    assert.equal(ind.update('elsewhere/outTemp', '1'), false);
});

test('wind tracker: gust is the highest speed or gust in the last 10 minutes', () => {
    const wind = new KioskLive.WindTracker({ windowSeconds: 600 });
    wind.add({ dateTime: 0, windSpeed: 20, windDir: 180 });       // will age out
    wind.add({ dateTime: 300, windSpeed: 9, windGust: 12, windDir: 200 });
    wind.add({ dateTime: 500, windSpeed: 14, windDir: 220 });
    wind.add({ dateTime: 700, windSpeed: 7, windDir: 230 });
    wind.add({ dateTime: 650, windSpeed: 99, windDir: 0 });       // out of order: ignored
    const w = wind.summary();
    assert.equal(w.calm, false);
    assert.equal(w.speed, 7);
    assert.equal(w.dir, 230);
    assert.equal(w.gust, 14);
    close(w.avg, 10);
    assert.deepEqual(w.trail, [200, 220, 230]);
});

test('wind tracker: messages for the same packet update its sample', () => {
    // With one topic per field, dateTime arrives first and the wind fields after.
    const state = new KioskLive.LiveState({ format: 'individual', topic: 'weather' });
    const wind = new KioskLive.WindTracker();
    const send = (topic, payload) => { state.update(topic, payload); wind.add(state.record()); };
    send('weather/usUnits', 'US');
    send('weather/dateTime', '100');
    send('weather/windSpeed', '3');
    send('weather/windDir', '90');
    send('weather/dateTime', '102');   // next packet: speed still 3 from the last one...
    send('weather/windSpeed', '12');   // ...until its own arrives
    send('weather/windDir', '180');
    const w = wind.summary();
    assert.equal(w.speed, 12);
    assert.equal(w.dir, 180);
    assert.deepEqual(w.trail, [90, 180]);
    assert.equal(w.gust, 12);
});

test('stale: judged by the record\'s own time, since retained messages replay', () => {
    const now = 1796701124 * 1000;
    assert.equal(KioskLive.isStale({ dateTime: 1796701124 }, now, 120), false);
    assert.equal(KioskLive.isStale({ dateTime: 1796701124 - 121 }, now, 120), true);
    assert.equal(KioskLive.isStale({}, now, 120), true);
    assert.equal(KioskLive.isStale(null, now, 120), true);
});

test('compass points', () => {
    assert.equal(KioskLive.compassPoint(0), 'N');
    assert.equal(KioskLive.compassPoint(359.99), 'N');
    assert.equal(KioskLive.compassPoint(107), 'ESE');
    assert.equal(KioskLive.compassPoint(225), 'SW');
    assert.equal(KioskLive.compassPoint(-90), 'W');
    assert.equal(KioskLive.compassPoint(null), null);
});
