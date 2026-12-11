import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
    }, hash, { timeout: 5000 });
}

function alignedRule(page, sectionId) {
    return page.waitForFunction((id) => {
        const header = document.querySelector('.site-header');
        const rule = document.getElementById(id).querySelector('.section-head');
        const headerRule = header.getBoundingClientRect().bottom - parseFloat(getComputedStyle(header).borderBottomWidth);
        return Math.abs(headerRule - rule.getBoundingClientRect().top) <= 1.5;
    }, sectionId, { timeout: 5000 });
}

try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
    await page.route(/^https?:/, route => route.abort());
    await page.goto(`${url}#blog`);
    const aligned = () => page.waitForFunction(() => {
        const target = document.querySelector('#blog');
        return Math.abs(target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop)) < 3;
    }, null, { timeout: 5000 }).catch(async (error) => {
        const position = await page.locator('#blog').evaluate((target) => ({
            hash: location.hash, scrollY, top: target.getBoundingClientRect().top,
            margin: getComputedStyle(target).scrollMarginTop,
        }));
        throw new Error('Blog anchor did not align: ' + JSON.stringify(position), { cause: error });
    });
    await aligned();
    await alignedRule(page, 'blog');
    await activeLink(page, '#blog');
    await page.waitForFunction(() => document.querySelector('.site-nav').classList.contains('is-icons-only'));
    assert.ok(await page.getByRole('link', { name: 'Blog', exact: true }).count());
    await page.evaluate(() => scrollTo({ top: 80, behavior: 'instant' }));
    await page.reload();
    await aligned();
    await alignedRule(page, 'blog');
    await activeLink(page, '#blog');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForFunction(() => !document.querySelector('.site-nav').classList.contains('is-icons-only'));
    await page.setViewportSize({ width: 390, height: 900 });
    await page.waitForFunction(() => document.querySelector('.site-nav').classList.contains('is-icons-only'));
    await activeLink(page, '#blog');
    const beforeHome = await page.evaluate(() => scrollY);
    await page.getByRole('link', { name: 'Home', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.hash === '#top' && scrollY === 0);
    await page.goBack();
    await page.waitForFunction((restored) => location.hash === '#blog' && Math.abs(scrollY - restored) < 3, beforeHome);
    await activeLink(page, '#blog');
    await page.goForward();
    await page.waitForFunction(() => location.hash === '#top' && scrollY === 0);
    await activeLink(page, null);
    await page.close();

    for (const width of [390, 768, 1440]) {
        const view = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
        await view.route(/^https?:/, route => route.abort());
        await view.goto(url);
        await activeLink(view, null);
        await view.waitForSelector('html.sitekit-icons-ready');
        const nav = view.locator('.site-nav');
        await view.waitForFunction(mobile => document.querySelector('.site-nav').classList.contains('is-icons-only') === mobile, width === 390);
        const code = nav.locator('a[href="#git-contributions"]');
        const photos = nav.locator('a[href="#photo-album"]');
        for (const colorScheme of ['light', 'dark']) {
            await view.emulateMedia({ colorScheme });
            await code.hover();
            const hover = await code.evaluate((link) => {
                const style = getComputedStyle(link);
                return {
                    width: link.getBoundingClientRect().width, height: link.getBoundingClientRect().height,
                    padding: parseFloat(style.paddingInlineStart), background: style.backgroundColor, border: style.boxShadow,
                };
            });
            assert.ok(hover.height >= 36 && hover.width >= 32, JSON.stringify(hover));
            assert.ok(hover.background !== 'rgba(0, 0, 0, 0)' && hover.border.includes('inset'), JSON.stringify(hover));
            assert.ok(width === 390 ? hover.padding === 0 : hover.padding >= 10, JSON.stringify(hover));
        }
        await code.click();
        await activeLink(view, '#git-contributions');
        await alignedRule(view, 'git-contributions');
        await view.keyboard.press('Tab');
        await photos.focus();
        assert.equal(await photos.evaluate((link) => link.matches(':focus-visible') && getComputedStyle(link).outlineStyle !== 'none'), true);
        await view.keyboard.press('Enter');
        await activeLink(view, '#photo-album');
        await alignedRule(view, 'photo-album');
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

    const compact = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
    await compact.route(/^https?:/, route => route.abort());
    await compact.goto(url);
    await compact.waitForSelector('html.sitekit-icons-ready');
    await compact.locator('.site-header__actions').evaluate((actions) => {
        const note = document.createElement('span');
        note.className = 'site-header__note';
        note.textContent = 'Beta';
        actions.prepend(note);
    });
    await compact.waitForFunction(() => {
        const nav = document.querySelector('.site-nav');
        return nav.classList.contains('is-icons-only') && nav.scrollWidth <= nav.clientWidth + 1 &&
            nav.firstElementChild.getBoundingClientRect().left >= nav.getBoundingClientRect().left - 1;
    }, null, { timeout: 3000 });
    await compact.close();

    const touch = await browser.newPage({ viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true });
    await touch.route(/^https?:/, route => route.abort());
    await touch.goto(url);
    await touch.waitForSelector('html.sitekit-icons-ready');
    await touch.locator('.site-nav a[href="#youtube"]').tap();
    await alignedRule(touch, 'youtube');
    await activeLink(touch, '#youtube');
    await touch.close();

    const short = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const shortUrl = 'https://sitekit.test/short';
    const [coreClient, headerClient] = await Promise.all([
        readFile('modules/core-assets/client.js', 'utf8'),
        readFile('modules/header/client.js', 'utf8'),
    ]);
    await short.route(shortUrl, route => route.fulfill({ contentType: 'text/html', body: `
        <!doctype html>
        <style>
            body { margin: 0; }
            header { position: sticky; top: 0; height: 60px; }
            #intro { height: 800px; }
            section, footer { height: 36px; }
        </style>
        <body id="top">
        <header><div class="site-header__inner"><a href="#top">Home</a><nav class="site-nav">
            <a href="#job-history">Work</a><a href="#learning">Credentials</a>
        </nav><button type="button" aria-pressed="false">Toggle theme</button></div></header>
        <div id="intro"></div>
        <main><section id="job-history">Work</section><section id="learning">Credentials</section></main>
        <footer>Footer</footer>
        <script>${coreClient}\n${headerClient}</script>
        </body>
    ` }));
    await short.goto(shortUrl);
    await short.getByRole('button', { name: 'Toggle theme' }).evaluate((button) => {
        button.addEventListener('click', () => button.setAttribute('aria-pressed', 'true'));
    });
    await short.getByRole('link', { name: 'Work' }).click();
    await short.waitForFunction(() => location.hash === '#job-history' && scrollY + innerHeight === document.body.scrollHeight);
    await activeLink(short, '#job-history');
    await short.getByRole('button', { name: 'Toggle theme' }).focus();
    await short.keyboard.press('Space');
    assert.equal(await short.getByRole('button', { name: 'Toggle theme' }).getAttribute('aria-pressed'), 'true');
    await short.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await activeLink(short, '#job-history');
    await short.reload();
    await activeLink(short, '#job-history');
    await short.getByRole('link', { name: 'Credentials' }).click();
    await activeLink(short, '#learning');
    await short.evaluate(() => scrollTo(0, 0));
    await activeLink(short, null);
    await short.getByRole('link', { name: 'Work' }).click();
    await activeLink(short, '#job-history');
    await short.evaluate(() => scrollTo(0, 0));
    await activeLink(short, null);
    await short.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await activeLink(short, '#learning');
    assert.equal(await short.evaluate(() => location.hash), '#job-history');
    const bottom = await short.evaluate(() => scrollY);
    await short.getByRole('link', { name: 'Home' }).click();
    await short.waitForFunction(() => location.hash === '#top' && scrollY === 0);
    await activeLink(short, null);
    await short.goBack();
    await short.waitForFunction((restored) => location.hash === '#job-history' && scrollY === restored, bottom);
    await activeLink(short, '#learning');
    await short.getByRole('link', { name: 'Home' }).click();
    await activeLink(short, null);
    await short.evaluate(() => {
        document.documentElement.style.scrollBehavior = 'smooth';
        document.querySelector('.site-nav a[href="#job-history"]').click();
        window.dispatchEvent(new WheelEvent('wheel', { deltaY: 80 }));
        scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
    });
    await activeLink(short, '#learning');
    await short.close();

    const interrupted = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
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
            const target = document.querySelector('#blog');
            return Math.abs(target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop)) < 4;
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
        if (expected) {
            await interrupted.waitForFunction(() => window.anchorCorrections.length > 0, null, { timeout: 5000 });
        } else {
            await interrupted.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))));
        }
        assert.equal(await interrupted.evaluate(() => window.anchorCorrections.length), expected,
            `Unexpected correction with keyboard=${keyboard}, distance=${distance}`);
        await interrupted.goto('about:blank');
    }
    console.log('Navigation checked: resizing, keyboard, deep links, reload, history and interrupted correction');
} finally {
    await browser.close();
}
