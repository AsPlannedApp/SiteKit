import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { buildIconSubset } from '../src/core/icon-subset.js';
import { loadIconPlaceholders } from '../src/core/icon-placeholders.js';

// Serve generated assets through routing: no local server or external data needed.
const root = process.cwd();
const configured = loadIconPlaceholders(root);
const config = {
    fallback: '▫️',
    ...configured,
    icons: { 'ti-brand-github': '👩🏽‍💻', ...configured?.icons },
};
const renderedHtml = await readFile(path.join(root, 'index.html'), 'utf8');
const styles = {};
for (const previewOnly of [false, true]) {
    styles[previewOnly] = await buildIconSubset({
        rendered: [{ html: renderedHtml }], loadedModules: [],
        coreAssetsDir: path.join(root, 'modules/core-assets'),
        placeholders: { ...config, previewOnly },
    }).build();
}
let browser;
try {
    browser = await chromium.launch({ channel: 'chrome' });
} catch {
    browser = await chromium.launch();
}
const content = (page, selector) => page.locator(selector).first().evaluate((el) => getComputedStyle(el, '::before').content);
const github = '.ti-brand-github';
const ready = (page) => page.locator('html').evaluate((el) => el.classList.contains('sitekit-icons-ready'));

try {
    for (const mode of ['preview', 'delayed', 'failed', 'no-js', 'no-font-api', 'loaded']) {
        const context = await browser.newContext({ javaScriptEnabled: mode !== 'no-js', colorScheme: 'light', reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        let releaseFont;
        const fontGate = new Promise((resolve) => { releaseFont = resolve; });
        let fontRequests = 0;
        await context.route('**/*', async (route) => {
            const url = new URL(route.request().url());
            if (url.origin !== 'http://sitekit.test') return route.abort();
            if (url.pathname.endsWith('tabler-icons-subset.min.css')) {
                return route.fulfill({ body: styles[mode === 'preview'].cssText, contentType: 'text/css' });
            }
            if (url.pathname.endsWith('tabler-icons-subset.woff2')) {
                fontRequests++;
                if (mode === 'failed') return route.abort();
                if (mode === 'delayed') await fontGate;
                return route.fulfill({ body: styles[false].woff2Buffer, contentType: 'font/woff2' });
            }
            const file = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
            const types = { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.js': 'text/javascript' };
            try {
                await route.fulfill({ body: await readFile(path.join(root, file)), contentType: types[path.extname(file)] || 'application/octet-stream' });
            } catch {
                await route.fulfill({ status: 404, body: '' });
            }
        });
        if (mode === 'no-font-api') {
            await page.addInitScript(() => Object.defineProperty(document, 'fonts', { value: undefined }));
        }
        await page.goto('http://sitekit.test/', { waitUntil: 'domcontentloaded' });
        if (mode !== 'loaded') {
            assert.equal(await ready(page), false, mode);
            assert.equal(await content(page, github), JSON.stringify(config.icons['ti-brand-github']), mode);
        }
        if (mode === 'delayed') {
            const before = await page.locator(github).first().boundingBox();
            await page.evaluate(() => {
                const icon = document.createElement('i');
                icon.className = 'ti ti-brand-github';
                icon.id = 'dynamic-icon';
                document.body.append(icon);
            });
            assert.equal(await content(page, '#dynamic-icon'), JSON.stringify(config.icons['ti-brand-github']));
            releaseFont();
            await page.waitForSelector('html.sitekit-icons-ready', { state: 'attached' });
            const after = await page.locator(github).first().boundingBox();
            assert.equal(after.width, before.width, 'icon width must stay stable');
            assert.equal(after.height, before.height, 'icon height must stay stable');
            assert.equal(await content(page, '#dynamic-icon'), await content(page, github));
            assert.notEqual(await content(page, github), JSON.stringify(config.icons['ti-brand-github']));
        } else if (mode === 'loaded') {
            await page.waitForSelector('html.sitekit-icons-ready', { state: 'attached' });
            // Run the initializer again with the font already resident.
            await page.evaluate(() => {
                document.documentElement.classList.remove('sitekit-icons-ready');
                setupIconPlaceholders();
            });
            await page.waitForSelector('html.sitekit-icons-ready', { state: 'attached' });
            assert.equal(fontRequests, 1, 'resident font must not be downloaded again');
            await page.locator('[data-theme-toggle]').click();
            assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
            assert.ok(await page.locator('.site-nav a[aria-label]').count());
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            if (await page.locator('html').getAttribute('data-font-veil') !== null) {
                await page.waitForFunction(() => getComputedStyle(document.body, '::before').visibility === 'hidden');
                assert.equal(await ready(page), true, 'icon font still loads with the heading font veil');
            }
        } else {
            await page.waitForLoadState('load');
            assert.equal(await ready(page), false, mode);
            assert.equal(await content(page, github), JSON.stringify(config.icons['ti-brand-github']), mode);
        }
        assert.deepEqual(errors, [], `${mode}: browser errors`);
        if (mode === 'preview' || mode === 'loaded') {
            for (const width of [320, 375, 390, 430, 1440]) {
                await page.setViewportSize({ width, height: 844 });
                await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
                const sizes = await page.locator('.site-nav').evaluate((nav) => ({
                    width: innerWidth, page: document.documentElement.scrollWidth,
                    minimumWidth: parseFloat(getComputedStyle(document.body).minWidth),
                    client: [nav.clientWidth, nav.clientHeight], scroll: [nav.scrollWidth, nav.scrollHeight],
                }));
                assert.equal(sizes.minimumWidth, 390, 'the site keeps its 390px minimum width');
                assert.ok(sizes.page <= Math.max(width, 390) + 1, JSON.stringify(sizes));
                assert.ok(sizes.scroll.every((size, i) => size <= sizes.client[i] + 1), JSON.stringify(sizes));
                if (width <= 430) {
                    const stable = await page.locator('.site-nav').evaluate(async (nav) => {
                        for (let frame = 0; frame < 12; frame++) {
                            await new Promise(requestAnimationFrame);
                            if (!nav.classList.contains('is-icons-only')) return false;
                            if ([...nav.querySelectorAll('[data-nav-icon]')].some((icon) => getComputedStyle(icon).display === 'none')) return false;
                            if ([...nav.querySelectorAll('[data-nav-label]')].some((label) => getComputedStyle(label).display !== 'none')) return false;
                        }
                        return true;
                    });
                    assert.ok(stable, `${mode}: mobile icons must remain visible at ${width}px`);
                }
            }
            const filter = () => page.locator(github).first().evaluate((el) => getComputedStyle(el, '::before').filter);
            await page.evaluate(() => window.sitekitSetTheme('dark'));
            assert.equal((await filter()).includes('drop-shadow'), mode === 'preview');
            await page.evaluate(() => window.sitekitSetTheme('light'));
            assert.equal(await filter(), 'none');
            await page.emulateMedia({ colorScheme: 'dark' });
            assert.equal(await filter(), 'none', 'explicit light overrides system dark');
            await page.evaluate(() => window.sitekitSetTheme(null));
            assert.equal((await filter()).includes('drop-shadow'), mode === 'preview');
            await page.emulateMedia({ colorScheme: 'light' });
        }
        if (mode === 'preview') {
            assert.equal(fontRequests, 0, 'preview must not request the Tabler font');
        }
        await context.close();
        console.log(`Icon placeholders: ${mode} OK`);
    }
} finally {
    await browser.close();
}
