import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import sharp from 'sharp';

const origin = 'https://playlist.sitekit.test';
const client = await readFile(new URL('../modules/youtube/client.js', import.meta.url), 'utf8');
const image = (width) => sharp({ create: { width, height: 64, channels: 3, background: '#573f83' } }).png().toBuffer();
const [thumb, cover, tiny, large] = await Promise.all([image(168), image(640), image(120), image(960)]);
const talks = [
    { title: 'First', videoId: 'first', img: '/first-full.png', thumb: '/first-thumb.png' },
    { title: 'Slow cover', videoId: 'slow', img: '/slow-full.png', thumb: '/slow-thumb.png' },
    { title: 'Outdated cover', videoId: 'outdated', img: '/outdated-full.png', thumb: '/outdated-thumb.png' },
    { title: 'Broken external cover', href: 'https://example.test/talk', img: '/broken-full.png', thumb: '/broken-thumb.png' },
    { title: 'Playback', videoId: 'play', img: '/play-full.png', thumb: '/play-thumb.png' },
    { title: 'Remote fallback', videoId: 'remote', thumb: '/remote-thumb.png' },
    { title: 'No artwork', href: 'https://example.test/no-artwork' },
    { title: 'Unavailable images', videoId: 'missing', img: '/missing-full.png', thumb: '/missing-thumb.png' },
];
const options = { args: ['--allow-file-access-from-files'] };
const browser = await chromium.launch({ ...options, channel: 'chrome' }).catch(() => chromium.launch(options));

function deferred() {
    let release;
    const promise = new Promise((resolve) => { release = resolve; });
    return { promise, resolve: release };
}

try {
    for (const width of [390, 1440]) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        let preferLargeCover = false;
        const blocked = new Map(['/slow-full.png', '/outdated-full.png', '/play-full.png', '/missing-full.png'].map((file) => [
            file, deferred(),
        ]));
        const finished = new Map([...blocked.keys()].map(file => [file, deferred()]));
        await page.route('**/*', async (route) => {
            const url = new URL(route.request().url());
            const file = url.pathname;
            if (url.origin === origin && file === '/') {
                return route.fulfill({ contentType: 'text/html', body: `
                    <!doctype html>
                    <div id="talks-player-stage"></div><h3 id="talks-player-title"></h3>
                    <div id="talks-player-actions"></div><div id="talks-rail-inner"></div>
                    <script id="talks-data" type="application/json">${JSON.stringify(talks)}</script>
                    <script>${client}</script>` });
            }
            if (url.hostname === 'i.ytimg.com' && file.includes('/remote/')) {
                if (file.endsWith('sddefault.webp')) return route.fulfill({ contentType: 'image/png', body: cover });
                if (file.endsWith('maxresdefault.webp')) return route.fulfill({ contentType: 'image/png', body: preferLargeCover ? large : tiny });
                return route.abort();
            }
            if (url.origin !== origin || file === '/broken-full.png' || file === '/missing-thumb.png') return route.abort();
            await blocked.get(file)?.promise;
            if (file === '/missing-full.png') return route.abort();
            await route.fulfill({ contentType: 'image/png', body: file.endsWith('-thumb.png') ? thumb : cover });
            finished.get(file)?.resolve();
        });
        await page.goto(origin);
        const row = (index) => page.locator('.talks-rail__item').nth(index);
        const currentCover = (file) => page.waitForFunction(path => {
            const image = document.querySelector('#talks-player-stage img');
            return image?.naturalWidth > 0 && new URL(image.currentSrc).pathname === path;
        }, file);
        const nextPaint = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await page.locator('.talks-rail__thumb img').evaluateAll(images => Promise.all(images.slice(0, 6).map(image => image.decode())));
        await currentCover('/first-full.png');

        await row(1).focus();
        await page.keyboard.press('Enter');
        await currentCover('/slow-thumb.png');
        assert.equal(await row(1).evaluate(button => document.activeElement === button), true);
        assert.equal(await row(1).getAttribute('aria-pressed'), 'true');
        blocked.get('/slow-full.png').resolve();
        await currentCover('/slow-full.png');

        await row(2).click();
        await currentCover('/outdated-thumb.png');
        const failure = page.waitForEvent('requestfailed', request => request.url().endsWith('/broken-full.png'));
        await row(3).click();
        await failure;
        await currentCover('/broken-thumb.png');
        assert.equal(await page.locator('a.talks-player__cover').getAttribute('href'), talks[3].href);
        blocked.get('/outdated-full.png').resolve();
        await finished.get('/outdated-full.png').promise;
        await nextPaint();
        await currentCover('/broken-thumb.png');

        await row(4).click();
        await currentCover('/play-thumb.png');
        await page.getByRole('button', { name: 'Play Playback' }).press('Enter');
        blocked.get('/play-full.png').resolve();
        await finished.get('/play-full.png').promise;
        await nextPaint();
        assert.equal(await page.locator('#talks-player-stage iframe').count(), 1);
        assert.equal(await page.locator('#talks-player-stage img').count(), 0);

        await row(5).click();
        await currentCover('/vi_webp/remote/sddefault.webp');
        if (width === 390) {
            preferLargeCover = true;
            await page.setViewportSize({ width: 1440, height: 900 });
            await row(5).click();
            await currentCover('/vi_webp/remote/maxresdefault.webp');
            await page.setViewportSize({ width, height: 900 });
            await page.evaluate(() => {
                const decode = HTMLImageElement.prototype.decode;
                HTMLImageElement.prototype.decode = async function (...args) {
                    await decode.apply(this, args);
                    if (this.src.endsWith('/remote/sddefault.webp')) window.sdCoverDecoded = true;
                };
            });
            await row(5).click();
            await page.waitForFunction(() => window.sdCoverDecoded, null, { timeout: 5000 });
            await nextPaint();
            await currentCover('/vi_webp/remote/maxresdefault.webp');
        }
        await row(6).click();
        await page.locator('#talks-player-stage img').waitFor({ state: 'detached' });
        assert.equal(await page.getByRole('link', { name: 'Open No artwork' }).count(), 1);
        await row(0).click();
        await currentCover('/first-full.png');
        await row(7).click();
        await currentCover('/first-full.png');
        assert.equal(await page.locator('#talks-player-stage img').getAttribute('alt'), '');
        blocked.get('/missing-full.png').resolve();
        await page.locator('#talks-player-stage img').waitFor({ state: 'detached' });
        assert.equal(await page.getByRole('button', { name: 'Play Unavailable images' }).count(), 1);
        await page.close();
        console.log(`Playlist preview, failures, rapid selection, and playback checked at ${width}px`);
    }
} finally {
    await browser.close();
}
