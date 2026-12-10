/* core-assets client.js: generic, always-shipped browser behaviors that don't
 * belong to any single content module. Kept deliberately small;
 * image-fallback / download-dropdown wiring join here as the modules that
 * need them land (press, code-activity). */

function setupIconPlaceholders() {
    const root = document.documentElement;
    if (getComputedStyle(root).getPropertyValue('--sitekit-icon-placeholders').trim() !== '1') return;
    if (!document.fonts || typeof document.fonts.load !== 'function') return;

    // Placeholders don't use Tabler, so request it explicitly. fonts.ready
    // alone could resolve without downloading the otherwise-unused font.
    document.fonts.load('1em "tabler-icons"').then((faces) => {
        if (faces.length && faces.every((face) => face.status === 'loaded')) {
            root.classList.add('sitekit-icons-ready');
        }
    }).catch(() => {
        // The CSS placeholders remain usable when the font cannot load.
    });
}

setupIconPlaceholders();

function setupInitialAnchor() {
    const navigation = performance.getEntriesByType('navigation')[0];
    if (navigation?.type === 'back_forward') return;
    const isReload = navigation?.type === 'reload';
    const hash = location.hash;
    if (!hash || hash.includes(':~:') || navigation?.name.split('#')[1]?.includes(':~:')) return;

    let target;
    try {
        target = document.getElementById(decodeURIComponent(hash.slice(1)));
    } catch {
        return;
    }
    if (!target) return;

    let cancelled = false;
    let anchorScrollY;
    const anchorTolerance = 64;
    const nearAnchor = () => Math.abs(target === document.body ? window.scrollY : target.getBoundingClientRect().top) <= anchorTolerance;
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange', 'pagehide'];
    const cleanup = () => {
        events.forEach((event) => window.removeEventListener(event, cancel));
        window.removeEventListener('scroll', watchScroll);
    };
    const cancel = () => { cancelled = true; cleanup(); };
    const watchScroll = () => {
        if (anchorScrollY === undefined && nearAnchor()) {
            anchorScrollY = window.scrollY;
        } else if (anchorScrollY !== undefined &&
            (!nearAnchor() || Math.abs(window.scrollY - anchorScrollY) > anchorTolerance)) {
            cancel();
        }
    };
    events.forEach((event) => window.addEventListener(event, cancel, { passive: true }));
    const watchViewport = () => window.addEventListener('scroll', watchScroll, { passive: true });
    const afterLayout = () => new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (!isReload) watchViewport();

    window.addEventListener('pageshow', async (event) => {
        if (event.persisted || cancelled) {
            cancel();
            return;
        }
        if (isReload) {
            // History restoration can emit scroll after pageshow on reload.
            await afterLayout();
            if (cancelled) return;
            watchViewport();
        }
        watchScroll();
        if (document.fonts) await document.fonts.ready;
        // Wait for the sticky header measurement and the navigation mode update.
        await afterLayout();
        // Direct links already use native fragment scrolling. Only adjust a
        // nearby target so a scrollbar drag or text match elsewhere wins.
        const mayAlign = nearAnchor() || isReload;
        if (!cancelled && mayAlign && location.hash === hash) {
            if (target === document.body) {
                window.scrollTo({ top: 0, behavior: 'instant' });
            } else {
                target.scrollIntoView({ block: 'start', behavior: 'instant' });
                target.dispatchEvent(new Event('sitekit:anchor-aligned', { bubbles: true }));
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
