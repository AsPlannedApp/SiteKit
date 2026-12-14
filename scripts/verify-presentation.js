import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = pathToFileURL(path.resolve(process.argv[2] || 'index.html'));
const options = { args: ['--allow-file-access-from-files'] };
const browser = await chromium.launch({ ...options, channel: 'chrome' }).catch(() => chromium.launch(options));

async function imageFrame(image) {
    return image.evaluate(async (element) => {
        await element.decode();
        const { x, y, width, height } = element.getBoundingClientRect();
        const scale = Math.min(width / element.naturalWidth, height / element.naturalHeight);
        return { x, y, width, height, top: y + (height - element.naturalHeight * scale) / 2 };
    });
}

try {
    for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 900 }, { width: 1440, height: 900 }]) {
        const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
        await page.route(/^https?:/, route => route.abort());
        await page.goto(url.href);
        const footer = await page.locator('.site-footer__inner').evaluate((inner) => {
            const [html, css] = inner.querySelectorAll('.site-footer__badge--validator');
            const badges = [...inner.querySelectorAll('.site-footer__badge')];
            return {
                maxWidth: getComputedStyle(inner).maxWidth,
                rightGap: inner.getBoundingClientRect().right - css.getBoundingClientRect().right,
                badgeRows: badges.map((badge) => {
                    const { y, height } = badge.getBoundingClientRect();
                    return y + height / 2;
                }),
                validators: [html, css].map((badge) => {
                    const { width, height } = badge.getBoundingClientRect();
                    const checkmark = getComputedStyle(badge.querySelector('strong'), '::after');
                    return {
                        width, height, checkmark: checkmark.backgroundColor, hasShape: checkmark.clipPath.startsWith('polygon('),
                        markWidth: checkmark.width, markHeight: checkmark.height,
                        markRight: checkmark.insetInlineEnd, markBottom: checkmark.insetBlockEnd,
                        overflow: getComputedStyle(badge).overflow,
                    };
                }),
            };
        });
        assert.equal(footer.maxWidth, '1096px');
        assert.ok(Math.abs(footer.rightGap) < 1, JSON.stringify(footer));
        assert.equal(footer.badgeRows.length, 4);
        assert.ok(footer.badgeRows.every((y) => Math.abs(y - footer.badgeRows[0]) < 1), JSON.stringify(footer));
        assert.deepEqual(footer.validators, Array.from({ length: 2 }, () => ({
            width: 88, height: 36, checkmark: 'rgb(153, 0, 0)', hasShape: true,
            markWidth: '22px', markHeight: '17px', markRight: '-6px', markBottom: '1px', overflow: 'visible',
        })));
        const labelMetrics = await page.locator('.site-footer__badge--validator').evaluateAll((badges) => {
            return badges.map((badge) => {
                const [mark, format] = badge.children;
                const range = document.createRange();
                range.selectNodeContents(format);
                return {
                    leftFont: getComputedStyle(mark).fontSize,
                    rightFont: getComputedStyle(format).fontSize,
                    markPanel: mark.getBoundingClientRect().width,
                    formatPanel: format.getBoundingClientRect().width,
                    clearance: badge.getBoundingClientRect().right - range.getBoundingClientRect().right,
                };
            });
        });
        for (const badge of labelMetrics) {
            assert.equal(badge.leftFont, '12px');
            assert.equal(badge.rightFont, badge.leftFont);
            assert.ok(badge.formatPanel > badge.markPanel && badge.clearance >= 4, JSON.stringify(badge));
        }
        const email = page.getByRole('link', { name: 'Email alex.morgan@example.com', exact: true });
        assert.equal(await email.getAttribute('href'), 'mailto:alex.morgan@example.com');
        assert.equal(await email.locator('.site-footer__email-address').isVisible(), viewport.width >= 540);
        assert.equal(await email.locator('.site-footer__email-icon').isVisible(), viewport.width < 540);
        if (viewport.width < 540) {
            const flapMargins = await email.locator('.site-footer__email-icon').evaluate((icon) => {
                const flap = getComputedStyle(icon, '::after');
                return [flap.marginInlineStart, flap.marginInlineEnd];
            });
            assert.equal(flapMargins[0], flapMargins[1]);
            assert.ok(parseFloat(flapMargins[0]) > 0);
            for (const width of [539, 540]) {
                await page.setViewportSize({ ...viewport, width });
                assert.equal(await email.locator('.site-footer__email-address').isVisible(), width === 540);
                assert.equal(await email.locator('.site-footer__email-icon').isVisible(), width === 539);
            }
            await page.setViewportSize(viewport);
        }
        await email.focus();
        assert.equal(await email.evaluate((link) => getComputedStyle(link).outlineWidth), '2px');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
        if (viewport.width === 390) {
            const readOverscroll = () => page.evaluate(() => {
                const style = getComputedStyle(document.documentElement);
                return [style.overscrollBehaviorX, style.overscrollBehaviorY];
            });
            // Safari's bounce drags a sticky header off screen but leaves a fixed one in place.
            const readHeader = () => page.evaluate(() => {
                scrollTo({ top: 0, behavior: 'instant' });
                const header = document.querySelector('.site-header');
                const gap = document.querySelector('.site-header ~ *').getBoundingClientRect().top - header.getBoundingClientRect().bottom;
                return [getComputedStyle(header).position, Math.abs(gap) < .1];
            });
            const panRange = () => page.evaluate(() => {
                const root = document.scrollingElement;
                root.scrollTo({ left: root.scrollWidth, behavior: 'instant' });
                return root.scrollLeft;
            });
            assert.deepEqual(await readOverscroll(), ['auto', 'auto']);
            for (const width of [382, 375]) {
                await page.setViewportSize({ width, height: 580 });
                assert.deepEqual(await readOverscroll(), ['auto', 'auto'], `${width}px`);
                assert.equal(await panRange(), 0, `${width}px pans`);
                assert.deepEqual(await readHeader(), ['fixed', true], `${width}px header`);
            }
            await page.setViewportSize({ width: 360, height: 580 });
            assert.deepEqual(await readOverscroll(), ['none', 'auto']);
            assert.equal(await panRange(), 15);
            assert.deepEqual(await readHeader(), ['sticky', true]);
            await page.setViewportSize(viewport);
        }
        const named = await page.locator('.site-footer__inner').evaluate((inner) => {
            const identity = document.createElement('div');
            identity.className = 'site-footer__name';
            identity.textContent = 'Example person with a custom footer';
            const extra = inner.querySelector('.site-footer__badges > a[href^="mailto:"]');
            if (extra) extra.style.display = 'none';
            inner.prepend(identity);
            const badges = inner.querySelector('.site-footer__badges');
            const css = inner.querySelector('.site-footer__badge--validator:last-child');
            const gap = () => inner.getBoundingClientRect().right - css.getBoundingClientRect().right;
            const rightGap = gap();
            const wrapped = css.getBoundingClientRect().top >= identity.getBoundingClientRect().bottom;
            badges.style.marginInlineStart = '0';
            const gapWithoutMargin = gap();
            badges.style.removeProperty('margin-inline-start');
            identity.remove();
            if (extra) extra.style.removeProperty('display');
            return { rightGap, wrapped, gapWithoutMargin };
        });
        assert.ok(Math.abs(named.rightGap) < 1, `Named footer badge ends ${named.rightGap}px from the right edge`);
        assert.equal(named.wrapped, viewport.width === 390, 'Named footer verifies a wrapped row at mobile width');
        if (named.wrapped) assert.ok(named.gapWithoutMargin > 1, 'Wrapped row must exercise the auto margin');

        const photos = page.locator('[data-album-photo]');
        for (const index of [0, 1]) {
            const photo = photos.nth(index);
            await photo.scrollIntoViewIfNeeded();
            await photo.locator('img').evaluate(img => img.decode());
            const original = fileURLToPath(new URL(await photo.getAttribute('data-src'), url));
            const fixture = `https://sitekit.test/original-${index}`;
            await photo.evaluate((element, source) => { element.dataset.src = source; }, fixture);
            let release;
            const gate = new Promise(resolve => { release = resolve; });
            await page.route(fixture, async route => {
                await gate;
                await route.fulfill({ path: original });
            });
            await photo.click();
            const preview = page.locator('[data-album-preview]');
            const final = page.locator('[data-album-image]');
            const before = await imageFrame(preview);
            assert.equal(await page.locator('[data-album-media]').getAttribute('aria-busy'), 'true');
            release();
            await page.locator('[data-album-image].is-ready').waitFor();
            const after = await imageFrame(final);
            assert.deepEqual(
                [after.x, after.y, after.width, after.height],
                [before.x, before.y, before.width, before.height],
            );
            assert.ok(Math.abs(after.top - before.top) < 2, JSON.stringify({ before, after }));
            await page.keyboard.press('Escape');
            await page.locator('.album-dialog').waitFor({ state: 'hidden' });
        }
        console.log(`Footer and album frames checked at ${viewport.width}px`);
        await page.close();
    }
} finally {
    await browser.close();
}
