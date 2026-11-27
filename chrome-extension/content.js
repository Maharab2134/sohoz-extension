/**
 * Shohoz Support Suite - Content Script
 * - Delegates deep DOM & interactive button/tab/modal inspection to SHOHOZ_SOP_ANALYZER
 * - Inserts templates/replies into active or last-focused chat/form inputs
 * - Renders a draggable Floating Assistant Button + Clean 3-Tab Side Drawer (Page SOPs, Quick Replies, A-Z Q&A)
 */

(() => {
  if (window.__shohozSupportLoaded) return;
  window.__shohozSupportLoaded = true;

  const STORAGE_KEYS = {
    TEMPLATES: 'shohoz_templates',
    SOPS: 'shohoz_sops'
  };

  let lastEditableEl = null;
  let activeDrawerTab = 'sops';
  let drawerSearch = '';
  let drawerReplyCat = 'All';
  let drawerQaCat = 'All';
  let expandedSopId = null;
  const expandedDrawerQaIds = new Set();

  const isEditable = (el) => {
    if (!el || el.closest('#shohoz-support-root')) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName?.toLowerCase();
    if (tag === 'textarea') return !el.readOnly && !el.disabled;
    if (tag === 'input') {
      const type = (el.type || 'text').toLowerCase();
      return ['text', 'search', 'email', 'tel', 'url', 'number'].includes(type) && !el.readOnly && !el.disabled;
    }
    return false;
  };

  document.addEventListener(
    'focusin',
    (e) => {
      if (isEditable(e.target)) {
        lastEditableEl = e.target;
      }
    },
    true
  );

  function insertTextIntoElement(el, text) {
    if (!el) return false;
    el.focus();
    if (el.isContentEditable) {
      document.execCommand('insertText', false, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    if ('value' in el) {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      el.value = el.value.slice(0, start) + text + el.value.slice(end);
      el.selectionStart = el.selectionEnd = start + text.length;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const root = document.createElement('div');
  root.id = 'shohoz-support-root';
  root.innerHTML = `
    <button id="shohoz-fab" type="button" title="Open Shohoz Support Assistant">
      <span id="shohoz-fab-dot"></span>
      <span>Shohoz Support</span>
    </button>
    <aside id="shohoz-drawer" aria-hidden="true">
      <div class="shz-header">
        <div>
          <div class="shz-header-title">Shohoz Support Assistant</div>
          <div class="shz-header-sub" id="shz-domain-label">${escapeHtml(window.location.hostname + window.location.pathname)}</div>
        </div>
        <button class="shz-close-btn" id="shz-close-btn" type="button" title="Close">&times;</button>
      </div>
      <div class="shz-tabs">
        <button class="shz-tab-btn active" data-tab="sops" type="button">Page SOPs</button>
        <button class="shz-tab-btn" data-tab="templates" type="button">Quick Replies</button>
        <button class="shz-tab-btn" data-tab="qa" type="button">A-Z Q&amp;A</button>
      </div>
      <div class="shz-body" id="shz-drawer-body"></div>
    </aside>
    <div class="shz-toast" id="shz-toast"></div>
  `;
  document.documentElement.appendChild(root);

  const fab = root.querySelector('#shohoz-fab');
  const drawer = root.querySelector('#shohoz-drawer');
  const closeBtn = root.querySelector('#shz-close-btn');
  const bodyEl = root.querySelector('#shz-drawer-body');
  const toastEl = root.querySelector('#shz-toast');
  const tabBtns = root.querySelectorAll('.shz-tab-btn');

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2000);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'ANALYZE_PAGE') {
      const deepInspect = msg.deepInspect !== false;
      const paceMs = Number(msg.paceMs) || 750;
      const analyzer = globalThis.SHOHOZ_SOP_ANALYZER;
      if (!analyzer?.analyzePage) {
        sendResponse({ ok: false, error: 'Analyzer not loaded' });
        return false;
      }
      analyzer
        .analyzePage({ deepInspect, expandNav: false, paceMs })
        .then((res) => sendResponse({ ok: true, data: res.sop }))
        .catch((err) => sendResponse({ ok: false, error: err?.message || 'Scan failed' }));
      return true;
    }
    if (msg?.type === 'PERFORM_APPROVED_CLICKS') {
      const labels = Array.isArray(msg.labels) ? msg.labels : [];
      const paceMs = Number(msg.paceMs) || 750;
      const analyzer = globalThis.SHOHOZ_SOP_ANALYZER;
      if (!analyzer?.performApprovedClicks) {
        sendResponse({ ok: false, error: 'Analyzer not loaded' });
        return false;
      }
      analyzer
        .performApprovedClicks(labels, paceMs)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err?.message || 'Click failed' }));
      return true;
    }
    if (msg?.type === 'INSERT_TEMPLATE') {
      const target = isEditable(document.activeElement) ? document.activeElement : lastEditableEl;
      const inserted = insertTextIntoElement(target, msg.text || '');
      sendResponse({ ok: inserted });
      return true;
    }
    if (msg?.type === 'TOGGLE_DRAWER') {
      const open = drawer.classList.toggle('open');
      drawer.setAttribute('aria-hidden', String(!open));
      if (open) renderDrawer();
      sendResponse({ ok: true, open });
      return true;
    }
    return false;
  });

  // Draggable FAB
  let isDragging = false;
  let dragMoved = false;
  let startX = 0;
  let startY = 0;
  let origRight = 18;
  let origBottom = 24;

  fab.addEventListener('mousedown', (e) => {
    isDragging = true;
    dragMoved = false;
    startX = e.clientX;
    startY = e.clientY;
    const rect = fab.getBoundingClientRect();
    origRight = window.innerWidth - rect.right;
    origBottom = window.innerHeight - rect.bottom;
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
    const newRight = Math.max(8, Math.min(window.innerWidth - 140, origRight - dx));
    const newBottom = Math.max(8, Math.min(window.innerHeight - 48, origBottom - dy));
    fab.style.right = `${newRight}px`;
    fab.style.bottom = `${newBottom}px`;
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  fab.addEventListener('click', () => {
    if (dragMoved) return;
    const open = drawer.classList.toggle('open');
    drawer.setAttribute('aria-hidden', String(!open));
    if (open) renderDrawer();
  });

  closeBtn.addEventListener('click', () => {
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
  });

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      tabBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeDrawerTab = btn.dataset.tab;
      drawerSearch = '';
      renderDrawer();
    });
  });

  function renderStructuredSopBody(s) {
    const analyzer = globalThis.SHOHOZ_SOP_ANALYZER;
    const summary = analyzer ? analyzer.getCleanSummary(s) : (s.summary || '');
    const fields = s.fields?.length ? s.fields : (s.inputs || []).map((l) => ({ label: l, type: 'input' }));
    const buttons = s.buttonDetails?.length ? s.buttonDetails : (s.buttons || []).map((l) => ({ label: l, kind: 'Action' }));
    const interactions = Array.isArray(s.interactions) ? s.interactions : [];
    const pendingImportant = Array.isArray(s.pendingImportantButtons) ? s.pendingImportantButtons : [];
    const tables = Array.isArray(s.tableHeaders) ? s.tableHeaders : [];
    const texts = Array.isArray(s.pageTexts) ? s.pageTexts : [];
    const steps = Array.isArray(s.guideSteps) ? s.guideSteps : [];

    return `
      <div class="shz-text">${escapeHtml(summary)}</div>
      ${pendingImportant.length ? `
        <div class="shz-perm-box" data-sop-id="${escapeHtml(s.id)}">
          <div class="shz-subblock-title" style="color:#92400e">Needs Permission (${pendingImportant.length})</div>
          <div class="shz-perm-list">
            ${pendingImportant.map((b) => `
              <label class="shz-perm-row">
                <span><input type="checkbox" class="shz-perm-chk" value="${escapeHtml(b.label)}" /> ${escapeHtml(b.label)}</span>
                <span class="shz-badge shz-badge-amber">${escapeHtml(b.kind)}</span>
              </label>
            `).join('')}
          </div>
          <div class="shz-actions">
            <button class="shz-btn shz-btn-primary shz-perm-run" data-id="${escapeHtml(s.id)}" type="button">Approve &amp; Click</button>
          </div>
        </div>
      ` : ''}
      ${steps.length ? `
        <div class="shz-subblock">
          <div class="shz-subblock-title">How to Use</div>
          <ol class="shz-steps">${steps.map((st) => `<li>${escapeHtml(st)}</li>`).join('')}</ol>
        </div>
      ` : ''}
      ${interactions.length ? `
        <div class="shz-subblock">
          <div class="shz-subblock-title">Clicked Tabs &amp; Modals (${interactions.length})</div>
          ${interactions.map((it) => `
            <div class="shz-mini-box">
              <div><b>${escapeHtml(it.trigger)}</b> <span class="shz-badge shz-badge-teal">${escapeHtml(it.kind)}</span> &rarr; ${escapeHtml(it.revealedTitle || '')}</div>
              ${it.revealedFields?.length ? `<div class="shz-meta">Fields: ${escapeHtml(it.revealedFields.join(', '))}</div>` : ''}
              ${it.revealedButtons?.length ? `<div class="shz-meta">Buttons: ${escapeHtml(it.revealedButtons.join(', '))}</div>` : ''}
              ${it.revealedTexts?.length ? `<div class="shz-meta">Text: ${escapeHtml(it.revealedTexts[0])}</div>` : ''}
            </div>
          `).join('')}
        </div>
      ` : ''}
      ${buttons.length ? `
        <div class="shz-subblock">
          <div class="shz-subblock-title">Buttons (${buttons.length})</div>
          <div class="shz-chips">${buttons.map((b) => `<span class="shz-chip">${escapeHtml(b.label)} <small>${escapeHtml(b.kind)}</small></span>`).join('')}</div>
        </div>
      ` : ''}
      ${fields.length ? `
        <div class="shz-subblock">
          <div class="shz-subblock-title">Form Fields (${fields.length})</div>
          <div class="shz-chips">${fields.map((f) => `<span class="shz-chip">${escapeHtml(f.label)}</span>`).join('')}</div>
        </div>
      ` : ''}
      ${tables.length ? `
        <div class="shz-subblock">
          <div class="shz-subblock-title">Table Columns (${tables.length})</div>
          <div class="shz-chips">${tables.map((t) => `<span class="shz-chip">${escapeHtml(t)}</span>`).join('')}</div>
        </div>
      ` : ''}
      ${texts.length ? `
        <div class="shz-subblock">
          <div class="shz-subblock-title">Page Texts (${texts.length})</div>
          <ul class="shz-text-list">${texts.slice(0, 12).map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
        </div>
      ` : ''}
      ${s.customNotes ? `
        <div class="shz-reply-box"><b>Notes:</b> ${escapeHtml(s.customNotes)}</div>
      ` : ''}
    `;
  }

  async function renderDrawer() {
    const data = await chrome.storage.local.get([STORAGE_KEYS.SOPS, STORAGE_KEYS.TEMPLATES]);
    const sops = Array.isArray(data[STORAGE_KEYS.SOPS]) ? data[STORAGE_KEYS.SOPS] : [];
    const templates = Array.isArray(data[STORAGE_KEYS.TEMPLATES]) && data[STORAGE_KEYS.TEMPLATES].length
      ? data[STORAGE_KEYS.TEMPLATES]
      : (globalThis.SHOHOZ_SUPPORT_DATA?.DEFAULT_TEMPLATES || []);
    const qaList = globalThis.SHOHOZ_SUPPORT_DATA?.QA_PLAYBOOK || [];
    const q = drawerSearch.trim().toLowerCase();

    if (activeDrawerTab === 'sops') {
      const host = window.location.hostname;
      const path = window.location.pathname;

      const scored = sops
        .filter((s) => {
          if (!q) return true;
          return (
            (s.title || '').toLowerCase().includes(q) ||
            (s.domain || '').toLowerCase().includes(q) ||
            (s.path || '').toLowerCase().includes(q) ||
            (s.summary || '').toLowerCase().includes(q) ||
            (s.buttons || []).some((b) => b.toLowerCase().includes(q)) ||
            (s.pageTexts || []).some((t) => t.toLowerCase().includes(q))
          );
        })
        .map((s) => {
          let score = 0;
          if (s.domain === host && s.path === path) score = 3;
          else if (s.domain === host) score = 2;
          else if (s.path === path) score = 1;
          return { s, score };
        })
        .sort((a, b) => b.score - a.score);

      bodyEl.innerHTML = `
        <div class="shz-toolbar">
          <input class="shz-input" id="shz-search" type="text" placeholder="Search SOPs, buttons, fields..." value="${escapeHtml(drawerSearch)}">
          <button class="shz-btn shz-btn-primary" id="shz-scan-now" type="button">Deep Scan</button>
        </div>
        <div id="shz-list"></div>
      `;

      const listEl = bodyEl.querySelector('#shz-list');
      if (scored.length === 0) {
        listEl.innerHTML = `<div class="shz-empty">No SOPs yet. Click <b>Deep Scan</b> above to inspect this page's buttons, tabs, fields &amp; texts.</div>`;
      } else {
        listEl.innerHTML = scored
          .map(({ s, score }) => {
            const isExpanded = expandedSopId === s.id || (!expandedSopId && score === 3);
            const badge =
              score === 3
                ? '<span class="shz-badge shz-badge-teal">Current Page</span>'
                : score === 2
                  ? '<span class="shz-badge shz-badge-teal">Same Domain</span>'
                  : `<span class="shz-badge">${escapeHtml(s.domain || 'SOP')}</span>`;

            const analyzer = globalThis.SHOHOZ_SOP_ANALYZER;
            const summary = analyzer ? analyzer.getCleanSummary(s) : (s.summary || '');
            const fCount = s.fields?.length || s.inputs?.length || 0;
            const bCount = s.buttonDetails?.length || s.buttons?.length || 0;
            const iCount = s.interactions?.length || 0;
            const pCount = Array.isArray(s.pendingImportantButtons) ? s.pendingImportantButtons.length : 0;

            return `
              <div class="shz-card ${score >= 2 ? 'match' : ''}">
                <div class="shz-card-title">
                  <span>${escapeHtml(s.title || s.path)}</span>
                  ${badge}
                </div>
                <div class="shz-path">${escapeHtml(s.path || '/')}</div>
                ${isExpanded ? renderStructuredSopBody(s) : `<div class="shz-text">${escapeHtml(summary)}</div><div class="shz-chips mb-xs">${pCount ? `<span class="shz-chip shz-chip-warn">${pCount} Need Permission</span>` : ''}${iCount ? `<span class="shz-chip">${iCount} Clicked</span>` : ''}${bCount ? `<span class="shz-chip">${bCount} Buttons</span>` : ''}${fCount ? `<span class="shz-chip">${fCount} Fields</span>` : ''}</div>`}
                <div class="shz-actions">
                  <button class="shz-btn shz-toggle-sop" data-id="${escapeHtml(s.id)}" type="button">${isExpanded ? 'Collapse' : 'View Full SOP'}</button>
                  <button class="shz-btn shz-btn-primary shz-copy-sop" data-id="${escapeHtml(s.id)}" type="button">Copy SOP</button>
                </div>
              </div>
            `;
          })
          .join('');

        listEl.querySelectorAll('.shz-toggle-sop').forEach((btn) => {
          btn.addEventListener('click', () => {
            expandedSopId = expandedSopId === btn.dataset.id ? null : btn.dataset.id;
            renderDrawer();
          });
        });

        listEl.querySelectorAll('.shz-copy-sop').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const sop = sops.find((x) => x.id === btn.dataset.id);
            if (!sop) return;
            const text = globalThis.SHOHOZ_SOP_ANALYZER
              ? globalThis.SHOHOZ_SOP_ANALYZER.formatSopPlainText(sop)
              : (sop.summary || sop.title);
            await navigator.clipboard.writeText(text);
            showToast('Formatted SOP copied!');
          });
        });

        listEl.querySelectorAll('.shz-perm-run').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const box = btn.closest('.shz-perm-box');
            const labels = Array.from(box.querySelectorAll('.shz-perm-chk:checked')).map((c) => c.value);
            if (!labels.length) {
              showToast('Select at least one button first');
              return;
            }
            const analyzer = globalThis.SHOHOZ_SOP_ANALYZER;
            if (!analyzer?.performApprovedClicks) return;
            btn.disabled = true;
            btn.textContent = 'Clicking...';
            try {
              const res = await analyzer.performApprovedClicks(labels, 750);
              const doneSet = new Set((res.performedLabels || labels).map((l) => l.toLowerCase()));
              const current = await chrome.storage.local.get([STORAGE_KEYS.SOPS]);
              const list = Array.isArray(current[STORAGE_KEYS.SOPS]) ? current[STORAGE_KEYS.SOPS] : [];
              const updated = list.map((item) => {
                if (item.id !== btn.dataset.id) return item;
                const remaining = (item.pendingImportantButtons || []).filter(
                  (b) => !doneSet.has((b.label || '').toLowerCase())
                );
                return {
                  ...item,
                  interactions: [...(item.interactions || []), ...(res.interactions || [])],
                  pendingImportantButtons: remaining,
                  skippedSecurityButtons: remaining.map((b) => `${b.label} (${b.kind})`),
                  updatedAt: new Date().toISOString()
                };
              });
              await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: updated });
              showToast(`Clicked ${doneSet.size} approved button(s)!`);
              renderDrawer();
            } finally {
              btn.disabled = false;
              btn.textContent = 'Approve & Click';
            }
          });
        });
      }

      bodyEl.querySelector('#shz-scan-now').addEventListener('click', async (e) => {
        const scanBtn = e.currentTarget;
        const analyzer = globalThis.SHOHOZ_SOP_ANALYZER;
        if (!analyzer?.analyzePage) {
          showToast('Analyzer unavailable');
          return;
        }
        scanBtn.disabled = true;
        scanBtn.textContent = 'Scanning...';
        try {
          const { sop } = await analyzer.analyzePage({ deepInspect: true, expandNav: false, paceMs: 750 });
          const current = await chrome.storage.local.get([STORAGE_KEYS.SOPS]);
          const list = Array.isArray(current[STORAGE_KEYS.SOPS]) ? current[STORAGE_KEYS.SOPS] : [];
          const idx = list.findIndex((item) => item.id === sop.id);
          if (idx >= 0) {
            list[idx] = { ...list[idx], ...sop, customNotes: list[idx].customNotes || '' };
          } else {
            list.unshift(sop);
          }
          await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: list });
          expandedSopId = sop.id;
          showToast(`Saved SOP (${sop.interactions?.length || 0} tabs/modals inspected)!`);
          renderDrawer();
        } finally {
          scanBtn.disabled = false;
          scanBtn.textContent = 'Deep Scan';
        }
      });
    } else if (activeDrawerTab === 'templates') {
      const filtered = templates.filter((t) => {
        const catOk = drawerReplyCat === 'All' || t.category === drawerReplyCat;
        const qOk =
          !q ||
          (t.title || '').toLowerCase().includes(q) ||
          (t.category || '').toLowerCase().includes(q) ||
          (t.tag || '').toLowerCase().includes(q) ||
          (t.text || '').toLowerCase().includes(q);
        return catOk && qOk;
      });

      bodyEl.innerHTML = `
        <div class="shz-toolbar">
          <input class="shz-input" id="shz-search" type="text" placeholder="Search Bangla / Banglish replies..." value="${escapeHtml(drawerSearch)}">
        </div>
        <div class="shz-pills">
          ${['All', 'Bangla', 'Banglish'].map((c) => `<button class="shz-pill ${drawerReplyCat === c ? 'active' : ''}" data-cat="${c}" type="button">${c}</button>`).join('')}
        </div>
        <div id="shz-list"></div>
      `;

      bodyEl.querySelectorAll('.shz-pill').forEach((p) => {
        p.addEventListener('click', () => {
          drawerReplyCat = p.dataset.cat;
          renderDrawer();
        });
      });

      const listEl = bodyEl.querySelector('#shz-list');
      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="shz-empty">No matching templates.</div>`;
      } else {
        listEl.innerHTML = filtered
          .map(
            (t) => `
            <div class="shz-card">
              <div class="shz-card-title">
                <span>${escapeHtml(t.title)}</span>
                <span class="shz-badge ${t.category === 'Bangla' ? 'shz-badge-teal' : 'shz-badge-amber'}">${escapeHtml(t.category)}</span>
              </div>
              <div class="shz-text">${escapeHtml(t.text)}</div>
              <div class="shz-actions">
                <button class="shz-btn shz-copy-tpl" data-id="${escapeHtml(t.id)}" type="button">Copy</button>
                <button class="shz-btn shz-btn-primary shz-insert-tpl" data-id="${escapeHtml(t.id)}" type="button">Insert</button>
              </div>
            </div>
          `
          )
          .join('');

        listEl.querySelectorAll('.shz-copy-tpl').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const tpl = templates.find((t) => t.id === btn.dataset.id);
            if (!tpl) return;
            await navigator.clipboard.writeText(tpl.text);
            showToast('Template copied!');
          });
        });

        listEl.querySelectorAll('.shz-insert-tpl').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tpl = templates.find((t) => t.id === btn.dataset.id);
            if (!tpl) return;
            const ok = insertTextIntoElement(lastEditableEl, tpl.text);
            showToast(ok ? 'Inserted into input!' : 'Click a text input on the page first');
          });
        });
      }
    } else {
      const qaCats = ['All', 'POS & Print', 'Sales & Return', 'Stock & Barcode', 'Accounts & Due', 'Setup & Tech'];
      const filteredQa = qaList.filter((qa) => {
        const catOk = drawerQaCat === 'All' || qa.category === drawerQaCat;
        const qOk =
          !q ||
          qa.question.toLowerCase().includes(q) ||
          qa.category.toLowerCase().includes(q) ||
          qa.cause.toLowerCase().includes(q) ||
          qa.reply.toLowerCase().includes(q);
        return catOk && qOk;
      });

      bodyEl.innerHTML = `
        <div class="shz-toolbar">
          <input class="shz-input" id="shz-search" type="text" placeholder="Search POS questions (print, barcode, stock)..." value="${escapeHtml(drawerSearch)}">
        </div>
        <div class="shz-pills">
          ${qaCats.map((c) => `<button class="shz-pill ${drawerQaCat === c ? 'active' : ''}" data-qacat="${escapeHtml(c)}" type="button">${escapeHtml(c)}</button>`).join('')}
        </div>
        <div id="shz-list"></div>
      `;

      bodyEl.querySelectorAll('.shz-pill').forEach((p) => {
        p.addEventListener('click', () => {
          drawerQaCat = p.dataset.qacat;
          renderDrawer();
        });
      });

      const listEl = bodyEl.querySelector('#shz-list');
      if (filteredQa.length === 0) {
        listEl.innerHTML = `<div class="shz-empty">No matching Q&amp;A found.</div>`;
      } else {
        listEl.innerHTML = filteredQa
          .map((qa) => {
            const open = expandedDrawerQaIds.has(qa.id) || Boolean(q);
            return `
            <div class="shz-card">
              <div class="shz-card-title">
                <span>${escapeHtml(qa.question)}</span>
                <span class="shz-badge shz-badge-teal">${escapeHtml(qa.category)}</span>
              </div>
              ${open ? `
                <div class="shz-meta"><b>Why:</b> ${escapeHtml(qa.cause)}</div>
                <ol class="shz-steps">${qa.steps.map((st) => `<li>${escapeHtml(st)}</li>`).join('')}</ol>
                <div class="shz-reply-box">${escapeHtml(qa.reply)}</div>
              ` : ''}
              <div class="shz-actions">
                <button class="shz-btn shz-toggle-qa" data-id="${escapeHtml(qa.id)}" type="button">${open ? 'Hide' : 'Steps'}</button>
                <button class="shz-btn shz-copy-qa" data-id="${escapeHtml(qa.id)}" type="button">Copy Reply</button>
                <button class="shz-btn shz-btn-primary shz-insert-qa" data-id="${escapeHtml(qa.id)}" type="button">Insert</button>
              </div>
            </div>
          `;
          })
          .join('');

        listEl.querySelectorAll('.shz-toggle-qa').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (expandedDrawerQaIds.has(btn.dataset.id)) expandedDrawerQaIds.delete(btn.dataset.id);
            else expandedDrawerQaIds.add(btn.dataset.id);
            renderDrawer();
          });
        });

        listEl.querySelectorAll('.shz-copy-qa').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const qa = qaList.find((x) => x.id === btn.dataset.id);
            if (!qa) return;
            await navigator.clipboard.writeText(qa.reply);
            showToast('Reply copied!');
          });
        });

        listEl.querySelectorAll('.shz-insert-qa').forEach((btn) => {
          btn.addEventListener('click', () => {
            const qa = qaList.find((x) => x.id === btn.dataset.id);
            if (!qa) return;
            const ok = insertTextIntoElement(lastEditableEl, qa.reply);
            showToast(ok ? 'Inserted into input!' : 'Click a text input on the page first');
          });
        });
      }
    }

    const searchInput = bodyEl.querySelector('#shz-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        drawerSearch = e.target.value;
        renderDrawer().then(() => {
          const nextInput = bodyEl.querySelector('#shz-search');
          if (nextInput) {
            nextInput.focus();
            nextInput.setSelectionRange(pos, pos);
          }
        });
      });
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && drawer.classList.contains('open')) {
      if (changes[STORAGE_KEYS.SOPS] || changes[STORAGE_KEYS.TEMPLATES]) {
        renderDrawer();
      }
    }
  });
})();
