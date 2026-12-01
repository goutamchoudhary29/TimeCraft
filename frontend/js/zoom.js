/**
 * TimeCraft Reusable Cursor-Following Image Zoom (Magnifier) Component
 * - Binds cleanly once per watch image without duplicate listeners or floating boxes
 * - Desktop hover: smooth cursor-following zoom (default 1.9x) + Full Zoom toggle (2.8x)
 * - Uses container getBoundingClientRect() + requestAnimationFrame for zero-jitter tracking
 * - Mobile/tablet (<= 768px): tap-to-zoom & tap-again to reset without blocking scroll
 * - Auto-observes dynamically injected cards, Quick View modals, Compare trays, & PDP galleries
 */
(function () {
    const DEFAULT_SCALE = 1.9;
    const FULL_SCALE = 2.8;
    const DEFAULT_TRANSITION = 'opacity 0.25s ease, transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
    const DEFAULT_SELECTOR = [
        '.tc-watch-media img',
        '.tc-card-img-primary',
        '#pdpMainImage',
        '.tc-recent-card img',
        '.tc-celebrity-frame img',
        '.tc-brand-banner img',
        '[data-tc-zoom-img]'
    ].join(', ');

    const containerStates = new WeakMap();
    const boundImages = new WeakSet();
    let globalObserver = null;
    let scanScheduled = false;

    function clamp(val, min, max) {
        return val < min ? min : (val > max ? max : val);
    }

    function isTouchOrCompactViewport() {
        if (window.innerWidth <= 768) return true;
        return Boolean(window.matchMedia && window.matchMedia('(hover: none)').matches);
    }

    function shouldSkipImage(img) {
        if (!img || img.nodeType !== 1 || img.tagName !== 'IMG') return true;
        if (img.dataset.tcZoom === 'off') return true;
        if (img.classList.contains('tc-pdp-thumb') || img.classList.contains('tc-logo-mark')) return true;
        if (img.closest('#pdpThumbsBar') || img.closest('.tc-compare-thumb')) return true;
        return false;
    }

    function resolveContainer(img, containerSelector) {
        if (containerSelector) {
            const explicit = img.closest(containerSelector);
            if (explicit) return explicit;
        }
        return (
            img.closest('.tc-watch-media') ||
            img.closest('.tc-recent-media') ||
            img.closest('.tc-compare-preview-frame') ||
            img.closest('.tc-celebrity-frame') ||
            img.closest('.tc-brand-banner') ||
            img.parentElement
        );
    }

    function prepareContainer(container) {
        container.classList.add('tc-zoom-container');
        container.style.overflow = 'hidden';
        const computedPos = window.getComputedStyle ? window.getComputedStyle(container).position : '';
        if (!computedPos || computedPos === 'static') {
            container.style.position = 'relative';
        }
    }

    function prepareImage(img, settings) {
        img.classList.add('tc-zoom-img');
        img.dataset.tcZoomBound = 'true';
        img.style.transition = settings.transition;
        img.style.willChange = 'transform';
        if (!img.style.transformOrigin) {
            img.style.transformOrigin = 'center center';
        }
        if (!img.style.transform) {
            img.style.transform = 'scale(1)';
        }
        boundImages.add(img);
    }

    function shouldRenderToggle(img, container, settings) {
        if (settings.showToggle === false || img.dataset.zoomToggle === 'false') return false;
        const rect = container.getBoundingClientRect();
        if (rect.width > 0 && rect.width < 120) return false;
        return true;
    }

    function hasDirectToggle(container) {
        return Array.prototype.some.call(
            container.children || [],
            (child) => child.classList && child.classList.contains('tc-zoom-toggle')
        );
    }

    function attachContainerController(container, img, settings) {
        let state = containerStates.get(container);
        if (state) {
            state.img = img;
            state.settings = settings;
            return;
        }

        state = {
            img,
            settings,
            hovered: false,
            fullZoom: false,
            mobileScale: 0,
            rafId: 0,
            pendingX: 0,
            pendingY: 0,
            toggleBtn: null
        };
        containerStates.set(container, state);

        function activeImage() {
            if (state.img && container.contains(state.img)) return state.img;
            const fallback = container.querySelector('img.tc-zoom-img') || container.querySelector('img');
            state.img = fallback;
            return fallback;
        }

        function syncClasses(isZoomed) {
            container.classList.toggle('is-zoomed', Boolean(isZoomed));
            container.classList.toggle('is-full-zoom', Boolean(state.fullZoom));
            if (state.toggleBtn) {
                state.toggleBtn.classList.toggle('is-full-zoom', Boolean(state.fullZoom));
                state.toggleBtn.setAttribute('aria-pressed', state.fullZoom ? 'true' : 'false');
                state.toggleBtn.title = state.fullZoom
                    ? 'Exit Full Zoom (return to standard inspection)'
                    : 'Full Zoom Inspection (' + state.settings.fullScale + 'x)';
            }
        }

        function applyScale(scaleFactor) {
            const target = activeImage();
            if (!target) return;
            target.style.transform = 'scale(' + scaleFactor + ')';
            syncClasses(scaleFactor > 1);
        }

        function updateOriginNow(clientX, clientY) {
            const target = activeImage();
            if (!target) return;
            const rect = container.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const xPct = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
            const yPct = clamp(((clientY - rect.top) / rect.height) * 100, 0, 100);
            target.style.transformOrigin = xPct.toFixed(2) + '% ' + yPct.toFixed(2) + '%';
        }

        function scheduleOrigin(clientX, clientY) {
            state.pendingX = clientX;
            state.pendingY = clientY;
            if (state.rafId) return;
            state.rafId = window.requestAnimationFrame(() => {
                state.rafId = 0;
                if (state.hovered || state.mobileScale > 1) {
                    updateOriginNow(state.pendingX, state.pendingY);
                }
            });
        }

        function resetZoom() {
            if (state.rafId) {
                window.cancelAnimationFrame(state.rafId);
                state.rafId = 0;
            }
            state.hovered = false;
            state.fullZoom = false;
            state.mobileScale = 0;
            const target = activeImage();
            if (target) {
                target.style.transform = 'scale(1)';
                target.style.transformOrigin = 'center center';
            }
            syncClasses(false);
        }

        container.addEventListener('mouseenter', (e) => {
            if (isTouchOrCompactViewport()) return;
            state.hovered = true;
            updateOriginNow(e.clientX, e.clientY);
            applyScale(state.fullZoom ? state.settings.fullScale : state.settings.scale);
        });

        container.addEventListener('mousemove', (e) => {
            if (isTouchOrCompactViewport() || !state.hovered) return;
            scheduleOrigin(e.clientX, e.clientY);
        });

        container.addEventListener('mouseleave', () => {
            if (isTouchOrCompactViewport()) return;
            resetZoom();
        });

        container.addEventListener('click', (e) => {
            if (!isTouchOrCompactViewport()) return;
            if (e.target.closest('button, .tc-card-frosted-bar, .tc-zoom-toggle, .tc-lume-toggle-btn, input, select')) {
                return;
            }
            e.preventDefault();
            e.stopPropagation();

            if (state.mobileScale === 0) {
                if (typeof e.clientX === 'number' && typeof e.clientY === 'number' && (e.clientX || e.clientY)) {
                    updateOriginNow(e.clientX, e.clientY);
                } else {
                    const target = activeImage();
                    if (target) target.style.transformOrigin = 'center center';
                }
                state.mobileScale = state.settings.scale;
                state.fullZoom = false;
                applyScale(state.mobileScale);
            } else {
                resetZoom();
            }
        });

        if (shouldRenderToggle(img, container, settings) && !hasDirectToggle(container)) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tc-zoom-toggle';
            btn.title = 'Full Zoom Inspection (' + settings.fullScale + 'x)';
            btn.setAttribute('aria-label', 'Toggle full zoom inspection');
            btn.setAttribute('aria-pressed', 'false');
            btn.innerHTML = '<span aria-hidden="true">&#128269;</span>';
            container.appendChild(btn);
            state.toggleBtn = btn;

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();

                if (isTouchOrCompactViewport()) {
                    if (state.mobileScale >= state.settings.fullScale) {
                        resetZoom();
                    } else {
                        const target = activeImage();
                        if (target && !target.style.transformOrigin) {
                            target.style.transformOrigin = 'center center';
                        }
                        state.fullZoom = true;
                        state.mobileScale = state.settings.fullScale;
                        applyScale(state.settings.fullScale);
                    }
                    return;
                }

                state.fullZoom = !state.fullZoom;
                state.hovered = true;
                const target = activeImage();
                if (target && (!target.style.transformOrigin || target.style.transformOrigin === 'center center')) {
                    updateOriginNow(e.clientX, e.clientY);
                }
                applyScale(state.fullZoom ? state.settings.fullScale : state.settings.scale);
            });
        }
    }

    function initZoom(selector, opts) {
        const settings = Object.assign({
            containerSelector: null,
            scale: DEFAULT_SCALE,
            fullScale: FULL_SCALE,
            transition: DEFAULT_TRANSITION,
            showToggle: true
        }, opts || {});

        const root = (opts && opts.root && opts.root.querySelectorAll) ? opts.root : document;
        const images = root.querySelectorAll(selector || DEFAULT_SELECTOR);

        images.forEach((img) => {
            if (shouldSkipImage(img)) return;
            const container = resolveContainer(img, settings.containerSelector);
            if (!container) return;

            prepareContainer(container);
            prepareImage(img, settings);
            attachContainerController(container, img, settings);
        });
    }

    function refresh(root) {
        initZoom(DEFAULT_SELECTOR, { root: root || document });
    }

    function scheduleScan() {
        if (scanScheduled) return;
        scanScheduled = true;
        window.requestAnimationFrame(() => {
            scanScheduled = false;
            refresh(document);
        });
    }

    function observe() {
        if (globalObserver || typeof MutationObserver === 'undefined') return;
        const startObserver = () => {
            if (globalObserver || !document.body) return;
            globalObserver = new MutationObserver((mutations) => {
                for (let i = 0; i < mutations.length; i++) {
                    const added = mutations[i].addedNodes;
                    for (let j = 0; j < added.length; j++) {
                        const node = added[j];
                        if (node.nodeType === 1 && (node.tagName === 'IMG' || node.querySelector('img'))) {
                            scheduleScan();
                            return;
                        }
                    }
                }
            });
            globalObserver.observe(document.body, { childList: true, subtree: true });
        };

        if (document.body) {
            startObserver();
        } else {
            document.addEventListener('DOMContentLoaded', startObserver, { once: true });
        }
    }

    function boot() {
        refresh(document);
        observe();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    window.TCZoom = {
        initZoom,
        refresh,
        observe
    };
})();
