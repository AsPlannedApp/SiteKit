import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDocument } from '../src/core/html-shell.js';
import { MIN_LAYOUT_WIDTH, fitViewport } from '../src/core/viewport-fit.js';

const DEVICE_WIDTH = 'width=device-width, initial-scale=1';

// A phone of this size and orientation; returns the viewport it ends up with.
function viewportOn({ width, height, outerWidth = 0, landscape = false }) {
    const meta = { content: DEVICE_WIDTH, getAttribute: () => meta.content, setAttribute: (_name, value) => { meta.content = value; } };
    globalThis.document = { querySelector: () => meta };
    globalThis.window = { screen: { width, height }, outerWidth, matchMedia: () => ({ matches: landscape }), addEventListener() {} };
    try {
        fitViewport(MIN_LAYOUT_WIDTH);
        return meta.content;
    } finally {
        delete globalThis.document;
        delete globalThis.window;
    }
}

test('a phone narrower than the minimum lays the page out at it, shrunk to fit', () => {
    assert.equal(MIN_LAYOUT_WIDTH, 360);
    assert.equal(viewportOn({ width: 320, height: 568 }), 'width=360');
});

test('a phone at the minimum or wider keeps its own width', () => {
    assert.equal(viewportOn({ width: 360, height: 640 }), DEVICE_WIDTH);
    assert.equal(viewportOn({ width: 375, height: 667 }), DEVICE_WIDTH);
    assert.equal(viewportOn({ width: 382, height: 580 }), DEVICE_WIDTH);
});

test('the width of the current orientation counts', () => {
    assert.equal(viewportOn({ width: 320, height: 568, landscape: true }), DEVICE_WIDTH);
});

test('a narrow split-screen pane counts, not the wider screen', () => {
    assert.equal(viewportOn({ width: 744, height: 1133, outerWidth: 320 }), 'width=360');
    assert.equal(viewportOn({ width: 744, height: 1133, outerWidth: 372 }), DEVICE_WIDTH);
});

test('moving the split-screen divider sets it again', () => {
    const listeners = {};
    const meta = { content: DEVICE_WIDTH, getAttribute: () => meta.content, setAttribute: (_name, value) => { meta.content = value; } };
    globalThis.document = { querySelector: () => meta };
    globalThis.window = { screen: { width: 744, height: 1133 }, outerWidth: 372, matchMedia: () => ({ matches: false }), addEventListener: (type, listener) => { listeners[type] = listener; } };
    try {
        fitViewport(MIN_LAYOUT_WIDTH);
        assert.equal(meta.content, DEVICE_WIDTH);
        globalThis.window.outerWidth = 320;
        listeners.resize?.();
        assert.equal(meta.content, 'width=360');
    } finally {
        delete globalThis.document;
        delete globalThis.window;
    }
});

test('the page sets its viewport before the first paint', () => {
    const html = buildDocument({ config: { seo: {} }, version: '0.1.0', themeCss: '', styleText: '', scriptText: '', rendered: [] });
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /<meta name="viewport" content="width=device-width, initial-scale=1">\s*<script>\(function fitViewport\(floor\) \{[\s\S]*?\}\)\(360\)<\/script>/);
});
