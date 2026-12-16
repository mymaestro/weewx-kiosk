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

    // wind: {calm, speed, dir, gust, trail: [deg, ...]} in mph and degrees.
    // dir is where the wind comes from; the arrow sits on that side of the dial
    // and points inward, the way the wind blows.
    function setWind(wind) {
        var host = document.getElementById('compass');
        if (!host) {
            return;
        }
        var s = host.querySelector('svg');
        if (!s) {
            s = svg('svg', { viewBox: '0 0 200 200', class: 'compass-svg', role: 'img' }, host);
        }
        while (s.firstChild) {
            s.removeChild(s.firstChild);
        }
        wind = wind || {};
        var hasWind = isNum(wind.speed);

        svg('circle', { cx: 100, cy: 100, r: 88, class: 'compass-ring' }, s);
        [0, 90, 180, 270].forEach(function (d) {
            var a = polar(d, 88), b = polar(d, 78);
            svg('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'compass-tick' }, s);
        });
        var n = polar(0, 66);
        svg('text', { x: n[0], y: n[1] + 4, class: 'compass-north' }, s).textContent = 'N';

        if (hasWind && !wind.calm && isNum(wind.dir)) {
            // Trail: short marks just outside the ring where the wind came from
            // in the last few minutes, faint, so variability shows at a glance.
            (wind.trail || []).forEach(function (d) {
                var a = polar(d, 92), b = polar(d, 99);
                svg('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'compass-trail' }, s);
            });
            // Arrow: on the ring at the wind's direction, pointing in.
            var tip = polar(wind.dir, 58), l = polar(wind.dir - 9, 82), r = polar(wind.dir + 9, 82);
            svg('polygon', { points: [tip, l, r].map(function (p) { return p.join(','); }).join(' '), class: 'compass-arrow' }, s);
        }

        var big = !hasWind ? '--' : (wind.calm ? 'Calm' : String(Math.round(wind.speed)));
        svg('text', { x: 100, y: wind.calm ? 108 : 112, class: 'compass-speed' + (wind.calm ? ' compass-calm' : '') }, s).textContent = big;

        var parts = [];
        if (hasWind && !wind.calm) {
            parts.push('mph');
            var point = compassPoint(wind.dir);
            if (point) {
                parts.push(point);
            }
        }
        if (isNum(wind.gust) && wind.gust >= 0.5) {
            parts.push('gust ' + Math.round(wind.gust));
        }
        svg('text', { x: 100, y: 134, class: 'compass-sub' }, s).textContent = parts.join(' · ');

        s.setAttribute('aria-label', wind.calm ? 'Wind calm' :
            hasWind ? 'Wind ' + Math.round(wind.speed) + ' mph from ' + (compassPoint(wind.dir) || 'unknown') : 'Wind unknown');
    }

    // ---- 24-hour temperature graph -----------------------------------------

    var series = [];    // [{t, v}] from the report
    var livePoint = null;

    // rows: curves.json last24 ([{datetime, temp}, ...]).
    function setTemperatureSeries(rows) {
        series = (rows || []).filter(function (r) {
            return r && isNum(r.datetime) && isNum(r.temp);
        }).map(function (r) { return { t: r.datetime, v: r.temp }; });
        drawGraph();
        return series.length > 1;
    }

    // The latest reading (live or from the report): the dot at the right end.
    function setCurrentTemperature(t, v) {
        livePoint = (isNum(t) && isNum(v)) ? { t: t, v: v } : null;
        drawGraph();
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

    function drawGraph() {
        var host = document.getElementById('tempGraph');
        if (!host) {
            return;
        }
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
        // Room above for the high label and below for the low label.
        var W = 1000, H = 300, top = 60, bottom = 60;
        var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', class: 'graph-svg', role: 'img' }, host);
        var t0 = pts[0].t, t1 = pts[pts.length - 1].t;
        var vals = pts.map(function (p) { return p.v; });
        var vmin = Math.min.apply(null, vals), vmax = Math.max.apply(null, vals);
        // At least 10 degrees tall, so a small change looks small and a flat day
        // stays flat instead of filling the height.
        var span = Math.max(vmax - vmin, 10);
        var mid = (vmax + vmin) / 2;
        var x = function (t) { return (t1 === t0) ? W : (t - t0) / (t1 - t0) * (W - 12); };
        var y = function (v) { return top + (1 - ((v - (mid - span / 2)) / span)) * (H - top - bottom); };
        var xy = pts.map(function (p) { return [x(p.t), y(p.v)]; });

        var line = smoothPath(xy);
        svg('path', { d: line + ' L' + xy[xy.length - 1][0].toFixed(1) + ',' + H + ' L0,' + H + ' Z', class: 'graph-area' }, s);
        svg('path', { d: line, class: 'graph-line', 'vector-effect': 'non-scaling-stroke' }, s);

        // High and low labels, at their points. The text lives in a separate,
        // unstretched overlay so it isn't distorted by preserveAspectRatio=none.
        var iMax = vals.indexOf(vmax), iMin = vals.indexOf(vmin);
        var overlay = document.createElement('div');
        overlay.className = 'graph-overlay';
        host.appendChild(overlay);
        function label(i, cls, text) {
            var el = document.createElement('span');
            el.className = 'graph-label ' + cls;
            el.textContent = text;
            el.style.left = Math.min(Math.max(xy[i][0] / W * 100, 4), 94) + '%';
            el.style.top = (xy[i][1] / H * 100) + '%';
            overlay.appendChild(el);
        }
        label(iMax, 'graph-high', Math.round(vmax) + '°');
        if (iMin !== iMax) {
            label(iMin, 'graph-low', Math.round(vmin) + '°');
        }
        var end = document.createElement('span');
        end.className = 'graph-dot';
        end.style.left = (xy[xy.length - 1][0] / W * 100) + '%';
        end.style.top = (xy[xy.length - 1][1] / H * 100) + '%';
        overlay.appendChild(end);

        s.setAttribute('aria-label', 'Last 24 hours: high ' + Math.round(vmax) + ', low ' + Math.round(vmin));
    }

    root.KioskDisplay = {
        update: update,
        get: function (field) { return shown[field]; },
        setWind: setWind,
        setTemperatureSeries: setTemperatureSeries,
        setCurrentTemperature: setCurrentTemperature,
        compassPoint: compassPoint
    };
}(window));
