/**
 * IntelliClass — frontend/js/messages.js
 *
 * SHARED MESSAGING COMPONENT — used by student, faculty, and admin dashboards.
 *
 * Exposes: window.IntelliClassMessages.init(containerEl)
 *
 * Renders inside the given container:
 *   - Tab bar: Inbox | Sent | Compose
 *   - Inbox list (with unread indicator)
 *   - Sent list
 *   - Compose form (with role-aware recipient dropdown)
 *   - Message detail view
 *
 * Polls /api/messages/unread-count every 60 seconds (lightweight — no WebSockets).
 *
 * All API calls go through the existing apiFetch() helper in api.js.
 */

(function () {
    "use strict";

    const { apiFetch } = window.IntelliClassAuth;

    let pollTimer = null;
    let activeTab = "inbox";
    let currentContainer = null;
    let recipientsCache = null;

    /* =========================================================
     *  Init — call from each dashboard with a container element
     * ========================================================= */
    function init(containerEl) {
        if (!containerEl) return;
        currentContainer = containerEl;
        renderShell();
        switchTab("inbox");

        // Start polling unread count (every 60s — light load)
        startPolling();
    }

    function destroy() {
        stopPolling();
        currentContainer = null;
    }

    /* =========================================================
     *  Shell render — tabs + content area
     * ========================================================= */
    function renderShell() {
        if (!currentContainer) return;
        currentContainer.innerHTML = `
            <div class="msg-tabs">
                <button type="button" class="msg-tab active" data-tab="inbox">
                    Inbox <span class="msg-unread-badge" id="msgUnreadBadge" hidden>0</span>
                </button>
                <button type="button" class="msg-tab" data-tab="sent">Sent</button>
                <button type="button" class="msg-tab" data-tab="compose">
                    <span class="msg-ico">✎</span> Compose
                </button>
            </div>
            <div class="msg-content" id="msgContent">
                <div class="msg-loading">Loading…</div>
            </div>
        `;

        // Wire tab clicks
        currentContainer.querySelectorAll(".msg-tab").forEach((tab) => {
            tab.addEventListener("click", () => switchTab(tab.dataset.tab));
        });
    }

    function switchTab(tab) {
        activeTab = tab;
        currentContainer.querySelectorAll(".msg-tab").forEach((t) => {
            t.classList.toggle("active", t.dataset.tab === tab);
        });
        const content = currentContainer.querySelector("#msgContent");
        if (!content) return;
        content.innerHTML = '<div class="msg-loading">Loading…</div>';

        if (tab === "inbox")      loadInbox(content);
        else if (tab === "sent")  loadSent(content);
        else if (tab === "compose") renderCompose(content);
    }

    /* =========================================================
     *  Inbox
     * ========================================================= */
    async function loadInbox(content) {
        const result = await apiFetch("/messages/inbox");
        if (!result.success) {
            content.innerHTML = `<div class="msg-error">${escapeHtml(result.message || "Failed to load inbox")}</div>`;
            return;
        }
        const messages = result.data || [];
        if (messages.length === 0) {
            content.innerHTML = `<div class="msg-empty">📭 Your inbox is empty.</div>`;
            return;
        }
        content.innerHTML = `
            <ul class="msg-list">
                ${messages.map((m) => `
                    <li class="msg-item ${m.is_read ? "" : "is-unread"}" data-message-id="${m.id}">
                        <div class="msg-item-row">
                            <div class="msg-item-from">
                                ${m.is_read ? "" : '<span class="msg-dot" aria-label="Unread"></span>'}
                                <strong>${escapeHtml(m.sender.first_name)} ${escapeHtml(m.sender.last_name)}</strong>
                                <span class="msg-role msg-role-${m.sender.role}">${escapeHtml(m.sender.role)}</span>
                            </div>
                            <div class="msg-item-date">${formatDateTime(m.sent_at)}</div>
                        </div>
                        <div class="msg-item-subject">${escapeHtml(m.subject)}</div>
                        <div class="msg-item-preview">${escapeHtml(m.preview)}</div>
                    </li>
                `).join("")}
            </ul>
        `;

        content.querySelectorAll(".msg-item").forEach((item) => {
            item.addEventListener("click", () => openMessage(item.dataset.messageId, "inbox"));
        });
    }

    /* =========================================================
     *  Sent
     * ========================================================= */
    async function loadSent(content) {
        const result = await apiFetch("/messages/sent");
        if (!result.success) {
            content.innerHTML = `<div class="msg-error">${escapeHtml(result.message || "Failed to load sent messages")}</div>`;
            return;
        }
        const messages = result.data || [];
        if (messages.length === 0) {
            content.innerHTML = `<div class="msg-empty">📭 No messages sent.</div>`;
            return;
        }
        content.innerHTML = `
            <ul class="msg-list">
                ${messages.map((m) => `
                    <li class="msg-item" data-message-id="${m.id}">
                        <div class="msg-item-row">
                            <div class="msg-item-from">
                                <strong>To: ${escapeHtml(m.receiver.first_name)} ${escapeHtml(m.receiver.last_name)}</strong>
                                <span class="msg-role msg-role-${m.receiver.role}">${escapeHtml(m.receiver.role)}</span>
                                ${m.is_read ? '<span class="msg-read-mark">✓ read</span>' : '<span class="msg-unread-mark">unread</span>'}
                            </div>
                            <div class="msg-item-date">${formatDateTime(m.sent_at)}</div>
                        </div>
                        <div class="msg-item-subject">${escapeHtml(m.subject)}</div>
                        <div class="msg-item-preview">${escapeHtml(m.preview)}</div>
                    </li>
                `).join("")}
            </ul>
        `;

        content.querySelectorAll(".msg-item").forEach((item) => {
            item.addEventListener("click", () => openMessage(item.dataset.messageId, "sent"));
        });
    }

    /* =========================================================
     *  Compose
     * ========================================================= */
    async function renderCompose(content) {
        // Lazy-load recipients
        if (!recipientsCache) {
            const r = await apiFetch("/messages/recipients");
            if (!r.success) {
                content.innerHTML = `<div class="msg-error">${escapeHtml(r.message || "Failed to load recipients")}</div>`;
                return;
            }
            recipientsCache = r.data || [];
        }

        if (recipientsCache.length === 0) {
            content.innerHTML = `<div class="msg-empty">No valid recipients available for your role.</div>`;
            return;
        }

        // Group recipients by role for nicer display
        const groups = {};
        recipientsCache.forEach((r) => {
            if (!groups[r.role]) groups[r.role] = [];
            groups[r.role].push(r);
        });

        const optGroups = Object.keys(groups).map((role) => {
            const opts = groups[role].map((r) => {
                const label = `${r.first_name} ${r.last_name} (${r.username})${r.department ? " — " + r.department : ""}`;
                return `<option value="${r.id}">${escapeHtml(label)}</option>`;
            }).join("");
            return `<optgroup label="${escapeHtml(role.charAt(0).toUpperCase() + role.slice(1) + "s")}">${opts}</optgroup>`;
        }).join("");

        content.innerHTML = `
            <form class="msg-compose" id="msgComposeForm">
                <div class="msg-form-group">
                    <label for="msgRecipient">Recipient</label>
                    <select id="msgRecipient" required>
                        <option value="">— Select recipient —</option>
                        ${optGroups}
                    </select>
                </div>
                <div class="msg-form-group">
                    <label for="msgSubject">Subject</label>
                    <input type="text" id="msgSubject" maxlength="200" placeholder="Message subject" required>
                </div>
                <div class="msg-form-group">
                    <label for="msgBody">Message</label>
                    <textarea id="msgBody" maxlength="10000" placeholder="Type your message…" required></textarea>
                </div>
                <div class="msg-form-actions">
                    <button type="button" class="btn btn-ghost" id="msgCancelBtn">Cancel</button>
                    <button type="submit" class="btn btn-primary" id="msgSendBtn">Send Message</button>
                </div>
                <div class="msg-form-error" id="msgFormError" hidden></div>
            </form>
        `;

        document.getElementById("msgCancelBtn").addEventListener("click", () => switchTab("inbox"));
        document.getElementById("msgComposeForm").addEventListener("submit", handleSend);
    }

    async function handleSend(e) {
        e.preventDefault();
        const recipientId = document.getElementById("msgRecipient").value;
        const subject = document.getElementById("msgSubject").value.trim();
        const message = document.getElementById("msgBody").value.trim();
        const errorEl = document.getElementById("msgFormError");
        const sendBtn = document.getElementById("msgSendBtn");

        errorEl.hidden = true;
        errorEl.textContent = "";

        if (!recipientId) { showError("Please select a recipient."); return; }
        if (!subject)     { showError("Subject is required."); return; }
        if (!message)     { showError("Message body is required."); return; }

        sendBtn.disabled = true;
        sendBtn.textContent = "Sending…";

        const result = await apiFetch("/messages", {
            method: "POST",
            body: JSON.stringify({
                receiver_id: Number(recipientId),
                subject,
                message,
            }),
        });

        sendBtn.disabled = false;
        sendBtn.textContent = "Send Message";

        if (!result.success) {
            showError(result.message || "Failed to send message");
            return;
        }

        // Success — clear form, switch to sent tab, refresh unread badge
        recipientsCache = null; // Invalidate cache (no need really, but defensive)
        showToast("Message sent.", "success");
        switchTab("sent");
        refreshUnreadBadge();
    }

    function showError(msg) {
        const el = document.getElementById("msgFormError");
        if (el) {
            el.textContent = msg;
            el.hidden = false;
        }
    }

    /* =========================================================
     *  Message detail
     * ========================================================= */
    async function openMessage(messageId, fromTab) {
        const content = currentContainer.querySelector("#msgContent");
        content.innerHTML = '<div class="msg-loading">Loading message…</div>';

        const result = await apiFetch(`/messages/${messageId}`);
        if (!result.success) {
            content.innerHTML = `<div class="msg-error">${escapeHtml(result.message || "Message not found")}</div>`;
            return;
        }

        const m = result.data;
        const isReceiver = Number(m.receiver.id) === Number(window.IntelliClassAuth.getStoredUser()?.id);

        content.innerHTML = `
            <div class="msg-detail">
                <div class="msg-detail-back">
                    <button type="button" class="btn-link" id="msgBackBtn">← Back to ${fromTab}</button>
                </div>
                <div class="msg-detail-card">
                    <h3 class="msg-detail-subject">${escapeHtml(m.subject)}</h3>
                    <div class="msg-detail-meta">
                        <div><strong>From:</strong> ${escapeHtml(m.sender.first_name)} ${escapeHtml(m.sender.last_name)}
                            <span class="msg-role msg-role-${m.sender.role}">${escapeHtml(m.sender.role)}</span>
                        </div>
                        <div><strong>To:</strong> ${escapeHtml(m.receiver.first_name)} ${escapeHtml(m.receiver.last_name)}
                            <span class="msg-role msg-role-${m.receiver.role}">${escapeHtml(m.receiver.role)}</span>
                        </div>
                        <div><strong>Sent:</strong> ${formatDateTime(m.sent_at)}</div>
                        <div><strong>Status:</strong> ${m.is_read ? "Read" : "Unread"}</div>
                    </div>
                    <div class="msg-detail-body">${escapeHtml(m.message)}</div>
                    ${isReceiver && !m.is_read ? `
                        <div class="msg-detail-actions">
                            <button type="button" class="btn btn-primary btn-sm" id="msgMarkReadBtn">Mark as read</button>
                        </div>
                    ` : ""}
                    ${isReceiver ? `
                        <div class="msg-detail-actions">
                            <button type="button" class="btn-link" id="msgReplyBtn">↩ Reply to ${escapeHtml(m.sender.first_name)}</button>
                        </div>
                    ` : ""}
                </div>
            </div>
        `;

        document.getElementById("msgBackBtn").addEventListener("click", () => switchTab(fromTab));

        const markReadBtn = document.getElementById("msgMarkReadBtn");
        if (markReadBtn) {
            markReadBtn.addEventListener("click", async () => {
                const r = await apiFetch(`/messages/${messageId}/read`, { method: "PUT" });
                if (r.success) {
                    showToast("Marked as read.", "success");
                    refreshUnreadBadge();
                    switchTab("inbox");
                } else {
                    showToast(r.message || "Failed to mark as read", "error");
                }
            });
        }

        const replyBtn = document.getElementById("msgReplyBtn");
        if (replyBtn) {
            replyBtn.addEventListener("click", () => {
                switchTab("compose");
                // Pre-fill subject and recipient after compose form renders
                setTimeout(() => {
                    const recipSel = document.getElementById("msgRecipient");
                    const subjInput = document.getElementById("msgSubject");
                    const bodyInput = document.getElementById("msgBody");
                    if (recipSel) recipSel.value = String(m.sender.id);
                    if (subjInput && !subjInput.value) {
                        subjInput.value = m.subject.startsWith("Re: ") ? m.subject : `Re: ${m.subject}`;
                    }
                    if (bodyInput) {
                        bodyInput.focus();
                    }
                }, 200);
            });
        }
    }

    /* =========================================================
     *  Unread badge — refresh + polling
     * ========================================================= */
    async function refreshUnreadBadge() {
        const result = await apiFetch("/messages/unread-count");
        if (!result.success) return;
        const count = result.data?.unread || 0;
        const badge = currentContainer?.querySelector("#msgUnreadBadge");
        if (!badge) return;
        if (count > 0) {
            badge.textContent = count > 99 ? "99+" : String(count);
            badge.hidden = false;
        } else {
            badge.hidden = true;
        }

        // Also update the topbar badge if present (shared across dashboards)
        const topbarBadge = document.getElementById("topbarUnreadBadge");
        if (topbarBadge) {
            if (count > 0) {
                topbarBadge.textContent = count > 99 ? "99+" : String(count);
                topbarBadge.hidden = false;
            } else {
                topbarBadge.hidden = true;
            }
        }
    }

    function startPolling() {
        stopPolling();
        refreshUnreadBadge();
        pollTimer = setInterval(refreshUnreadBadge, 60000); // 60s
    }

    function stopPolling() {
        if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
    }

    /* =========================================================
     *  Helpers
     * ========================================================= */
    function escapeHtml(str) {
        if (str === null || str === undefined) return "";
        return String(str)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    function formatDateTime(d) {
        if (!d) return "—";
        const date = new Date(d);
        if (isNaN(date.getTime())) return "—";
        return date.toLocaleString(undefined, {
            year: "numeric", month: "short", day: "numeric",
            hour: "2-digit", minute: "2-digit",
        });
    }

    let toastTimer = null;
    function showToast(message, type) {
        // Use the dashboard's existing toast element if present, else create one
        let toast = document.getElementById("toast");
        if (!toast) {
            toast = document.createElement("div");
            toast.id = "msg-toast";
            toast.className = "msg-toast";
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.className = "toast" + (type ? ` is-${type}` : "");
        // If the host dashboard defines .toast styles, they apply; otherwise fall back to msg-toast
        toast.classList.add("msg-toast-fallback");
        toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.hidden = true; }, 3000);
    }

    /* =========================================================
     *  Export
     * ========================================================= */
    window.IntelliClassMessages = {
        init,
        destroy,
        refreshUnreadBadge,
        switchTab,
    };
})();
