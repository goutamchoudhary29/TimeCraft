/**
 * TimeCraft AI Horology Concierge Chat Widget
 * Floating obsidian + champagne-gold concierge drawer backed by POST /api/v1/chat.
 */
(function () {
    const STORAGE_KEY = 'tc_concierge_history';
    const MAX_STORED_MESSAGES = 16;
    const QUICK_PROMPTS = [
        { label: 'Automatic vs Quartz', prompt: 'What is the difference between Automatic and Quartz movements, and which should I choose?' },
        { label: 'Best Diver / Dress Watch', prompt: 'Recommend the best Diver or Dress watch style from TimeCraft for formal vs everyday wear.' },
        { label: 'Case Size & Warranty', prompt: 'How do I pick the right watch case size (36mm–44mm) and what warranty & insured shipping does TimeCraft include?' }
    ];

    const WELCOME_MESSAGE = {
        role: 'assistant',
        content: 'Welcome to the TimeCraft Horology Concierge. Ask about mechanical calibres, case proportions, lume & water resistance, or our complimentary insured delivery.'
    };

    let history = [];
    let isOpen = false;
    let isSending = false;
    let mounted = false;

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatMessageHtml(text) {
        return escapeHtml(text).replace(/\n/g, '<br>');
    }

    function loadHistory() {
        try {
            const raw = sessionStorage.getItem(STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return [];
            return parsed
                .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
                .slice(-MAX_STORED_MESSAGES);
        } catch {
            return [];
        }
    }

    function saveHistory() {
        try {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(-MAX_STORED_MESSAGES)));
        } catch {}
    }

    function getElements() {
        return {
            root: document.getElementById('tcConciergeRoot'),
            fab: document.getElementById('tcConciergeFab'),
            drawer: document.getElementById('tcConciergeDrawer'),
            messages: document.getElementById('tcConciergeMessages'),
            form: document.getElementById('tcConciergeForm'),
            input: document.getElementById('tcConciergeInput'),
            sendBtn: document.getElementById('tcConciergeSendBtn'),
            prompts: document.getElementById('tcConciergeQuickPrompts')
        };
    }

    function renderMessages() {
        const { messages } = getElements();
        if (!messages) return;

        const displayList = history.length ? history : [WELCOME_MESSAGE];
        messages.innerHTML = displayList.map(msg => `
            <div class="tc-concierge-msg ${msg.role === 'user' ? 'is-user' : 'is-assistant'}">
                <div class="tc-concierge-bubble">${formatMessageHtml(msg.content)}</div>
            </div>
        `).join('');

        if (isSending) {
            const typing = document.createElement('div');
            typing.className = 'tc-concierge-msg is-assistant tc-concierge-typing-row';
            typing.innerHTML = `
                <div class="tc-concierge-bubble tc-concierge-typing" aria-label="Concierge is composing a reply">
                    <span></span><span></span><span></span>
                </div>`;
            messages.appendChild(typing);
        }

        messages.scrollTop = messages.scrollHeight;
    }

    function setLoadingState(loading) {
        isSending = loading;
        const { input, sendBtn, prompts } = getElements();
        if (input) input.disabled = loading;
        if (sendBtn) {
            sendBtn.disabled = loading;
            sendBtn.textContent = loading ? '…' : 'Send';
        }
        if (prompts) {
            prompts.querySelectorAll('button').forEach(btn => {
                btn.disabled = loading;
            });
        }
        renderMessages();
    }

    async function sendMessage(rawText) {
        const text = String(rawText || '').trim();
        if (!text || isSending) return;

        const priorHistory = history.slice(-10).map(m => ({ role: m.role, content: m.content }));
        history.push({ role: 'user', content: text });
        saveHistory();

        const { input } = getElements();
        if (input) input.value = '';

        setLoadingState(true);

        try {
            const res = await fetch('/api/v1/chat', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify({
                    message: text,
                    history: priorHistory
                })
            });

            if (!res.ok) {
                throw new Error('Concierge service returned HTTP ' + res.status);
            }

            const data = await res.json();
            const replyText = (data && typeof data.reply === 'string' && data.reply.trim())
                ? data.reply.trim()
                : 'Our Horology Concierge is temporarily unavailable. Please explore our Shop archive or contact our boutique team.';

            history.push({ role: 'assistant', content: replyText });
            saveHistory();
        } catch (err) {
            history.push({
                role: 'assistant',
                content: 'I could not reach the concierge desk just now. Please try again in a moment, or explore our collections and Quick View tools.'
            });
            saveHistory();
        } finally {
            setLoadingState(false);
            const els = getElements();
            if (isOpen && els.input) {
                els.input.focus();
            }
        }
    }

    function open() {
        const { drawer, fab, input } = getElements();
        if (!drawer) return;
        isOpen = true;
        drawer.classList.add('open');
        drawer.setAttribute('aria-hidden', 'false');
        if (fab) {
            fab.classList.add('is-open');
            fab.setAttribute('aria-expanded', 'true');
        }
        renderMessages();
        setTimeout(() => {
            if (input && !isSending) input.focus();
        }, 160);
    }

    function close() {
        const { drawer, fab } = getElements();
        if (!drawer) return;
        isOpen = false;
        drawer.classList.remove('open');
        drawer.setAttribute('aria-hidden', 'true');
        if (fab) {
            fab.classList.remove('is-open');
            fab.setAttribute('aria-expanded', 'false');
        }
    }

    function toggle() {
        if (isOpen) close();
        else open();
    }

    function clearConversation() {
        if (isSending) return;
        history = [];
        try { sessionStorage.removeItem(STORAGE_KEY); } catch {}
        renderMessages();
    }

    function mount() {
        if (mounted || document.getElementById('tcConciergeRoot') || !document.body) return;
        mounted = true;
        history = loadHistory();

        const root = document.createElement('div');
        root.id = 'tcConciergeRoot';
        root.className = 'tc-concierge-root';
        root.innerHTML = `
            <button type="button" id="tcConciergeFab" class="tc-concierge-fab"
                    aria-label="Open TimeCraft Horology Concierge" aria-expanded="false" aria-controls="tcConciergeDrawer">
                <span class="tc-concierge-fab-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="8"></circle>
                        <polyline points="12 8 12 12 15 13.5"></polyline>
                        <line x1="9" y1="2" x2="15" y2="2"></line>
                        <line x1="9" y1="22" x2="15" y2="22"></line>
                    </svg>
                </span>
                <span class="tc-concierge-fab-label">Concierge</span>
            </button>

            <section id="tcConciergeDrawer" class="tc-concierge-drawer" role="dialog" aria-label="TimeCraft Horology Concierge" aria-hidden="true">
                <header class="tc-concierge-header">
                    <div>
                        <div class="tc-concierge-eyebrow">Maison Specialist</div>
                        <h2 class="tc-concierge-title">Horology Concierge</h2>
                    </div>
                    <div class="tc-concierge-header-actions">
                        <button type="button" id="tcConciergeClearBtn" class="tc-concierge-icon-btn" title="Clear conversation" aria-label="Clear conversation">Clear</button>
                        <button type="button" id="tcConciergeCloseBtn" class="tc-concierge-close-btn" title="Close concierge" aria-label="Close concierge">&times;</button>
                    </div>
                </header>

                <div id="tcConciergeQuickPrompts" class="tc-concierge-prompts" aria-label="Quick horology prompts">
                    ${QUICK_PROMPTS.map((item, idx) => `
                        <button type="button" class="tc-concierge-chip" data-prompt-idx="${idx}">
                            ${escapeHtml(item.label)}
                        </button>
                    `).join('')}
                </div>

                <div id="tcConciergeMessages" class="tc-concierge-messages" aria-live="polite"></div>

                <form id="tcConciergeForm" class="tc-concierge-form" novalidate>
                    <label for="tcConciergeInput" class="visually-hidden">Ask the Horology Concierge</label>
                    <input type="text" id="tcConciergeInput" class="tc-concierge-input"
                           placeholder="Ask about calibres, sizing, warranty…" maxlength="600" autocomplete="off">
                    <button type="submit" id="tcConciergeSendBtn" class="tc-concierge-send-btn">Send</button>
                </form>
            </section>
        `;
        document.body.appendChild(root);

        document.getElementById('tcConciergeFab')?.addEventListener('click', toggle);
        document.getElementById('tcConciergeCloseBtn')?.addEventListener('click', close);
        document.getElementById('tcConciergeClearBtn')?.addEventListener('click', clearConversation);

        document.getElementById('tcConciergeQuickPrompts')?.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-prompt-idx]');
            if (!btn || isSending) return;
            const item = QUICK_PROMPTS[Number(btn.dataset.promptIdx)];
            if (item) sendMessage(item.prompt);
        });

        document.getElementById('tcConciergeForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const { input } = getElements();
            if (input) sendMessage(input.value);
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && isOpen) {
                close();
            }
        });

        renderMessages();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mount);
    } else {
        mount();
    }

    window.TCConcierge = {
        mount,
        open,
        close,
        toggle,
        clearConversation
    };
})();
