(function () {
    var nav = document.querySelector('.site-nav');
    var headerInner = document.querySelector('.site-header__inner');
    if (!nav || !headerInner) return;

    var links = Array.from(nav.querySelectorAll('a'));
    var destinations = links.map(function (link) {
        return { link: link, section: document.getElementById(link.getAttribute('href').slice(1)) };
    }).filter(function (destination) { return destination.section; });
    var canUseIcons = links.length > 0 && links.every(function (link) {
        return Boolean(link.querySelector('[data-nav-icon]'));
    });
    var frame = 0;
    var activeFrame = 0;
    var currentLink;

    function syncActiveLink() {
        activeFrame = 0;
        var scroller = document.scrollingElement;
        var viewportEdge = headerInner.parentElement.getBoundingClientRect().bottom + 1;
        var atBottom = scroller.scrollTop > 1 &&
            scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1;
        var current = atBottom ? destinations.at(-1) : destinations.findLast(function (destination) {
            return destination.section.getBoundingClientRect().top <= viewportEdge;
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
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleSync);
    scheduleSync();
})();
