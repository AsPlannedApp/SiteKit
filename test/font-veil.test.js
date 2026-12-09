import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFontTags } from '../src/core/font-tags.js';
import { render } from '../modules/font-veil/template.js';

const body = { family: "'Body', sans-serif", files: [{ file: 'body.woff2' }] };
const heading = { family: "'Example Heading', sans-serif", files: [{ file: 'heading.woff2', weight: 700 }] };
const fonts = { provider: 'self-hosted', baseUrl: './fonts', families: { body, heading } };

test('font veil preloads and waits for the configured heading face', () => {
    const tags = buildFontTags(fonts, { preloadHeading: true });
    assert.deepEqual(tags.headingFont, { family: 'Example Heading', weight: 700 });
    assert.match(tags.headExtras.join('\n'), /href="\.\/fonts\/heading\.woff2"/);
    const result = render({ config: { extensions: { 'font-veil': true } }, headingFont: tags.headingFont });
    assert.match(result.headExtras.join('\n'), /Example Heading/);
    assert.match(result.globalCss, /prefers-reduced-motion/);
});

test('font veil finds a heading face declared under body and avoids duplicate preloads', () => {
    const tags = buildFontTags({
        ...fonts,
        families: { body: { ...heading }, heading: { ...heading, files: [] } },
    }, { preloadHeading: true });
    assert.equal(tags.headExtras.length, 1);
    assert.equal(tags.headingFont.family, 'Example Heading');
});

test('font veil stays off without explicit opt-in and on system fonts', () => {
    const regular = buildFontTags(fonts);
    assert.equal(regular.headExtras.length, 1);
    assert.equal(regular.headingFont, undefined);
    const system = buildFontTags({ ...fonts, provider: 'system' }, { preloadHeading: true });
    assert.equal(system.headingFont, undefined);
    assert.deepEqual(render({ config: { extensions: { 'font-veil': true } }, headingFont: system.headingFont }), { html: '' });
    assert.deepEqual(render({ config: {}, headingFont: { family: 'Heading', weight: 700 } }), { html: '' });
});

test('a system heading override skips the veil on a web font theme', () => {
    const tags = buildFontTags(fonts, {
        preloadHeading: true,
        themeColors: { '--font-heading': 'var(--heading)', '--heading': 'system-ui, sans-serif' },
    });
    assert.equal(tags.headingFont, undefined);
    assert.doesNotMatch(tags.headExtras.join('\n'), /heading\.woff2/);
});

test('variable heading faces request a single weight and preload the later matching file', () => {
    const face = { family: "'Example Heading', sans-serif", files: [{ file: 'first.woff2', weight: '100 900' }] };
    const tags = buildFontTags({
        ...fonts,
        provider: 'link',
        baseUrl: 'https://example.com/fonts',
        families: { body, alternate: face, heading: { ...face, files: [{ file: 'later.woff2', weight: '100 900' }] } },
    }, { preloadHeading: true, themeColors: { '--font-heading': 'var(--heading)', '--heading': face.family } });
    assert.deepEqual(tags.headingFont, { family: 'Example Heading', weight: 700 });
    assert.match(tags.headExtras.join('\n'), /https:\/\/example\.com\/fonts\/later\.woff2/);
    assert.doesNotMatch(tags.headExtras.join('\n'), /first\.woff2/);
});

test('heading aliases preserve fallback stacks and clamp to supported weights', () => {
    const face = { ...heading, files: [{ file: 'heading.woff2', weight: '300 600' }] };
    const tags = buildFontTags({ ...fonts, families: { body, heading: face } }, {
        preloadHeading: true,
        themeColors: {
            '--font-heading': 'var(--heading)',
            '--heading': 'var(--missing, var(\n--brand-heading)), system-ui',
            '--brand-heading': '"Example Heading"',
        },
    });
    assert.deepEqual(tags.headingFont, { family: 'Example Heading', weight: 600 });
    assert.match(tags.headExtras.join('\n'), /heading\.woff2/);
});
