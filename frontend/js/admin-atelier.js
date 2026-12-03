/**
 * TimeCraft Admin Atelier — Shared Shell, Dropdown, Badge & Resilient API Controller
 */
(function () {
    if (window.__tcAdminAtelierInit) return;
    window.__tcAdminAtelierInit = true;

    function ensureBackdrop(shell) {
        if (!shell) return null;
        let bd = shell.querySelector('.tc-sidebar-backdrop');
        if (!bd) {
            bd = document.createElement('div');
            bd.className = 'tc-sidebar-backdrop';
            bd.addEventListener('click', window.tcCloseAdminSidebar);
            shell.appendChild(bd);
        }
        return bd;
    }

    window.tcCloseAdminSidebar = function () {
        const shell = document.querySelector('.tc-shell');
        if (shell) shell.classList.remove('sidebar-open');
    };

    window.tcToggleAdminSidebar = function () {
        const shell = document.querySelector('.tc-shell');
        if (!shell) return;
        if (window.innerWidth < 992) {
            ensureBackdrop(shell);
            shell.classList.toggle('sidebar-open');
        } else {
            shell.classList.toggle('sidebar-collapsed');
        }
    };

    function closeTopbarDropdowns(exceptEl) {
        document.querySelectorAll('.tc-topbar-dropdown.is-open').forEach(dd => {
            if (dd !== exceptEl) {
                dd.classList.remove('is-open');
                const btn = dd.querySelector('[aria-expanded]');
                if (btn) btn.setAttribute('aria-expanded', 'false');
            }
        });
    }

    function bindTopbarControls() {
        document.querySelectorAll('[data-tc-dropdown-toggle]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const parent = btn.closest('.tc-topbar-dropdown');
                if (!parent) return;
                const willOpen = !parent.classList.contains('is-open');
                closeTopbarDropdowns(parent);
                parent.classList.toggle('is-open', willOpen);
                btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            });
        });

        document.addEventListener('click', () => closeTopbarDropdowns(null));
    }

    /**
     * Semantically style status badges across all admin tables & ledgers
     * using muted luxury horology tones.
     */
    function decorateStatusBadges() {
        const badges = document.querySelectorAll('.badge-tc, .tc-status-badge');
        badges.forEach(el => {
            if (el.classList.contains('status-success') ||
                el.classList.contains('status-info') ||
                el.classList.contains('status-warning') ||
                el.classList.contains('status-danger')) {
                return;
            }
            const raw = (el.textContent || '').trim().toUpperCase();
            if (!raw) return;

            if (/(^PAID$|^CONFIRMED$|^DELIVERED$|^COMPLETED$|^ACTIVE$|^APPROVED$|^STOCK_IN$|^RESOLVED$|^SUCCESS$)/.test(raw)) {
                el.classList.add('status-success');
            } else if (/(^PROCESSING$|^SHIPPED$|^OUT_FOR_DELIVERY$|^PACKED$|^IN_TRANSIT$|^DISPATCHED$|^ADJUSTMENT$)/.test(raw)) {
                el.classList.add('status-info');
            } else if (/(^FAILED$|^CANCELLED$|^CANCELED$|^REFUNDED$|^REJECTED$|^STOCK_OUT$|^OUT_OF_STOCK$|^0 LEFT$|^1 LEFT$)/.test(raw)) {
                el.classList.add('status-danger');
            } else if (/(^PENDING$|^PLACED$|^LOW STOCK$|LEFT$|^REQUESTED$|^OPEN$|^COD$|^PARTIAL)/.test(raw)) {
                el.classList.add('status-warning');
            }
        });
    }

    window.addEventListener('resize', () => {
        if (window.innerWidth >= 992) window.tcCloseAdminSidebar();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            window.tcCloseAdminSidebar();
            closeTopbarDropdowns(null);
        }
    });

    // Resilient admin API client: 10s timeout & parallel Promise.allSettled helper
    window.TCAdmin = {
        async fetchWithTimeout(url, opts, timeoutMs) {
            const ms = typeof timeoutMs === 'number' ? timeoutMs : 10000;
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller && ms > 0 ? setTimeout(() => controller.abort(), ms) : null;
            try {
                const res = await fetch(url, Object.assign({
                    credentials: 'same-origin',
                    headers: { 'Accept': 'application/json' },
                    signal: controller ? controller.signal : undefined
                }, opts || {}));
                if (res.status === 401 || res.status === 403) {
                    const err = new Error('Admin session expired or unauthorized.');
                    err.status = res.status;
                    throw err;
                }
                if (!res.ok) {
                    const err = new Error('Request failed (' + res.status + ')');
                    err.status = res.status;
                    throw err;
                }
                return await res.json();
            } finally {
                if (timer) clearTimeout(timer);
            }
        },
        async loadParallel(urls, timeoutMs) {
            return Promise.allSettled(urls.map(u => this.fetchWithTimeout(u, {}, timeoutMs)));
        },
        decorateStatusBadges
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            bindTopbarControls();
            decorateStatusBadges();
        }, { once: true });
    } else {
        bindTopbarControls();
        decorateStatusBadges();
    }
})();
