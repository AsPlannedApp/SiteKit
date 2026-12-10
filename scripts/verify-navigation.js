import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = pathToFileURL(path.resolve(process.argv[2] || 'index.html')).href;
const launchOptions = { args: ['--allow-file-access-from-files'] };
const browser = await chromium.launch({ ...launchOptions, channel: 'chrome' }).catch(() => chromium.launch(launchOptions));

function activeLink(page, hash) {
    return page.waitForFunction((expected) => {
        const current = [...document.querySelectorAll('.site-nav [aria-current]')];
        return expected
            ? current.length === 1 && current[0].hash === expected && current[0].getAttribute('aria-current') === 'location'
            : current.length === 0;
    }, hash);
}

try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
    await page.route(/^https?:/, route => route.abort());
    await page.goto(`${url}#blog`);
    const aligned = () => page.waitForFunction(() => {
        const target = document.querySelector('#blog');
        return Math.abs(target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop)) < 3;
    });
    await aligned();
    await activeLink(page, '#blog');
    await page.waitForFunction(() => document.querySelector('.site-nav').classList.contains('is-icons-only'));
    assert.ok(await page.getByRole('link', { name: 'Blog', exact: true }).count());
    await page.evaluate(() => scrollTo({ top: 80, behavior: 'instant' }));
    await page.reload();
    await aligned();
    await activeLink(page, '#blog');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForFunction(() => !document.querySelector('.site-nav').classList.contains('is-icons-only'));
    await page.setViewportSize({ width: 390, height: 900 });
    await page.waitForFunction(() => document.querySelector('.site-nav').classList.contains('is-icons-only'));
    await page.getByRole('link', { name: 'Home', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.hash === '#top' && scrollY === 0);
    await page.goBack();
    await aligned();
    await activeLink(page, '#blog');
    await page.goForward();
    await page.waitForFunction(() => location.hash === '#top' && scrollY === 0);
    await activeLink(page, null);
    await page.close();

    for (const width of [390, 1440]) {
        const view = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
        await view.route(/^https?:/, route => route.abort());
        await view.goto(url);
        await activeLink(view, null);
        const nav = view.locator('.site-nav');
        await view.waitForFunction(mobile => document.querySelector('.site-nav').classList.contains('is-icons-only') === mobile, width === 390);
        const code = nav.locator('a[href="#git-contributions"]');
        const photos = nav.locator('a[href="#photo-album"]');
        await code.click();
        await activeLink(view, '#git-contributions');
        await photos.focus();
        await view.keyboard.press('Enter');
        await activeLink(view, '#photo-album');
        const scrollToSection = (id) => view.evaluate((sectionId) => {
            document.getElementById(sectionId).scrollIntoView({ behavior: 'instant' });
        }, id);
        await scrollToSection('git-contributions');
        await activeLink(view, '#git-contributions');
        assert.equal(await view.evaluate(() => location.hash), '#photo-album');
        await scrollToSection('photo-album');
        await activeLink(view, '#photo-album');
        assert.equal(await view.evaluate(() => location.hash), '#photo-album');

        for (const scheme of ['light', 'dark']) {
            await view.emulateMedia({ colorScheme: scheme });
            const style = await photos.evaluate((link) => {
                const computed = getComputedStyle(link);
                const canvas = document.createElement('canvas');
                canvas.width = 2;
                canvas.height = 1;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = computed.getPropertyValue('--bg-page').trim();
                ctx.fillRect(0, 0, 1, 1);
                ctx.fillStyle = computed.backgroundColor;
                ctx.fillRect(1, 0, 1, 1);
                const [r, g, b, , activeR, activeG, activeB] = ctx.getImageData(0, 0, 2, 1).data;
                return {
                    difference: activeR + activeG + activeB - r - g - b,
                    text: getComputedStyle(link.querySelector('[data-nav-label]')).display,
                };
            });
            assert.ok(scheme === 'dark' ? style.difference > 0 : style.difference < 0, JSON.stringify(style));
            assert.equal(style.text === 'none', width === 390);
        }
        await view.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
        await activeLink(view, '#learning');
        await view.getByRole('link', { name: 'Home', exact: true }).click();
        await activeLink(view, null);
        await view.close();
    }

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
