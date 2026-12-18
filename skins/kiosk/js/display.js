// Everything the kiosk shows on screen: values in [data-field] elements, the
// wind compass and the 24-hour temperature graph.
//
// Two sources feed it, both using WeeWX field names (outTemp, windSpeed, ...):
//   charts.js  the JSON report, every 5 minutes
//   live.js    MQTT packets as they arrive, when mqtt_url is set
//
// Markup: <span data-field="outTemp" data-decimals="0">--</span> shows outTemp
// with 0 decimals. data-suffix is appended when there's a value. Several
// elements can show the same field.
(function (root) {
    'use strict';

    var SVG = 'http://www.w3.org/2000/svg';

    function isNum(v) {
        return typeof v === 'number' && Number.isFinite(v);
    }

    function svg(tag, attrs, parent) {
        var el = document.createElementNS(SVG, tag);
        Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
        if (parent) {
            parent.appendChild(el);
        }
        return el;
    }

    // ---- values -------------------------------------------------------------

    // values: {field: number|null}. A field that's present but null shows "--";
    // a field that's absent leaves the element as it is (a live packet that
    // doesn't carry it shouldn't wipe what the report put there).
    var shown = {};  // the last value of each field, for get()

    function update(values) {
        Object.keys(values).forEach(function (k) { shown[k] = values[k]; });
        var nodes = document.querySelectorAll('[data-field]');
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            var field = el.getAttribute('data-field');
            if (!Object.prototype.hasOwnProperty.call(values, field)) {
                continue;
            }
            var v = values[field];
            if (field === 'dateTime') {
                el.textContent = isNum(v) ? new Date(v * 1000).toLocaleString() : '--';
                continue;
            }
            if (el.hasAttribute('data-time')) {
                el.textContent = isNum(v) ? new Date(v * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '--';
                continue;
            }
            if (el.hasAttribute('data-steady-below') && isNum(v) &&
                    Math.abs(v) < Number(el.getAttribute('data-steady-below'))) {
                el.textContent = 'steady';
                continue;
            }
            var decimals = Number(el.getAttribute('data-decimals') || 0);
            var sign = (el.hasAttribute('data-signed') && isNum(v) && v > 0) ? '+' : '';
            el.textContent = isNum(v) ? sign + v.toFixed(decimals) + (el.getAttribute('data-suffix') || '') : '--';
        }
        // Elements shown only when a field has (or lacks) a positive value:
        // data-show-if="rainRate" / data-hide-if="dayRain".
        toggle('[data-show-if]', 'data-show-if', values, true);
        toggle('[data-hide-if]', 'data-hide-if', values, false);
    }

    function toggle(selector, attr, values, showWhenPositive) {
        var nodes = document.querySelectorAll(selector);
        for (var i = 0; i < nodes.length; i++) {
            var field = nodes[i].getAttribute(attr);
            if (!Object.prototype.hasOwnProperty.call(values, field)) {
                continue;
            }
            var positive = isNum(values[field]) && values[field] > 0;
            nodes[i].classList.toggle('d-none', positive !== showWhenPositive);
        }
    }

    // ---- compass ------------------------------------------------------------

    var COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    function compassPoint(deg) {
        return isNum(deg) ? COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16] : null;
    }

    // Point on the dial: degrees clockwise from north, radius from the centre.
    function polar(deg, r) {
        var a = (deg - 90) * Math.PI / 180;
        return [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
    }

    function norm(deg) {
        return ((deg % 360) + 360) % 360;
    }

    // The smallest arc that covers every direction given: {start, span} in
    // degrees, clockwise from start. One direction (or several the same) gives
    // span 0. null when there are none.
    function directionRange(dirs) {
        var a = (dirs || []).filter(isNum).map(norm).sort(function (x, y) { return x - y; });
        if (!a.length) {
            return null;
        }
        // The arc is everything except the biggest gap between neighbours.
        var gap = -1, start = a[0];
        for (var i = 0; i < a.length; i++) {
            var next = i + 1 < a.length ? a[i + 1] : a[0] + 360;
            if (next - a[i] > gap) {
                gap = next - a[i];
                start = norm(next);
            }
        }
        return { start: start, span: 360 - gap };
    }

    // The angle to rotate to so the turn takes the short way round (350 -> 10
    // turns 20 degrees, not 340). Angles keep growing past 360; that's fine.
    function turnTo(from, to) {
        if (!isNum(from)) {
            return to;
        }
        return from + (((to - from) % 360) + 540) % 360 - 180;
    }

    var RING_R = 88;
    var RING_C = 2 * Math.PI * RING_R;
    var ARC_MIN = 12;   // degrees: the narrowest arc drawn, so steady wind still shows one

    // The dial is built once; after that only the pointer and arc turn (CSS
    // transitions do the smooth part) and the text changes.
    function buildCompass(host) {
        var s = svg('svg', { viewBox: '0 0 200 200', class: 'compass-svg', role: 'img' }, host);
        svg('circle', { cx: 100, cy: 100, r: RING_R, class: 'compass-face' }, s);
        svg('circle', { cx: 100, cy: 100, r: RING_R, class: 'compass-ring' }, s);
        for (var d = 0; d < 360; d += 30) {
            var major = d % 90 === 0;
            var a = polar(d, RING_R), b = polar(d, major ? 78 : 83);
            svg('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: major ? 'compass-tick' : 'compass-tick-minor' }, s);
        }
        [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(function (p) {
            var at = polar(p[1], 68);
            svg('text', { x: at[0], y: at[1] + 4, class: p[0] === 'N' ? 'compass-north' : 'compass-point' }, s).textContent = p[0];
        });
        // Arc: a dash on a circle over the ring. A circle's dash starts at
        // 3 o'clock, so it's turned by (start - 90).
        var arc = svg('circle', { cx: 100, cy: 100, r: RING_R, class: 'compass-arc compass-off' }, s);
        // Pointer: a pip on the ring with a small arrow pointing in, drawn at
        // north and turned to the wind's direction.
        var pointer = svg('g', { class: 'compass-pointer compass-off' }, s);
        svg('circle', { cx: 100, cy: 100 - RING_R, r: 8, class: 'compass-pip' }, pointer);
        svg('polygon', { points: '100,36 106,22 94,22', class: 'compass-pip' }, pointer);
        var speed = svg('text', { x: 100, y: 104, class: 'compass-speed' }, s);
        var sub = svg('text', { x: 100, y: 129, class: 'compass-sub' }, s);
        var gust = svg('text', { x: 100, y: 149, class: 'compass-gust' }, s);
        return { svg: s, arc: arc, pointer: pointer, speed: speed, sub: sub, gust: gust, pointerAt: null, arcAt: null };
    }

    var dial = null;

    // wind: {calm, speed, dir, gust, trail: [deg, ...]} in mph and degrees.
    // dir is where the wind comes from; the pip sits on that side of the dial
    // and its arrow points inward, the way the wind blows. The arc spans the
    // directions in trail (the last few minutes, from live MQTT).
    function setWind(wind) {
        var host = document.getElementById('compass');
        if (!host) {
            return;
        }
        if (!dial || dial.svg.parentNode !== host) {
            while (host.firstChild) {
                host.removeChild(host.firstChild);
            }
            dial = buildCompass(host);
        }
        wind = wind || {};
        var hasWind = isNum(wind.speed);
        var showDir = hasWind && !wind.calm && isNum(wind.dir);

        dial.pointer.classList.toggle('compass-off', !showDir);
        if (showDir) {
            dial.pointerAt = turnTo(dial.pointerAt, norm(wind.dir));
            dial.pointer.style.transform = 'rotate(' + dial.pointerAt + 'deg)';
        }

        var range = showDir ? directionRange((wind.trail || []).concat([wind.dir])) : null;
        var showArc = !!range && (wind.trail || []).length > 0;
        dial.arc.classList.toggle('compass-off', !showArc);
        if (showArc) {
            var span = Math.max(range.span, ARC_MIN);
            var start = range.start - (span - range.span) / 2;
            dial.arcAt = turnTo(dial.arcAt, norm(start));
            dial.arc.style.transform = 'rotate(' + (dial.arcAt - 90) + 'deg)';
            dial.arc.style.strokeDasharray = (span / 360 * RING_C).toFixed(1) + ' ' + RING_C.toFixed(1);
            dial.arc.setAttribute('data-span', String(Math.round(range.span)));
        }

        var big = !hasWind ? '--' : (wind.calm ? 'Calm' : String(Math.round(wind.speed)));
        dial.speed.textContent = big;
        dial.speed.setAttribute('y', wind.calm ? 110 : 104);
        dial.speed.classList.toggle('compass-calm', !!wind.calm);

        // "mph · SSE", with the direction picked out, and "gust 13" below.
        var parts = [];
        if (hasWind && !wind.calm) {
            parts.push(['mph']);
            var point = compassPoint(wind.dir);
            if (point) {
                parts.push([point, 'compass-dir']);
            }
        }
        dial.gust.textContent = isNum(wind.gust) && wind.gust >= 0.5 ? 'gust ' + Math.round(wind.gust) : '';
        var sub = dial.sub;
        while (sub.firstChild) {
            sub.removeChild(sub.firstChild);
        }
        parts.forEach(function (p, i) {
            if (i) {
                sub.appendChild(document.createTextNode(' · '));
            }
            svg('tspan', p[1] ? { class: p[1] } : {}, sub).textContent = p[0];
        });

        dial.svg.setAttribute('aria-label', wind.calm ? 'Wind calm' :
            hasWind ? 'Wind ' + Math.round(wind.speed) + ' mph from ' + (compassPoint(wind.dir) || 'unknown') : 'Wind unknown');
    }

    // ---- the day's trend ----------------------------------------------------
    // Drawn into every .temp-graph element (behind the first two slides): the
    // temperature, plus wind chill or heat index when either differs enough
    // from it to matter. No numbers, just the shape and a dot for now.

    var series = [];     // [{t, v, wc, hi}] from the report
    var livePoint = null;

    // Show the wind chill or heat index line when it differs from the
    // temperature by at least this much (F) somewhere in the 24 hours.
    var FEELS_MIN_DIFF = 3;

    // rows: curves.json last24 ([{datetime, temp, windchill, heat_index}, ...]).
    function setTemperatureSeries(rows) {
        series = (rows || []).filter(function (r) {
            return r && isNum(r.datetime) && isNum(r.temp);
        }).map(function (r) {
            return { t: r.datetime, v: r.temp, wc: r.windchill, hi: r.heat_index };
        });
        drawGraphs();
        return series.length > 1;
    }

    // The latest reading (live or from the report): the dot at the right end.
    function setCurrentTemperature(t, v) {
        livePoint = (isNum(t) && isNum(v)) ? { t: t, v: v } : null;
        drawGraphs();
    }

    // Which second line to draw: 'windchill', 'heatindex' or null.
    function feelsSeries() {
        var wc = 0, hi = 0;
        series.forEach(function (p) {
            if (isNum(p.wc)) { wc = Math.max(wc, p.v - p.wc); }
            if (isNum(p.hi)) { hi = Math.max(hi, p.hi - p.v); }
        });
        if (Math.max(wc, hi) < FEELS_MIN_DIFF) {
            return null;
        }
        return wc >= hi ? 'windchill' : 'heatindex';
    }

    // Smooth curve through the points: cardinal spline as cubic Beziers,
    // clamped so it never overshoots between two neighbours.
    function smoothPath(pts) {
        if (pts.length < 2) {
            return '';
        }
        var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
        for (var i = 0; i < pts.length - 1; i++) {
            var p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
            var lo = Math.min(p1[1], p2[1]), hi = Math.max(p1[1], p2[1]);
            var c1y = Math.min(hi, Math.max(lo, p1[1] + (p2[1] - p0[1]) / 6));
            var c2y = Math.min(hi, Math.max(lo, p2[1] - (p3[1] - p1[1]) / 6));
            var c1x = p1[0] + (p2[0] - p0[0]) / 6, c2x = p2[0] - (p3[0] - p1[0]) / 6;
            d += ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1) +
                ' ' + p2[0].toFixed(1) + ',' + p2[1].toFixed(1);
        }
        return d;
    }

    function drawGraphs() {
        var hosts = document.querySelectorAll('.temp-graph');
        for (var i = 0; i < hosts.length; i++) {
            drawGraph(hosts[i]);
        }
    }

    function drawGraph(host) {
        while (host.firstChild) {
            host.removeChild(host.firstChild);
        }
        var pts = series.slice();
        if (livePoint && (!pts.length || livePoint.t > pts[pts.length - 1].t)) {
            pts.push(livePoint);
        }
        if (pts.length < 2) {
            return;
        }
        var feels = feelsSeries();
        var feelsKey = feels === 'windchill' ? 'wc' : 'hi';
        var feelsPts = feels ? series.filter(function (p) { return isNum(p[feelsKey]); }) : [];

        // One scale for both lines, at least 10 degrees tall, so a small change
        // looks small and a flat day stays flat instead of filling the height.
        var vals = pts.map(function (p) { return p.v; })
            .concat(feelsPts.map(function (p) { return p[feelsKey]; }));
        var vmin = Math.min.apply(null, vals), vmax = Math.max.apply(null, vals);
        var span = Math.max(vmax - vmin, 10), mid = (vmax + vmin) / 2;
        var W = 1000, H = 300, top = 20, bottom = 30;
        var t0 = pts[0].t, t1 = pts[pts.length - 1].t;
        var x = function (t) { return (t1 === t0) ? W : (t - t0) / (t1 - t0) * (W - 12); };
        var y = function (v) { return top + (1 - ((v - (mid - span / 2)) / span)) * (H - top - bottom); };

        var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', class: 'graph-svg' }, host);
        var xy = pts.map(function (p) { return [x(p.t), y(p.v)]; });
        var line = smoothPath(xy);
        svg('path', { d: line + ' L' + xy[xy.length - 1][0].toFixed(1) + ',' + H + ' L0,' + H + ' Z', class: 'graph-area' }, s);

        var overlay = document.createElement('div');
        overlay.className = 'graph-overlay';
        host.appendChild(overlay);

        if (feelsPts.length > 1) {
            var fxy = feelsPts.map(function (p) { return [x(p.t), y(p[feelsKey])]; });
            var feelsLine = smoothPath(fxy);
            svg('path', {
                d: feelsLine + ' L' + fxy[fxy.length - 1][0].toFixed(1) + ',' + H +
                    ' L' + fxy[0][0].toFixed(1) + ',' + H + ' Z',
                class: 'graph-area-feels ' + feels
            }, s);
            svg('path', { d: smoothPath(fxy), class: 'graph-line-feels ' + feels, 'vector-effect': 'non-scaling-stroke' }, s);
            // A small legend (a word, not a number), so the second line isn't a mystery.
            var label = document.createElement('span');
            label.className = 'graph-series-label ' + feels;
            label.textContent = feels === 'windchill' ? 'wind chill' : 'heat index';
            overlay.appendChild(label);
        }
        svg('path', { d: line, class: 'graph-line', 'vector-effect': 'non-scaling-stroke' }, s);

        var end = document.createElement('span');
        end.className = 'graph-dot';
        end.style.left = (xy[xy.length - 1][0] / W * 100) + '%';
        end.style.top = (xy[xy.length - 1][1] / H * 100) + '%';
        overlay.appendChild(end);
    }

    root.KioskDisplay = {
        update: update,
        get: function (field) { return shown[field]; },
        setWind: setWind,
        setTemperatureSeries: setTemperatureSeries,
        setCurrentTemperature: setCurrentTemperature,
        compassPoint: compassPoint,
        directionRange: directionRange,
        turnTo: turnTo
    };
}(typeof window !== 'undefined' ? window : globalThis));
