/**
 * Phones narrower than this lay the page out at this width and the browser shrinks it to fit,
 * instead of panning sideways (a 320px phone shows the 360px layout at 89%). Matches the body's
 * min-width in modules/core-assets/styles/base.css.
 */
export const MIN_LAYOUT_WIDTH = 360;

/**
 * Sets the viewport for this phone, and again when it turns or its split-screen pane changes.
 * html-shell inlines it into the head to run before the first paint, so it uses no outer names.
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
        const screenWidth = landscape ? Math.max(...sides) : Math.min(...sides);
        // In split screen the browser has only part of the screen; its window says how much.
        const width = window.outerWidth > 0 ? Math.min(screenWidth, window.outerWidth) : screenWidth;
        const content = width < floor ? `width=${floor}` : 'width=device-width, initial-scale=1';
        if (meta.getAttribute('content') !== content) {
            meta.setAttribute('content', content);
        }
    }

    apply();
    window.addEventListener('orientationchange', apply);
    window.addEventListener('resize', apply);
}
