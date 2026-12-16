// Live readings over MQTT for the kiosk: turn whatever a WeeWX MQTT publisher
// sends into one normalized record, in the units the page shows (US).
//
// Handles the two payload shapes WeeWX publishers use:
//   - json:       one JSON object per packet on one topic (weewx-mqtt/publish,
//                 matthewwall/weewx-mqtt), field names with or without unit
//                 labels (outTemp or outTemp_F)
//   - individual: one topic per field under a prefix (felddy/weewx-home-assistant,
//                 or weewx-mqtt/publish with type = individual)
//
// No DOM or network code here, so it can be tested in Node:
//   node --test dev/tests/*.test.js
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.KioskLive = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // WeeWX unit systems, by name and by number.
    var US = 1, METRIC = 16, METRICWX = 17;
    var UNIT_SYSTEM_NAMES = { US: US, METRIC: METRIC, METRICWX: METRICWX };

    // The fields the kiosk uses, by what kind of unit each one has.
    var GROUPS = {
        temperature: ['outTemp', 'appTemp', 'dewpoint', 'windchill', 'heatindex', 'inTemp', 'extraTemp1'],
        speed: ['windSpeed', 'windSpeed10', 'windGust'],
        pressure: ['barometer', 'pressure', 'altimeter'],
        rain: ['rain', 'dayRain', 'stormRain'],
        rainRate: ['rainRate'],
        none: ['dateTime', 'usUnits', 'windDir', 'windGustDir', 'outHumidity', 'inHumidity', 'extraHumid1', 'UV', 'radiation']
    };
    var FIELD_GROUP = {};
    Object.keys(GROUPS).forEach(function (group) {
        GROUPS[group].forEach(function (field) { FIELD_GROUP[field] = group; });
    });
    var FIELD_NAMES = Object.keys(FIELD_GROUP);

    // The unit each group arrives in, per unit system (WeeWX's standard groups).
    var SYSTEM_UNITS = {};
    SYSTEM_UNITS[US] = { temperature: 'F', speed: 'mph', pressure: 'inHg', rain: 'in', rainRate: 'in/h' };
    SYSTEM_UNITS[METRIC] = { temperature: 'C', speed: 'km/h', pressure: 'mbar', rain: 'cm', rainRate: 'cm/h' };
    SYSTEM_UNITS[METRICWX] = { temperature: 'C', speed: 'm/s', pressure: 'mbar', rain: 'mm', rainRate: 'mm/h' };

    // Unit labels publishers append to field names, mapped to the units above.
    // Covers WeeWX unit names (degree_F) and the short forms publishers use (F, mph).
    var LABEL_UNITS = {
        F: 'F', degree_F: 'F', C: 'C', degree_C: 'C',
        mph: 'mph', mile_per_hour: 'mph',
        kph: 'km/h', km_per_hour: 'km/h',
        mps: 'm/s', meter_per_second: 'm/s',
        knot: 'knot',
        inHg: 'inHg', mbar: 'mbar', hPa: 'mbar', mmHg: 'mmHg', kPa: 'kPa',
        'in': 'in', inch: 'in', mm: 'mm', cm: 'cm',
        inch_per_hour: 'in/h', in_per_hour: 'in/h',
        mm_per_hour: 'mm/h', cm_per_hour: 'cm/h'
    };

    // Convert a value from a unit to the US unit of its group.
    var TO_US = {
        F: function (v) { return v; },
        C: function (v) { return v * 9 / 5 + 32; },
        mph: function (v) { return v; },
        'km/h': function (v) { return v / 1.609344; },
        'm/s': function (v) { return v * 2.2369362920544; },
        knot: function (v) { return v * 1.150779448; },
        inHg: function (v) { return v; },
        mbar: function (v) { return v * 0.0295299830714; },
        mmHg: function (v) { return v / 25.4; },
        kPa: function (v) { return v * 0.295299830714; },
        'in': function (v) { return v; },
        mm: function (v) { return v / 25.4; },
        cm: function (v) { return v / 2.54; },
        'in/h': function (v) { return v; },
        'mm/h': function (v) { return v / 25.4; },
        'cm/h': function (v) { return v / 2.54; }
    };

    // "US", "METRICWX", 1, 17, "1", 1.0 -> 1, 17, ...; anything else -> null.
    function parseUnitSystem(value) {
        if (value === null || value === undefined) {
            return null;
        }
        if (typeof value === 'string') {
            var upper = value.trim().toUpperCase();
            if (UNIT_SYSTEM_NAMES.hasOwnProperty(upper)) {
                return UNIT_SYSTEM_NAMES[upper];
            }
            value = Number(value);
        }
        var n = Math.round(Number(value));
        return (n === US || n === METRIC || n === METRICWX) ? n : null;
    }

    // Epoch seconds, ISO 8601 string, or numeric string -> epoch seconds (or null).
    function parseDateTime(value) {
        if (value === null || value === undefined || value === '') {
            return null;
        }
        if (typeof value === 'number') {
            return Number.isFinite(value) ? Math.round(value) : null;
        }
        var s = String(value).trim();
        if (/^-?\d+(\.\d+)?$/.test(s)) {
            return Math.round(Number(s));
        }
        var ms = Date.parse(s);
        return Number.isNaN(ms) ? null : Math.round(ms / 1000);
    }

    function parseNumber(value) {
        if (value === null || value === undefined || value === '' || value === 'None') {
            return null;
        }
        var n = Number(value);
        return Number.isFinite(n) ? n : null;
    }

    // "outTemp_F" -> {field: "outTemp", unit: "F"}; "windDir" -> {field: "windDir", unit: null};
    // a field the kiosk doesn't use -> null. A label always follows an underscore,
    // so windSpeed10_mph can't be mistaken for windSpeed, or rainRate_inch_per_hour
    // for rain.
    function splitKey(key) {
        if (FIELD_GROUP.hasOwnProperty(key)) {
            return { field: key, unit: null };
        }
        for (var i = 0; i < FIELD_NAMES.length; i++) {
            var field = FIELD_NAMES[i];
            if (key.indexOf(field + '_') === 0) {
                var label = key.slice(field.length + 1);
                return { field: field, unit: LABEL_UNITS.hasOwnProperty(label) ? LABEL_UNITS[label] : null };
            }
        }
        return null;
    }

    // Turn one MQTT message into the fields it carries.
    //   options.format: 'json' or 'individual'
    //   options.topic:  the json topic, or the prefix for individual topics
    // Returns {fields: {name: {value, unit}}, unitSystem, packet} or null when the
    // message isn't one the kiosk reads. packet is true when the message is a
    // complete packet (json), so fields it lacks are known to be absent.
    function parseMessage(topic, payload, options) {
        var format = options.format || 'json';
        var configured = String(options.topic || 'weather/loop').replace(/\/+$/, '');
        var text = (typeof payload === 'string') ? payload : String(payload);
        var raw = {};

        if (format === 'json') {
            if (topic !== configured) {
                return null;
            }
            try {
                raw = JSON.parse(text);
            } catch (e) {
                return null;
            }
            if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
                return null;
            }
        } else if (format === 'individual') {
            if (topic.indexOf(configured + '/') !== 0) {
                return null;
            }
            var key = topic.slice(configured.length + 1);
            if (key.indexOf('/') !== -1) {
                return null;
            }
            raw[key] = text;
        } else {
            return null;
        }

        var result = { fields: {}, unitSystem: null, packet: format === 'json' };
        Object.keys(raw).forEach(function (key) {
            var split = splitKey(key);
            if (!split) {
                return;
            }
            var value;
            if (split.field === 'dateTime') {
                value = parseDateTime(raw[key]);
            } else if (split.field === 'usUnits') {
                result.unitSystem = parseUnitSystem(raw[key]);
                return;
            } else {
                value = parseNumber(raw[key]);
            }
            result.fields[split.field] = { value: value, unit: split.unit };
        });
        if (!Object.keys(result.fields).length && result.unitSystem === null) {
            return null;
        }
        return result;
    }

    // Convert a field's value to the US unit for its group.
    // unit is the label on the key, if there was one; otherwise unitSystem decides.
    function toUS(field, value, unit, unitSystem) {
        if (value === null || value === undefined) {
            return null;
        }
        var group = FIELD_GROUP[field];
        if (!group || group === 'none') {
            return value;
        }
        var from = unit || (SYSTEM_UNITS[unitSystem] || SYSTEM_UNITS[US])[group];
        var convert = TO_US[from];
        return convert ? convert(value) : null;
    }

    // Latest value of each field, merged from messages as they arrive.
    // options: {format, topic, unitSystem (fallback when usUnits isn't published)}
    function LiveState(options) {
        this.options = options || {};
        this.unitSystem = parseUnitSystem(this.options.unitSystem);
        this.fields = {};
    }

    // Feed one message. Returns true when it carried something the kiosk uses.
    LiveState.prototype.update = function (topic, payload) {
        var parsed = parseMessage(topic, payload, this.options);
        if (!parsed) {
            return false;
        }
        if (parsed.unitSystem !== null) {
            this.unitSystem = parsed.unitSystem;
        }
        if (parsed.packet) {
            // A complete packet: fields it doesn't carry have no current value.
            // That is how a publisher says "no wind direction" when it's calm.
            this.fields = {};
        }
        var self = this;
        Object.keys(parsed.fields).forEach(function (field) {
            self.fields[field] = parsed.fields[field];
        });
        return true;
    };

    // The current record, every value in US units (F, mph, inHg, in, in/h).
    LiveState.prototype.record = function () {
        var out = { usUnits: US };
        var system = this.unitSystem || US;
        var self = this;
        Object.keys(this.fields).forEach(function (field) {
            var f = self.fields[field];
            out[field] = toUS(field, f.value, f.unit, system);
        });
        return out;
    };

    // Below this (mph), wind displays as 0, so treat it as calm.
    var CALM_MPH = 0.5;

    // Wind over the last few minutes: calm, gust, and a trail of recent directions.
    // Feed it every record; times are epoch seconds.
    function WindTracker(options) {
        options = options || {};
        this.windowSeconds = options.windowSeconds || 600;
        this.samples = [];
    }

    WindTracker.prototype.add = function (record) {
        var t = record.dateTime;
        if (t === null || t === undefined) {
            return;
        }
        var last = this.samples[this.samples.length - 1];
        if (last && t < last.t) {
            return; // out of order (a replayed retained message, say)
        }
        if (last && t === last.t) {
            // Same packet again. With one topic per field, a packet arrives as
            // many messages after its dateTime, so keep the latest values.
            this.samples.pop();
        }
        var speed = record.windSpeed;
        var calm = !(typeof speed === 'number' && speed >= CALM_MPH);
        this.samples.push({
            t: t,
            speed: (typeof speed === 'number') ? speed : null,
            gust: (typeof record.windGust === 'number') ? record.windGust : null,
            // A direction only means something when the wind is blowing. When it's
            // calm, publishers either leave it out or leave an old retained value
            // standing, so ignore whatever arrived.
            dir: (!calm && typeof record.windDir === 'number') ? record.windDir : null
        });
        var cutoff = t - this.windowSeconds;
        while (this.samples.length && this.samples[0].t < cutoff) {
            this.samples.shift();
        }
    };

    // {calm, speed, dir, gust, avg, trail}: speed and dir are the latest sample;
    // gust is the highest speed or gust in the window; avg is the mean speed;
    // trail is the directions seen in the window, oldest first.
    WindTracker.prototype.summary = function () {
        var latest = this.samples[this.samples.length - 1];
        if (!latest) {
            return null;
        }
        var gust = null, total = 0, count = 0, trail = [];
        this.samples.forEach(function (s) {
            [s.speed, s.gust].forEach(function (v) {
                if (typeof v === 'number' && (gust === null || v > gust)) {
                    gust = v;
                }
            });
            if (typeof s.speed === 'number') {
                total += s.speed;
                count++;
            }
            if (s.dir !== null) {
                trail.push(s.dir);
            }
        });
        var calm = !(typeof latest.speed === 'number' && latest.speed >= CALM_MPH);
        return {
            calm: calm,
            speed: latest.speed,
            dir: calm ? null : latest.dir,
            gust: gust,
            avg: count ? total / count : null,
            trail: trail
        };
    };

    // True when the record is older than staleSeconds, or has no time at all.
    // A retained message keeps being replayed after its publisher stops, so the
    // record's own time is the only reliable sign that data is current.
    function isStale(record, nowMs, staleSeconds) {
        if (!record || typeof record.dateTime !== 'number') {
            return true;
        }
        return (nowMs / 1000) - record.dateTime > (staleSeconds || 120);
    }

    // 0-359 degrees -> 16-point compass name.
    var COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    function compassPoint(degrees) {
        if (typeof degrees !== 'number' || !Number.isFinite(degrees)) {
            return null;
        }
        var i = Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16;
        return COMPASS[i];
    }

    return {
        US: US,
        METRIC: METRIC,
        METRICWX: METRICWX,
        CALM_MPH: CALM_MPH,
        parseUnitSystem: parseUnitSystem,
        parseDateTime: parseDateTime,
        parseMessage: parseMessage,
        splitKey: splitKey,
        toUS: toUS,
        LiveState: LiveState,
        WindTracker: WindTracker,
        isStale: isStale,
        compassPoint: compassPoint
    };
}));
