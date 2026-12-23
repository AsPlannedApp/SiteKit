import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { loadIconPlaceholders } from '../src/core/icon-placeholders.js';

// Serve generated assets through routing: no local server or external data needed.
const root = process.cwd();
const configured = loadIconPlaceholders(root);
const config = {
    fallback: '▫️',
    ...configured,
    icons: { 'ti-brand-github': '👩🏽‍💻', ...configured?.icons },
};
const scratch = await mkdtemp(path.join(os.tmpdir(), 'sitekit-icon-browser-'));
const fixture = (previewOnly) => path.join(scratch, previewOnly ? 'preview' : 'normal');
const offlineFetch = 'data:text/javascript,globalThis.fetch%3Dasync()%3D%3E%7Bthrow%20new%20Error(%22Offline%20fixture%22)%7D';
const videoActions = ['Watch full interview', 'Download the presentation slides', 'Read the complete transcript'];
async function generateFixture(previewOnly) {
    const dir = fixture(previewOnly);
    await mkdir(dir);
    for (const source of ['modules', 'themes', 'package.json', 'site.config.json']) {
        await symlink(path.join(root, source), path.join(dir, source));
    }
    await writeFile(path.join(dir, 'icon-placeholders.json'), JSON.stringify({ ...config, previewOnly }));
    execFileSync(process.execPath, ['--import', offlineFetch, path.join(root, 'bin/cli.js'), 'generate'], { cwd: dir, stdio: 'pipe' });
    execFileSync(process.execPath, [path.join(root, 'scripts/build-pages.js')], { cwd: dir, stdio: 'pipe' });
}

let browser;
const content = (page, selector) => page.locator(selector).first().evaluate((el) => getComputedStyle(el, '::before').content);
const github = '.ti-brand-github';
const ready = (page) => page.locator('html').evaluate((el) => el.classList.contains('sitekit-icons-ready'));

try {
    await generateFixture(false);
    await generateFixture(true);
    browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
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
            if (url.pathname.endsWith('tabler-icons-subset.woff2')) {
                fontRequests++;
                if (mode === 'failed') return route.abort();
                if (mode === 'delayed') await fontGate;
            }
            const file = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
            const types = { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.js': 'text/javascript' };
            try {
                const dist = path.join(fixture(mode === 'preview'), 'dist');
                const asset = path.resolve(dist, file);
                if (!asset.startsWith(`${dist}${path.sep}`)) return route.abort();
                let body = await readFile(asset);
                if (file === 'index.html' && (mode === 'preview' || mode === 'failed')) {
                    body = body.toString('utf8').replace(
                        /(<script type="application\/json" id="talks-data">)([^<]+)(<\/script>)/,
                        (_, start, data, end) => {
                            const talks = JSON.parse(data);
                            talks[0].actions = videoActions.map(label => ({ label, href: 'https://example.test/video' }));
                            return start + JSON.stringify(talks).replaceAll('<', '\\u003c') + end;
                        },
                    );
                }
                await route.fulfill({ body, contentType: types[path.extname(file)] || 'application/octet-stream' });
            } catch {
                await route.fulfill({ status: 404, body: '' });
            }
        });
        if (mode === 'no-font-api') {
            await page.addInitScript(() => Object.defineProperty(document, 'fonts', { value: undefined }));
        }
        await page.goto('http://sitekit.test/', { waitUntil: 'domcontentloaded' });
        if (mode === 'preview' || mode === 'failed') {
            const nav = page.locator('.site-nav');
            assert.ok(await nav.locator('[data-nav-label]').evaluateAll(labels =>
                labels.length > 0 && labels.every(label => getComputedStyle(label).display !== 'none')));
            assert.ok(await nav.evaluate((element) => {
                element.scrollLeft = element.scrollWidth;
                const last = element.lastElementChild.getBoundingClientRect();
                const bounds = element.getBoundingClientRect();
                return last.left >= bounds.left - 1 && last.right <= bounds.right + 1;
            }), 'the last destination must be reachable by scrolling');
            const ctas = page.locator('.hero-cta a:has(i)');
            assert.ok(await ctas.count(), 'the fixture must have an icon-bearing hero CTA');
            for (const cta of await ctas.all()) {
                const icon = cta.locator('i');
                assert.equal(await icon.getAttribute('aria-hidden'), 'true');
                const label = (await cta.innerText()).trim();
                assert.ok(await page.locator('.hero-cta').getByRole('link', { name: label, exact: true }).first().isVisible());
            }
            const talks = JSON.parse(await page.locator('#talks-data').textContent());
            const actionNames = new Set();
            for (const [index, talk] of talks.entries()) {
                if (!talk.actions?.length) continue;
                await page.locator('.talks-rail__item').nth(index).click();
                for (const { label } of talk.actions) {
                    const link = page.locator('#talks-player-actions').getByRole('link', { name: label, exact: true }).first();
                    assert.ok(await link.isVisible(), `Missing accessible action name: ${label}`);
                    assert.equal(await link.locator('i').getAttribute('aria-hidden'), 'true');
                    assert.ok(await link.locator('[data-act-label]').isVisible(), `Missing visible action name: ${label}`);
                    actionNames.add(label);
                }
                if (actionNames.size >= 2) break;
            }
            assert.deepEqual([...actionNames], videoActions);
            assert.ok(await page.locator('.talks-player__actions').evaluate((actions) => {
                const bounds = actions.closest('.talks-player__meta').getBoundingClientRect();
                return [...actions.children].every(link => {
                    const box = link.getBoundingClientRect();
                    return box.left >= bounds.left - 1 && box.right <= bounds.right + 1;
                });
            }), 'every labeled action must fit inside the player');
        }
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
            for (const width of [320, 360, 375, 390, 430, 1440]) {
                await page.setViewportSize({ width, height: 844 });
                await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
                const sizes = await page.locator('.site-nav').evaluate((nav) => ({
                    width: innerWidth, page: document.documentElement.scrollWidth,
                    minimumWidth: parseFloat(getComputedStyle(document.body).minWidth),
                    client: [nav.clientWidth, nav.clientHeight], scroll: [nav.scrollWidth, nav.scrollHeight],
                }));
                assert.equal(sizes.minimumWidth, 360, 'the site keeps its 360px minimum width');
                assert.ok(sizes.page <= Math.max(width, 360) + 1, JSON.stringify(sizes));
                assert.ok(sizes.scroll[1] <= sizes.client[1] + 1, JSON.stringify(sizes));
                if (mode === 'loaded') assert.ok(sizes.scroll[0] <= sizes.client[0] + 1, JSON.stringify(sizes));
                if (width <= 430) {
                    const stable = await page.locator('.site-nav').evaluate(async (nav, labelsVisible) => {
                        for (let frame = 0; frame < 12; frame++) {
                            await new Promise(requestAnimationFrame);
                            if (!nav.classList.contains('is-icons-only')) return false;
                            if ([...nav.querySelectorAll('[data-nav-icon]')].some((icon) => (getComputedStyle(icon).display === 'none') !== labelsVisible)) return false;
                            if ([...nav.querySelectorAll('[data-nav-label]')].some((label) => (getComputedStyle(label).display !== 'none') !== labelsVisible)) return false;
                        }
                        return true;
                    }, mode === 'preview');
                    assert.ok(stable, `${mode}: mobile navigation must remain stable at ${width}px`);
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
    await browser?.close();
    await rm(scratch, { recursive: true, force: true });
}
