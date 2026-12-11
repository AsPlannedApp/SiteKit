import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export function loadIconPlaceholders(root) {
    const file = path.join(root, 'icon-placeholders.json');
    if (!existsSync(file)) return null;
    let config;
    try {
        config = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
        throw new Error(`Invalid icon-placeholders.json: ${error.message}`);
    }
    const map = JSON.parse(readFileSync(path.join(root, 'modules/core-assets/assets/fonts/tabler-icons-map.json'), 'utf8'));
    validateIconPlaceholders(config, map);
    return config;
}

export function validateIconPlaceholders(config, codepointMap) {
    const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
    const text = (value) => typeof value === 'string' && value.trim().length > 0;
    if (!object(config) || !text(config.fallback) || !object(config.icons)) {
        throw new Error('Invalid icon-placeholders.json: expected a nonempty fallback string and an icons object.');
    }
    if (config.previewOnly !== undefined && typeof config.previewOnly !== 'boolean') {
        throw new Error('Invalid icon-placeholders.json: previewOnly must be a boolean.');
    }
    for (const [name, value] of Object.entries(config.icons)) {
        if (!/^ti-[a-z0-9-]+$/.test(name) || !Object.hasOwn(codepointMap, name.slice(3))) {
            throw new Error(`Invalid icon-placeholders.json: unknown Tabler class "${name}".`);
        }
        if (!text(value)) throw new Error(`Invalid icon-placeholders.json: ${name} must be a nonempty string.`);
    }
}

// Encode every code point so quotes, backslashes, line breaks and markup
// cannot escape the CSS string. This also preserves joined emoji sequences.
function cssString(value) {
    return `"${Array.from(value, (char) => `\\${char.codePointAt(0).toString(16)} `).join('')}"`;
}

export function buildPlaceholderCss(config, usedNames) {
    if (!config) return '';
    const pending = 'html:not(.sitekit-icons-ready)';
    return [
        // Only 1 enables the browser's font loader; preview keeps emojis visible.
        `:root{--sitekit-icon-placeholders:${config.previewOnly ? 'preview' : '1'}}`,
        '.ti{position:relative;display:inline-block;width:1.25em;height:1.25em;vertical-align:-.125em;letter-spacing:normal}',
        '.ti:before{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;width:100%;height:100%;line-height:1;text-align:center}',
        `${pending} .ti:before{font-size:.85em;font-family:"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif !important;content:${cssString(config.fallback)}}`,
        // A generic placeholder cannot identify a destination on its own.
        `${pending} .site-nav{justify-content:safe center}`,
        `${pending} .site-nav.is-icons-only{justify-content:flex-start}`,
        `${pending} .site-nav.is-icons-only a{flex:none;padding-inline:.65rem}`,
        `${pending} .site-nav.is-icons-only [data-nav-label],${pending} [data-act-label]{display:inline}`,
        `${pending} .site-nav.is-icons-only [data-nav-icon]{display:none}`,
        `@media(max-width:600px){${pending} .talks-player__actions{max-width:100%;min-width:0;flex-shrink:1}` +
            `${pending} .talks-player__actions .btn{max-width:100%;white-space:normal;overflow-wrap:anywhere}` +
            `${pending} .talks-player__actions .btn .ti{flex:none}}`,
        `${pending}[data-theme="dark"] .ti:before{filter:drop-shadow(0 0 2px color-mix(in srgb,var(--fg-body) 65%,transparent))}`,
        `@media(prefers-color-scheme:dark){${pending}:not([data-theme="light"]):not([data-theme="dark"]) .ti:before{filter:drop-shadow(0 0 2px color-mix(in srgb,var(--fg-body) 65%,transparent))}}`,
        ...usedNames.filter((name) => Object.hasOwn(config.icons, `ti-${name}`)).map((name) =>
            `${pending} .ti-${name}:before{content:${cssString(config.icons[`ti-${name}`])}}`
        ),
        '',
    ].join('\n');
}
