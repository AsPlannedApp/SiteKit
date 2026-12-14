import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { render } from '../modules/footer/template.js';
import { buildAssetCtx } from '../src/core/module-loader.js';

function footer(content, canonicalUrl) {
    return render({ content, config: { seo: { canonicalUrl } }, ctx: buildAssetCtx('footer') }).html;
}

test('footer links to validators for the full configured URL', () => {
    const url = 'https://example.com/project/?a=1&b=2';
    const html = footer({ validatorBadges: true }, url);
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(([, value]) => new URL(value.replaceAll('&amp;', '&')));
    assert.equal(hrefs.find(({ hostname }) => hostname === 'validator.w3.org')?.searchParams.get('doc'), url);
    const css = hrefs.find(({ hostname }) => hostname === 'jigsaw.w3.org');
    assert.equal(css?.searchParams.get('uri'), url);
    assert.equal(css?.searchParams.get('warning'), 'no');
    assert.doesNotMatch(footer({ validatorBadges: true }), /badge--validator/);
    assert.doesNotMatch(footer({}, url), /badge--validator/);
});

test('illustrated credit replaces the default credit and keeps authored footer content', () => {
    const html = footer({
        sitekitBadge: true,
        name: 'Example & Co.',
        role: 'Developer',
        badges: [{ image: 'badges/verified.svg', alt: 'Verified' }],
        extraHtml: ['<span>Additional details</span>'],
    });
    assert.match(html, /badge--sitekit/);
    assert.match(html, /assets\/footer\/badges\/sitekit-badge\.webp/);
    assert.match(html, /Example &amp; Co\./);
    assert.match(html, /Developer/);
    assert.match(html, /badges\/verified\.svg/);
    assert.match(html, /Additional details/);
    assert.doesNotMatch(footer({ sitekitBadge: true }), /site-footer__sitekit-link/);
    assert.match(footer({}), /site-footer__sitekit-link/);
});

test('footer renders an accessible email link only when configured', () => {
    assert.doesNotMatch(footer({}), /mailto:/);
    const html = footer({ email: 'name+site@example.com' });
    assert.match(html, /href="mailto:name%2Bsite@example\.com"/);
    assert.match(html, /aria-label="Email name\+site@example\.com"/);
    assert.match(html, /class="site-footer__email-icon" aria-hidden="true"/);
    assert.match(html, /class="site-footer__email-address">name\+site@example\.com</);
    // Narrow screens show a badge sized like the others: the envelope and this label.
    assert.match(html, /class="site-footer__email-label" aria-hidden="true">Email</);
});

test('footer styles avoid container queries, which the linked W3C validators reject', async () => {
    const css = await readFile(new URL('../modules/footer/styles.css', import.meta.url), 'utf8');
    assert.doesNotMatch(css, /@container\b|\bcontainer(?:-type|-name)?\s*:/);
});
