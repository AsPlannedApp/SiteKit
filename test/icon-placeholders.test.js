import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPlaceholderCss, loadIconPlaceholders, validateIconPlaceholders } from '../src/core/icon-placeholders.js';
import { buildIconSubset } from '../src/core/icon-subset.js';

const configName = 'icon-placeholders.json';
const mapPath = 'modules/core-assets/assets/fonts/tabler-icons-map.json';
const map = JSON.parse(readFileSync(new URL(`../${mapPath}`, import.meta.url), 'utf8'));
const mapping = { fallback: '▫️', icons: { 'ti-brand-github': '👩🏽‍💻' } };

test('placeholder config accepts joined emojis and rejects invalid mappings', (t) => {
    assert.doesNotThrow(() => validateIconPlaceholders(mapping, map));
    for (const config of [null, [], { fallback: '', icons: {} }, { fallback: 'x', icons: [] },
        { fallback: 'x', icons: { 'ti-does-not-exist': '👾' } },
        { fallback: 'x', icons: { 'ti-sun': 1 } }, { fallback: 'x', icons: { 'ti-sun': ' ' } }]) {
        assert.throws(() => validateIconPlaceholders(config, map), /Invalid icon-placeholders.json/);
    }
    const root = mkdtempSync(path.join(os.tmpdir(), 'sitekit-icons-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    assert.equal(loadIconPlaceholders(root), null);
    mkdirSync(path.dirname(path.join(root, mapPath)), { recursive: true });
    writeFileSync(path.join(root, mapPath), JSON.stringify(map));
    writeFileSync(path.join(root, configName), JSON.stringify(mapping));
    assert.deepEqual(loadIconPlaceholders(root), mapping);
});

test('placeholder CSS escapes arbitrary strings and keeps a generic fallback', () => {
    const value = '👩🏽‍💻"\\\n</style>';
    const css = buildPlaceholderCss({ fallback: '▫️', icons: { 'ti-sun': value } }, ['sun', 'moon']);
    const strings = [...css.matchAll(/content:"([^"]*)"/g)].map((match) =>
        match[1].replace(/\\([a-f0-9]+) /g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    );
    assert.deepEqual(strings, ['▫️', value]);
    assert.ok(!css.includes('</style>'));
    assert.ok(!css.includes('.ti-moon:before'));
    assert.equal(buildPlaceholderCss(null, ['sun']), '');
});

test('subset retains client-inserted icons and only enables placeholders when configured', async () => {
    const options = {
        rendered: [{ html: '<i class="ti ti-sun"></i>' }],
        loadedModules: [{ clientText: 'icon.className = "ti ti-brand-github"' }],
        coreAssetsDir: fileURLToPath(new URL('../modules/core-assets/', import.meta.url)),
    };
    const subset = buildIconSubset({ ...options, placeholders: mapping });
    assert.deepEqual(subset.usedClasses, ['brand-github', 'sun']);
    const { cssText, woff2Buffer } = await subset.build();
    assert.ok(woff2Buffer.length > 0);
    assert.match(cssText, /html:not\(\.sitekit-icons-ready\) \.ti-brand-github:before/);
    const legacy = await buildIconSubset(options).build();
    assert.ok(!legacy.cssText.includes('sitekit-icons'));
    const preview = await buildIconSubset({ ...options, placeholders: { ...mapping, previewOnly: true } }).build();
    assert.doesNotMatch(preview.cssText, /@font-face/);
});
