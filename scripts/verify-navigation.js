import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = pathToFileURL(path.resolve(process.argv[2] || 'index.html')).href;
const launchOptions = { args: ['--allow-file-access-from-files'] };
const browser = await chromium.launch({ ...launchOptions, channel: 'chrome' }).catch(() => chromium.launch(launchOptions));
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
    await page.route(/^https?:/, route => route.abort());
    await page.goto(`${url}#blog`);
    const aligned = () => page.waitForFunction(() => {
        const target = document.querySelector('#blog');
        return Math.abs(target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop)) < 3;
    });
    await aligned();
    await page.waitForFunction(() => document.querySelector('.site-nav').classList.contains('is-icons-only'));
    assert.ok(await page.getByRole('link', { name: 'Blog', exact: true }).count());
    await page.evaluate(() => scrollTo({ top: 80, behavior: 'instant' }));
    await page.reload();
    await aligned();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForFunction(() => !document.querySelector('.site-nav').classList.contains('is-icons-only'));
    await page.setViewportSize({ width: 390, height: 900 });
    await page.waitForFunction(() => document.querySelector('.site-nav').classList.contains('is-icons-only'));
    await page.getByRole('link', { name: 'Home', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.hash === '#top' && scrollY === 0);
    await page.goBack();
    await aligned();
    await page.goForward();
    await page.waitForFunction(() => location.hash === '#top' && scrollY === 0);
    await page.close();

    const interrupted = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await interrupted.route(/^https?:/, route => route.abort());
    await interrupted.addInitScript(() => {
        window.actualFontsReady = document.fonts.ready;
        window.addEventListener('pageshow', () => { window.hasShown = true; }, { once: true });
        Object.defineProperty(document.fonts, 'ready', { value: new Promise(resolve => { window.releaseFontWait = resolve; }) });
        const scrollIntoView = Element.prototype.scrollIntoView;
        window.anchorCorrections = [];
        Element.prototype.scrollIntoView = function (...args) {
            if (this.id === 'blog') window.anchorCorrections.push(args);
            return scrollIntoView.apply(this, args);
        };
    });
    for (const { keyboard, distance, expected } of [
        { keyboard: false, distance: 24, expected: 1 },
        { keyboard: true, distance: 24, expected: 0 },
        { keyboard: false, distance: 80, expected: 0 },
    ]) {
        await interrupted.goto(`${url}#blog`);
        await interrupted.waitForFunction(() => window.hasShown);
        await interrupted.evaluate(() => window.actualFontsReady);
        await interrupted.waitForFunction(() => {
            const top = document.querySelector('#blog').getBoundingClientRect().top;
            return top >= 16 && top <= 35;
        });
        if (keyboard) {
            await interrupted.keyboard.press('Shift');
        }
        // The scrollbar may move the page without emitting a pointer event.
        await interrupted.evaluate(async (distance) => {
            scrollBy({ top: distance, behavior: 'instant' });
            await new Promise(resolve => requestAnimationFrame(resolve));
            window.releaseFontWait();
        }, distance);
        await interrupted.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))));
        assert.equal(await interrupted.evaluate(() => window.anchorCorrections.length), expected,
            `Unexpected correction with keyboard=${keyboard}, distance=${distance}`);
        await interrupted.goto('about:blank');
    }
    console.log('Navigation checked: resizing, keyboard, deep links, reload, history and interrupted correction');
} finally {
    await browser.close();
}
