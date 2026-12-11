(function () {
    var nav = document.querySelector('.site-nav');
    var headerInner = document.querySelector('.site-header__inner');
    if (!nav || !headerInner) return;

    var links = Array.from(nav.querySelectorAll('a'));
    var destinations = links.map(function (link) {
        var section = document.getElementById(link.getAttribute('href').slice(1));
        return { link: link, section: section, rule: section?.querySelector('.section-head') || section };
    }).filter(function (destination) { return destination.section; });
    var canUseIcons = links.length > 0 && links.every(function (link) {
        return Boolean(link.querySelector('[data-nav-icon]'));
    });
    var frame = 0;
    var activeFrame = 0;
    var currentLink;
    var requestedDestination;
    var wasAtBottom = false;

    function isAtBottom(scroller) {
        return scroller.scrollTop > 1 && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1;
    }

    function syncActiveLink() {
        activeFrame = 0;
        var scroller = document.scrollingElement;
        var viewportEdge = headerInner.parentElement.getBoundingClientRect().bottom + 2;
        var atBottom = isAtBottom(scroller);
        if (!atBottom && (wasAtBottom || requestedDestination?.rule.getBoundingClientRect().top <= viewportEdge)) {
            requestedDestination = undefined;
        }
        wasAtBottom = atBottom;
        // A fragment near the end can settle at the scroll limit before its
        // heading reaches the header. Keep that destination until scrolling resumes.
        var current = atBottom ? requestedDestination || destinations.at(-1) : destinations.findLast(function (destination) {
            return destination.rule.getBoundingClientRect().top <= viewportEdge;
        });
        var nextLink = scroller.scrollTop > 1 ? current?.link : undefined;
        if (nextLink === currentLink) return;
        if (currentLink) currentLink.removeAttribute('aria-current');
        if (nextLink) nextLink.setAttribute('aria-current', 'location');
        currentLink = nextLink;
    }

    function scheduleActiveLink() {
        if (!activeFrame) activeFrame = requestAnimationFrame(syncActiveLink);
    }

    function trackFragment(hash) {
        requestedDestination = destinations.find(function (destination) { return destination.link.hash === hash; });
        wasAtBottom = false;
        scheduleActiveLink();
    }

    function releaseFragment() {
        if (!requestedDestination) return;
        requestedDestination = undefined;
        scheduleActiveLink();
    }

    function interruptFragment() {
        if (!isAtBottom(document.scrollingElement)) releaseFragment();
    }

    function syncNavigationMode() {
        frame = 0;
        if (!canUseIcons) return;
        // Measure and apply the mode before the next paint.
        nav.classList.remove('is-icons-only');
        var shouldUseIcons = nav.scrollWidth > nav.clientWidth + 1;
        nav.classList.toggle('is-icons-only', shouldUseIcons);
    }

    function scheduleSync() {
        if (frame) cancelAnimationFrame(frame);
        frame = requestAnimationFrame(syncNavigationMode);
        scheduleActiveLink();
    }

    if ('ResizeObserver' in window) {
        var lastWidth;
        new ResizeObserver(function (entries) {
            var width = entries[0].contentRect.width;
            if (width === lastWidth) return;
            lastWidth = width;
            scheduleSync();
        }).observe(headerInner);
        var sectionObserver = new ResizeObserver(scheduleActiveLink);
        sectionObserver.observe(document.body);
        destinations.forEach(function (destination) { sectionObserver.observe(destination.section); });
    }

    window.addEventListener('resize', scheduleSync, { passive: true });
    window.addEventListener('scroll', scheduleActiveLink, { passive: true });
    window.addEventListener('pageshow', scheduleActiveLink);
    window.addEventListener('hashchange', function () {
        // Back/forward restores a viewport that can differ from its original fragment.
        if (location.hash !== requestedDestination?.link.hash) releaseFragment();
    });
    document.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        var link = event.target.closest('a[href^="#"]');
        if (link) trackFragment(link.hash);
    });
    document.addEventListener('sitekit:anchor-aligned', function () { trackFragment(location.hash); });
    window.addEventListener('wheel', function (event) {
        if (event.deltaY) interruptFragment();
    });
    window.addEventListener('touchmove', interruptFragment, { passive: true });
    window.addEventListener('scrollend', interruptFragment);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleSync);
    if (performance.getEntriesByType('navigation')[0]?.type === 'navigate') trackFragment(location.hash);
    scheduleSync();
})();
