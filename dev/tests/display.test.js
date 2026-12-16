// Tests for the compass math in skins/kiosk/js/display.js. Run from the repo root:
//   node --test dev/tests/*.test.js
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../../skins/kiosk/js/display.js');
const { directionRange, turnTo } = globalThis.KioskDisplay;

test('directionRange: none gives null', () => {
    assert.equal(directionRange([]), null);
    assert.equal(directionRange([null, undefined, NaN]), null);
});

test('directionRange: one direction, or the same one repeated, is a point', () => {
    assert.deepEqual(directionRange([160]), { start: 160, span: 0 });
    assert.deepEqual(directionRange([160, 160, 160]), { start: 160, span: 0 });
});

test('directionRange: a simple spread', () => {
    assert.deepEqual(directionRange([270, 300, 315, 290]), { start: 270, span: 45 });
});

test('directionRange: a spread across north takes the short way round', () => {
    assert.deepEqual(directionRange([350, 10, 0, 340]), { start: 340, span: 30 });
});

test('directionRange: angles outside 0-360 are normalised', () => {
    assert.deepEqual(directionRange([-10, 370]), { start: 350, span: 20 });
});

test('directionRange: winds from all round cover most of the ring', () => {
    const r = directionRange([0, 90, 180, 270]);
    assert.equal(r.span, 270);
});

test('turnTo: first angle is taken as given', () => {
    assert.equal(turnTo(null, 200), 200);
});

test('turnTo: turns the short way round, across north both ways', () => {
    assert.equal(turnTo(350, 10), 370);
    assert.equal(turnTo(10, 350), -10);
    assert.equal(turnTo(370, 20), 380);
    assert.equal(turnTo(100, 120), 120);
});

test('turnTo: exactly opposite turns one way, not a full circle', () => {
    assert.equal(Math.abs(turnTo(0, 180)), 180);
});
