/**
 * Turns a theme's merged font config (tokens.fonts, shallow-merged with
 * config.theme.fontOverrides -- see generate.js) into the <head> tags and
 * theme-owned @font-face CSS needed to actually load it, per provider:
 *
 *   - "system"      no network request at all; the alias (--font-body etc.)
 *                   already resolves to a system font stack in tokens.colors.
 *   - "self-hosted" @font-face rules with a *relative* baseUrl (same-origin,
 *                   file://-safe, no preconnect needed) + a preload hint for
 *                   the body-regular weight to avoid FOIT.
 *   - "link"        same @font-face shape, but baseUrl is an *absolute*
 *                   origin (e.g. a font CDN) -- adds a preconnect hint.
 *                   This is the code path a site's own config.theme.
 *                   fontOverrides would use to point at a provider like
 *                   Google Fonts or a private CDN, without forking the
 *                   theme that declares which families/weights exist.
 *
 * `families` shape: { <role>: { family: '<css font-family value>', files: [
 *   { file: '<name>.woff2', weight: 400, style: 'normal' }, ... ] } }
 */
const headingWeight = 700;
const maxWeight = 1000;

function firstCssItem(value) {
    let quote = '';
    let depth = 0;
    for (let index = 0; index < value.length; index += 1) {
        const char = value[index];
        if (char === '\\') {
            index += 1;
        } else if (quote) {
            if (char === quote) quote = '';
        } else if (char === '"' || char === "'") {
            quote = char;
        } else if (char === '(') {
            depth += 1;
        } else if (char === ')') {
            depth -= 1;
        } else if (char === ',' && depth === 0) {
            return value.slice(0, index).trim();
        }
    }
    return value.trim();
}

const cssFamilyName = (family = '') => firstCssItem(family).replace(/^['"]|['"]$/g, '');

function resolveHeadingFamily(themeColors) {
    const seen = new Set();
    let value = firstCssItem(String(themeColors['--font-heading'] ?? ''));
    while (value.startsWith('var(')) {
        const variable = value.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/);
        if (!variable || seen.has(variable[1])) {
            return '';
        }
        const [, name, fallback] = variable;
        seen.add(name);
        value = firstCssItem(String(themeColors[name] ?? fallback ?? ''));
    }
    return cssFamilyName(value);
}

function weightForHeading(weight) {
    if (weight === 'normal') return 400;
    if (weight === 'bold') return headingWeight;

    const values = String(weight).trim().split(/\s+/).map(Number);
    const [min, max = min] = values;
    if (values.length > 2 || !(min >= 1 && max >= min && max <= maxWeight)) {
        return null;
    }
    return Math.min(max, Math.max(min, headingWeight));
}

export function buildFontTags(fonts, { preloadHeading = false, themeColors } = {}) {
    const provider = fonts?.provider || 'system';

    if (provider === 'system' || !fonts) {
        return { headExtras: [], themeFontFaceCss: '' };
    }

    const baseUrl = (fonts.baseUrl || '').replace(/\/+$/, '');
    const families = fonts.families || {};
    const isAbsolute = /^https?:\/\//i.test(baseUrl);

    const faceRules = [];
    const preloadTags = [];
    const preloadUrls = new Set();
    const headingFaces = [];
    const headingFamily = themeColors
        ? resolveHeadingFamily(themeColors)
        : cssFamilyName(families.heading?.family || families.body?.family);

    for (const def of Object.values(families)) {
        const familyCssName = cssFamilyName(def.family);
        for (const entry of def.files || []) {
            const url = baseUrl ? `${baseUrl}/${entry.file}` : entry.file;
            const weight = entry.weight || 400;
            const style = entry.style || 'normal';
            faceRules.push(
                `@font-face {\n` +
                    `    font-family: '${familyCssName}';\n` +
                    `    src: url('${url}') format('woff2');\n` +
                    `    font-weight: ${weight};\n` +
                    `    font-style: ${style};\n` +
                    `    font-display: swap;\n` +
                    `}`
            );

            // Preload just the first file we encounter (by convention, a
            // theme should list its body-regular weight first) -- preloading
            // every weight would itself become a render-blocking-adjacent
            // performance regression.
            if (!preloadUrls.size) {
                preloadUrls.add(url);
            }
            if (preloadHeading && headingFamily && familyCssName.toLowerCase() === headingFamily.toLowerCase() && style === 'normal') {
                const loadWeight = weightForHeading(weight);
                if (loadWeight !== null) {
                    // When descriptors tie, the browser tries the later face first.
                    headingFaces.unshift({ family: familyCssName, weight: loadWeight, url });
                }
            }
        }
    }

    const rank = ({ weight }) => weight >= headingWeight ? weight - headingWeight : maxWeight - weight;
    headingFaces.sort((a, b) => rank(a) - rank(b));
    const headingFace = headingFaces[0];
    let headingFont;
    if (headingFace) {
        const { family, weight, url } = headingFace;
        headingFont = { family, weight };
        preloadUrls.add(url);
    }
    for (const url of preloadUrls) {
        preloadTags.push(`    <link rel="preload" href="${url}" as="font" type="font/woff2" crossorigin>`);
    }

    const headExtras = [];
    if (provider === 'link' && isAbsolute) {
        const origin = new URL(baseUrl).origin;
        headExtras.push(`    <link rel="preconnect" href="${origin}" crossorigin>`);
    }
    headExtras.push(...preloadTags);

    return {
        headExtras,
        themeFontFaceCss: faceRules.join('\n\n'),
        headingFont,
    };
}
