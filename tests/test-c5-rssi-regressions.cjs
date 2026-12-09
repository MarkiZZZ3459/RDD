'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');

const detectorPath = process.argv[2] || path.join(__dirname, 'c5-live.cjs');
const { LiveDetector } = require(path.resolve(detectorPath));
const noiseFloorDbfs = -62;

function replay(intervalMs, bursts, options = {}) {
    const detector = new LiveDetector(options);
    const events = [];
    for (let time = 0; time <= 3300; time += intervalMs) {
        const burst = bursts.find(({ start, end }) => time >= start && time < end);
        const event = detector.accept({
            deviceElapsedMs: time,
            rssi: burst?.rssi ?? noiseFloorDbfs,
            saturated: 0,
        });
        if (event) events.push(event);
    }
    return events;
}

function assertPass(event, burst) {
    const { start, end, rssi } = burst;
    const center = (start + end) / 2;
    const { deviceElapsedMs: peakMs, detectedDeviceMs: confirmedMs } = event;
    assert.equal(event.peakDbfs, rssi, 'The detector should report the correct peak level');
    assert.ok(Math.abs(peakMs - center) <= 45, `Peak ${peakMs} ms should be within 45 ms of ${center} ms`);
    assert.ok(confirmedMs >= end && confirmedMs <= end + 275,
        `Confirmation ${confirmedMs} ms should follow the signal drop by at most 275 ms`);
}

for (const intervalMs of [13, 16, 25]) {
    test(`one pass across a 90 ms RSSI dip (samples every ${intervalMs} ms)`, () => {
        const firstPeak = { start: 1200, end: 1550, rssi: -26 };
        const secondPeak = { start: 1640, end: 1900, rssi: -18 };
        const events = replay(intervalMs, [firstPeak, secondPeak], { minIntervalMs: 500 });
        assert.equal(events.length, 1);
        assertPass(events[0], secondPeak);
    });

    test(`two distinct passes about one second apart (samples every ${intervalMs} ms)`, () => {
        const first = { start: 1200, end: 1560, rssi: -20 };
        const second = { start: 2200, end: 2460, rssi: -18 };
        const events = replay(intervalMs, [first, second], { minIntervalMs: 800 });
        assert.equal(events.length, 2);
        assertPass(events[0], first);
        assertPass(events[1], second);
    });

    test(`ignore a 40 ms spike and still count the fast pass (samples every ${intervalMs} ms)`, () => {
        const spike = { start: 1200, end: 1240, rssi: -16 };
        const pass = { start: 2000, end: 2200, rssi: -22 };
        const events = replay(intervalMs, [spike, pass]);
        assert.equal(events.length, 1);
        assertPass(events[0], pass);
    });
}
