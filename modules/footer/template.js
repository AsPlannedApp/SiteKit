import { escapeHtml } from '../../src/core/html-util.js';

const sitekitUrl = 'https://github.com/AsPlannedApp/SiteKit';

function validatorBadges(canonicalUrl) {
    if (!canonicalUrl) {
        return '';
    }

    const targets = [
        ['HTML', 'https://validator.w3.org/nu/', { doc: canonicalUrl }],
        ['CSS', 'https://jigsaw.w3.org/css-validator/validator', { uri: canonicalUrl, warning: 'no' }],
    ];
    const links = targets.map(([label, endpoint, params]) => {
        const href = escapeHtml(`${endpoint}?${new URLSearchParams(params)}`);
        return `<a class="site-footer__badge site-footer__badge--validator" href="${href}" target="_blank" rel="noopener noreferrer" aria-label="Validate ${label} with W3C"><span>W3C</span><strong>${label}</strong></a>`;
    }).join('');
    return `<span class="site-footer__validators">${links}</span>`;
}

/**
 * modules/footer/template.js
 *
 * The simplest module in the set: no fetchable sources, no live/baked split,
 * Optional nested badge assets prove ctx.asset() works end to end.
 *
 * content.extraHtml is the one deliberate exception to this codebase's
 * usual escapeHtml-everything convention: it's raw, author-controlled HTML
 * inserted as-is (e.g. externally-hosted W3C validator badges, whose <img>
 * src is a real absolute URL and can't go through ctx.asset()'s
 * module-relative contract; or a copyright line, an email link). `npm run
 * check` tag-balance-lints it (src/core/html-lint.js) so a malformed entry
 * fails the build rather than silently breaking the page's HTML validity.
 */

export function summary() {
    // Footer is chrome, not a nav-linked content section — nothing to
    // contribute to the header nav / hero "in this issue" list.
    return null;
}

export function render({ content, config, ctx }) {
    const badges = (content.badges || [])
        .map(
            (badge) => `
                <a class="site-footer__badge" href="${escapeHtml(badge.href || '#')}" target="_blank" rel="noopener">
                    <img src="${ctx.asset(badge.image)}" alt="${escapeHtml(badge.alt)}" loading="lazy">
                </a>`
        )
        .join('');

    const extraHtml = (content.extraHtml || []).join('');
    const emailAddress = escapeHtml(content.email || '');
    const email = content.email
        ? `<a class="site-footer__badge site-footer__badge--email" href="mailto:${escapeHtml(encodeURIComponent(content.email).replace('%40', '@'))}" aria-label="Email ${emailAddress}"><span class="site-footer__email-icon" aria-hidden="true"></span><span class="site-footer__email-label" aria-hidden="true">Email</span><span class="site-footer__email-address">${emailAddress}</span></a>`
        : '';
    const credit = content.sitekitBadge
        ? `<a class="site-footer__badge site-footer__badge--sitekit" href="${sitekitUrl}" target="_blank" rel="noopener noreferrer"><img src="${ctx.asset('badges/sitekit-badge.webp')}" width="88" height="36" alt="Built with AsPlanned SiteKit" loading="lazy"></a>`
        : '';
    const validators = content.validatorBadges ? validatorBadges(config?.seo?.canonicalUrl) : '';
    const textCredit = credit ? '' : `Built with <a class="site-footer__sitekit-link" href="${sitekitUrl}" target="_blank" rel="noopener noreferrer">SiteKit</a>`;
    const signature = content.name ? escapeHtml(content.name) : textCredit;
    const name = signature ? `<div class="site-footer__name">${signature}</div>` : '';
    const role = content.role ? `\n            <div class="site-footer__role">${escapeHtml(content.role)}</div>` : '';
    const identity = name || role ? `\n        <div>${name}${role}</div>` : '';

    const html = `
<footer class="site-footer">
    <div class="site-footer__inner">${identity}
        <div class="site-footer__badges">${credit}${badges}${email}${extraHtml}${validators}
        </div>
    </div>
</footer>`;

    return { html };
}
