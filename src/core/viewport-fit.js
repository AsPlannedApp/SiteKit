/**
 * Phones narrower than this lay the page out at this width and the browser shrinks it to fit,
 * instead of panning sideways (a 320px phone shows the 375px layout at 85%). Matches the body's
 * min-width in modules/core-assets/styles/base.css.
 */
export const MIN_LAYOUT_WIDTH = 375;

/**
 * Sets the viewport for this phone, and again when it turns. html-shell inlines it into the head
 * to run before the first paint, so it uses no outer names.
 */
export function fitViewport(floor) {
    function apply() {
        const meta = document.querySelector('meta[name="viewport"]');
        if (!meta) {
            return;
        }

        // Screen sizes don't turn with the phone on iOS: pick the side the orientation uses.
        const sides = [window.screen.width, window.screen.height];
        const landscape = window.matchMedia('(orientation: landscape)').matches;
        const width = landscape ? Math.max(...sides) : Math.min(...sides);
        const content = width < floor ? `width=${floor}` : 'width=device-width, initial-scale=1';
        if (meta.getAttribute('content') !== content) {
            meta.setAttribute('content', content);
        }
    }

    apply();
    window.addEventListener('orientationchange', apply);
}
