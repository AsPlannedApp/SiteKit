/* modules/talks/client.js Reads its data from the <script type="application/json"
 * id="talks-data"> tag template.js embeds (paths already resolved to
 * /assets/talks/... or external URLs -- no ctx knowledge needed here). */

(function () {
    const dataEl = document.getElementById('talks-data');
    if (!dataEl) return;

    const talks = JSON.parse(dataEl.textContent);
    let activeTalkIndex = 0;
    let coverVersion = 0;
    let lastCover;
    const thumbnails = [];

    function actionIcon(label) {
        const l = label.toLowerCase();
        if (l.includes('podcast')) return 'ti-microphone-2';
        if (l.includes('youtube') || l.includes('watch')) return 'ti-brand-youtube';
        if (l.includes('download') || l.includes('presentation')) return 'ti-download';
        if (l.includes('article') || l.includes('read')) return 'ti-article';
        return 'ti-arrow-up-right';
    }

    // Real YouTube thumbnails (i.ytimg.com), webp-first with a quality/format
    // fallback chain.
    function getYoutubeCoverCandidates(videoId, files) {
        files = files || ['maxresdefault', 'hq720', 'sddefault', 'hqdefault', 'mqdefault', 'default'];
        const candidates = [];
        files.forEach((file) => {
            candidates.push({ url: `https://i.ytimg.com/vi_webp/${videoId}/${file}.webp`, tiny: file === 'default' });
            candidates.push({ url: `https://i.ytimg.com/vi/${videoId}/${file}.jpg`, tiny: file === 'default' });
        });
        return candidates;
    }

    function decodeImage(src, minWidth = 0) {
        return new Promise((resolve) => {
            const image = new Image();
            image.onerror = () => resolve(null);
            image.onload = async () => {
                if (image.naturalWidth <= minWidth) {
                    resolve(null);
                    return;
                }
                try {
                    if (image.decode) await image.decode();
                    resolve(image);
                } catch {
                    resolve(null);
                }
            };
            image.src = src;
        });
    }

    async function loadYoutubeCover(videoId, files, isCurrent = () => true) {
        for (const candidate of getYoutubeCoverCandidates(videoId, files)) {
            if (!isCurrent()) return null;
            // Unavailable higher resolutions can return small grey images instead of a 404.
            const image = await decodeImage(candidate.url, candidate.tiny ? 0 : 120);
            if (image) return image;
        }
        return null;
    }

    function prepareCover(cover, talk, preview, version) {
        const isCurrent = () => version === coverVersion && !cover.querySelector('iframe');
        const sameTalk = lastCover?.index === activeTalkIndex;
        let currentImage;
        let quality = sameTalk ? lastCover.quality : 0;
        if (lastCover && (sameTalk || talk.thumb || talk.img || talk.videoId)) {
            currentImage = lastCover.image;
            currentImage.alt = sameTalk ? talk.title : '';
            cover.prepend(currentImage);
        }

        function show(image, rank) {
            if (!image || !isCurrent() || rank < quality) return;
            if (rank === quality && image.naturalWidth <= currentImage.naturalWidth) return;
            image.alt = talk.title;
            if (currentImage) {
                currentImage.replaceWith(image);
            } else {
                cover.prepend(image);
            }
            currentImage = image;
            lastCover = { image, index: activeTalkIndex, quality: rank };
            quality = rank;
        }

        async function showThumbnail() {
            if (!preview) return;
            preview.image.loading = 'eager';
            const thumbnail = preview.image.naturalWidth ? preview.image : await preview.ready;
            if (!thumbnail) return;
            if (!isCurrent() || quality >= 1) return;
            const src = thumbnail.currentSrc || thumbnail.src;
            if (src) show(await decodeImage(src), 1);
        }

        async function upgrade() {
            const authoredImage = talk.img ? await decodeImage(talk.img) : null;
            if (authoredImage || !talk.videoId || !isCurrent()) {
                show(authoredImage, 2);
                return;
            }
            const files = window.matchMedia('(max-width: 640px)').matches
                ? ['sddefault', 'hqdefault', 'mqdefault', 'default']
                : undefined;
            const image = await loadYoutubeCover(talk.videoId, files, isCurrent);
            show(image, image?.naturalWidth <= 120 ? 0.5 : 2);
        }

        Promise.all([showThumbnail(), upgrade()]).then(() => {
            if (!isCurrent() || quality) return;
            currentImage?.remove();
            lastCover = undefined;
        });
    }

    function playInline(cover, videoId, title) {
        if (cover.querySelector('iframe')) return; // already playing, avoid restarting

        coverVersion += 1;
        cover.innerHTML = '';

        const iframe = document.createElement('iframe');
        iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`;
        iframe.title = title || 'YouTube video';
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        iframe.allowFullscreen = true;
        iframe.loading = 'lazy';
        iframe.style.cssText = 'width:100%;height:100%;border:0;display:block';

        cover.appendChild(iframe);
    }

    function renderTalks() {
        const stage = document.getElementById('talks-player-stage');
        const titleEl = document.getElementById('talks-player-title');
        const actionsEl = document.getElementById('talks-player-actions');
        const railEl = document.getElementById('talks-rail-inner');

        if (!stage || !titleEl || !actionsEl || !railEl) return;

        const talk = talks[activeTalkIndex];

        const version = ++coverVersion;
        const preview = thumbnails[activeTalkIndex];
        stage.replaceChildren();

        for (const [index, row] of Array.from(railEl.children).entries()) {
            row.classList.toggle('is-active', index === activeTalkIndex);
            row.setAttribute('aria-pressed', String(index === activeTalkIndex));
        }

        if (talk.videoId) {
            const cover = document.createElement('div');
            cover.className = 'talks-player__cover';
            cover.setAttribute('role', 'button');
            cover.setAttribute('tabindex', '0');
            cover.setAttribute('aria-label', `Play ${talk.title}`);

            const play = document.createElement('span');
            play.className = 'talks-player__play';
            play.setAttribute('aria-hidden', 'true');
            play.innerHTML = '<span></span>';
            cover.appendChild(play);

            const open = () => playInline(cover, talk.videoId, talk.title);
            cover.addEventListener('click', open);
            cover.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    open();
                }
            });

            stage.appendChild(cover);
            prepareCover(cover, talk, preview, version);
        } else if (talk.href) {
            const cover = document.createElement('a');
            cover.className = 'talks-player__cover';
            cover.href = talk.href;
            cover.target = '_blank';
            cover.rel = 'noopener noreferrer';
            cover.setAttribute('aria-label', `Open ${talk.title}`);

            const overlay = document.createElement('span');
            overlay.className = 'talks-player__play talks-player__play--link';
            overlay.setAttribute('aria-hidden', 'true');
            overlay.innerHTML = '<i class="ti ti-arrow-up-right"></i>';
            cover.appendChild(overlay);

            stage.appendChild(cover);
            prepareCover(cover, talk, preview, version);
        }

        titleEl.textContent = talk.title;

        actionsEl.innerHTML = '';
        (talk.actions || []).forEach((action) => {
            const link = document.createElement('a');
            link.className = 'btn btn-ghost btn-sm';
            link.href = action.href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.title = action.label;
            link.setAttribute('aria-label', action.label);

            const icon = document.createElement('i');
            icon.className = `ti ${actionIcon(action.label)}`;
            icon.setAttribute('aria-hidden', 'true');
            const label = document.createElement('span');
            label.setAttribute('data-act-label', '');
            label.textContent = action.label;
            link.append(icon, label);
            actionsEl.appendChild(link);
        });
    }

    function setupTalks() {
        const railEl = document.getElementById('talks-rail-inner');
        if (!talks.length || !railEl) return;

        talks.forEach((item, index) => {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'talks-rail__item';

            const thumbWrap = document.createElement('div');
            thumbWrap.className = 'talks-rail__thumb';
            const thumbImg = document.createElement('img');
            thumbImg.alt = item.title;
            const ready = new Promise((resolve) => {
                thumbImg.onload = () => resolve(thumbImg);
                async function fallbackThumbnail() {
                    if (!item.videoId) {
                        resolve(null);
                        return;
                    }
                    thumbImg.onerror = () => resolve(null);
                    const image = await loadYoutubeCover(item.videoId, ['mqdefault', 'hqdefault', 'sddefault', 'default']);
                    if (image) {
                        thumbImg.src = image.src;
                    } else {
                        resolve(null);
                    }
                }
                if (item.thumb || item.img) {
                    thumbImg.loading = 'lazy';
                    thumbImg.onerror = fallbackThumbnail;
                    thumbImg.src = item.thumb || item.img;
                } else {
                    fallbackThumbnail();
                }
            });
            thumbnails.push({ image: thumbImg, ready });
            thumbWrap.appendChild(thumbImg);

            const titleDiv = document.createElement('div');
            titleDiv.className = 'talks-rail__title';
            titleDiv.textContent = item.title;

            row.appendChild(thumbWrap);
            row.appendChild(titleDiv);

            row.addEventListener('click', () => {
                activeTalkIndex = index;
                renderTalks();
            });

            railEl.appendChild(row);
        });
        renderTalks();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', setupTalks);
    } else {
        setupTalks();
    }
})();
