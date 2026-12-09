/* core-assets client.js: generic, always-shipped browser behaviors that don't
 * belong to any single content module. Kept deliberately small;
 * image-fallback / download-dropdown wiring join here as the modules that
 * need them land (press, code-activity). */

function setupInitialAnchor() {
    if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') return;
    const hash = location.hash;
    if (!hash) return;

    let target;
    try {
        target = document.getElementById(decodeURIComponent(hash.slice(1)));
    } catch {
        return;
    }
    if (!target) return;

    let cancelled = false;
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange', 'pagehide'];
    const cleanup = () => events.forEach((event) => window.removeEventListener(event, cancel));
    const cancel = () => { cancelled = true; cleanup(); };
    events.forEach((event) => window.addEventListener(event, cancel, { passive: true }));

    window.addEventListener('pageshow', async (event) => {
        if (event.persisted || cancelled) {
            cancel();
            return;
        }
        if (document.fonts) await document.fonts.ready;
        // Wait for the sticky header measurement and the navigation mode update.
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        if (!cancelled && location.hash === hash) {
            if (target === document.body) {
                window.scrollTo({ top: 0, behavior: 'instant' });
            } else {
                target.scrollIntoView({ block: 'start', behavior: 'instant' });
            }
        }
        cleanup();
    }, { once: true });
}

setupInitialAnchor();

function setupRevealOnScroll() {
    const items = document.querySelectorAll('[data-rv]');
    if (!items.length) return;

    if (!('IntersectionObserver' in window)) {
        items.forEach((el) => el.classList.add('rv-in'));
        return;
    }

    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('rv-in');
                    observer.unobserve(entry.target);
                }
            });
        },
        { threshold: 0.12 }
    );

    items.forEach((el) => observer.observe(el));

    // Fallback: force-reveal everything after 3s regardless (e.g. an element
    // that never scrolls into view on a short page).
    setTimeout(() => items.forEach((el) => el.classList.add('rv-in')), 3000);
}

function setupStickyHeaderOffset() {
    const header = document.querySelector('.site-header');
    if (!header) return;

    const setHeight = (height) => document.documentElement.style.setProperty('--header-h', `${height - 24}px`);

    if ('ResizeObserver' in window) {
        new ResizeObserver((entries) => {
            const entry = entries[0];
            const box = entry?.borderBoxSize;
            const height = Array.isArray(box) ? box[0]?.blockSize : box?.blockSize;
            setHeight(height || entry.contentRect.height);
        }).observe(header);
    } else {
        const sync = () => setHeight(header.offsetHeight);
        sync();
        window.addEventListener('resize', sync, { passive: true });
    }
}

function initCoreAssets() {
    setupStickyHeaderOffset();
    setupRevealOnScroll();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCoreAssets);
} else {
    initCoreAssets();
}
