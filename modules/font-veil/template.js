const minWaitMs = 400;
const maxWaitMs = 1000;
const fadeMs = 300;

const globalCss = `
html[data-font-veil] body::before {
    content: '';
    position: fixed;
    inset: 0;
    z-index: 1000;
    pointer-events: none;
    background: color-mix(in srgb, var(--bg-page) 55%, transparent);
    -webkit-backdrop-filter: blur(16px);
    backdrop-filter: blur(16px);
    animation: fontVeilTimeout ${fadeMs}ms ease ${maxWaitMs}ms both;
}
html[data-font-veil="ready"] body::before {
    animation: fontVeilReady ${fadeMs}ms ease both;
}
@keyframes fontVeilTimeout {
    to { opacity: 0; visibility: hidden; }
}
@keyframes fontVeilReady {
    to { opacity: 0; visibility: hidden; }
}
@media (prefers-reduced-motion: reduce) {
    html[data-font-veil] body::before {
        animation-duration: 1ms;
    }
}`;

// Register before paint and wait for the generated inline font faces to be parsed.
function headScript(headingFont) {
    const fontSpec = `${headingFont.weight} 1em ${JSON.stringify(headingFont.family)}`;
    const inlineSpec = JSON.stringify(fontSpec).replaceAll('<', '\\u003c');
    return `    <script>(function () {
    var root = document.documentElement;
    var start = performance.now();
    var timedOut = false;
    root.dataset.fontVeil = 'loading';
    document.addEventListener('animationstart', function (event) {
        if (event.animationName === 'fontVeilTimeout') timedOut = true;
    });

    function reveal() {
        if (!timedOut) {
            root.dataset.fontVeil = 'ready';
        }
    }

    function ready() {
        var wait = ${minWaitMs} - (performance.now() - start);
        if (wait > 0) {
            setTimeout(reveal, wait);
            return;
        }
        reveal();
    }

    document.addEventListener('DOMContentLoaded', function () {
        if (!document.fonts || !document.fonts.load) {
            ready();
            return;
        }
        document.fonts.load(${inlineSpec}).then(ready, ready);
    }, { once: true });
})();</script>`;
}

export function render({ config, headingFont }) {
    if (config.extensions?.['font-veil'] !== true || !headingFont) {
        return { html: '' };
    }

    return { html: '', headExtras: [headScript(headingFont)], globalCss };
}
