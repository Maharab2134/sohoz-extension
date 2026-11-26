/**
 * Shohoz Support Suite - Content Script
 * - Extracts DOM features on demand (Live On-Page Analyzer)
 * - Inserts templates/replies into active or last-focused chat/form inputs
 * - Renders a draggable Floating Assistant Button + 3-Tab Side Drawer (SOPs, Quick Replies, A-Z Q&A)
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

  function extractPageDom() {
    const clean = (t) => (t || '').replace(/\s+/g, ' ').trim();
    const unique = (arr) => [...new Set(arr.filter(Boolean))];
    const isVisible = (el) => {
      if (!el || el.closest('#shohoz-support-root')) return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
    };

    const inputs = [];
    document
      .querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea')
      .forEach((el) => {
        if (!isVisible(el)) return;
        let labelText = '';
        if (el.id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (lbl) labelText = clean(lbl.innerText);
        }
        if (!labelText) {
          const parentLbl = el.closest('label');
          if (parentLbl) labelText = clean(parentLbl.innerText);
        }
        if (!labelText) {
          const group = el.closest('.form-group, .mb-3, .field, .input-group, td');
          if (group) {
            const lbl = group.querySelector('label, .control-label, .form-label');
            if (lbl) labelText = clean(lbl.innerText);
          }
        }
        if (!labelText) {
          labelText = clean(el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || '');
        }
        if (!labelText) return;
        if (el.tagName.toLowerCase() === 'select') {
          const opts = Array.from(el.options)
            .map((o) => clean(o.text))
            .filter((t) => t && !/^(--|select|choose)/i.test(t))
            .slice(0, 5);
          labelText = opts.length ? `${labelText} [Dropdown: ${opts.join(', ')}]` : `${labelText} [Dropdown]`;
        }
        inputs.push(labelText);
      });

    const buttons = [];
    document
      .querySelectorAll('button, input[type="submit"], input[type="button"], a.btn, [role="button"]')
      .forEach((el) => {
        if (!isVisible(el)) return;
        const text = clean(el.innerText || el.value || el.getAttribute('title') || el.getAttribute('aria-label') || '');
        if (text && text.length <= 60) buttons.push(text);
      });

    const tableHeaders = [];
    document.querySelectorAll('table').forEach((table) => {
      if (!isVisible(table)) return;
      let ths = Array.from(table.querySelectorAll('thead th'));
      if (ths.length === 0) {
        const firstRow = table.querySelector('tr');
        if (firstRow) ths = Array.from(firstRow.querySelectorAll('th'));
      }
      ths.forEach((th) => {
        const text = clean(th.innerText);
        if (text) tableHeaders.push(text);
      });
    });

    const domain = window.location.hostname;
    const path = window.location.pathname || '/';
    const slug = `${domain}_${path}`.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
    const parts = path.split('/').filter(Boolean);
    const category = parts[0] ? parts[0].toLowerCase() : 'home';
    const title = clean(document.title) || path;

    const uInputs = unique(inputs);
    const uButtons = unique(buttons);
    const uTables = unique(tableHeaders);

    const summaryParts = [`Module: ${title}`];
    if (uInputs.length) summaryParts.push(`Fields (${uInputs.length}): ${uInputs.slice(0, 6).join(', ')}`);
    if (uButtons.length) summaryParts.push(`Actions (${uButtons.length}): ${uButtons.slice(0, 6).join(', ')}`);
    if (uTables.length) summaryParts.push(`Columns: ${uTables.slice(0, 8).join(', ')}`);

    return {
      id: `sop_${slug.slice(0, 80)}`,
      domain,
      url: window.location.href,
      path,
      title,
      category,
      inputs: uInputs,
      buttons: uButtons,
      tableHeaders: uTables,
      notes: summaryParts.join(' | '),
      updatedAt: new Date().toISOString(),
      source: 'chrome-live-analyzer'
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'ANALYZE_PAGE') {
      sendResponse({ ok: true, data: extractPageDom() });
      return true;
    }
    if (msg?.type === 'INSERT_TEMPLATE') {
      const target = isEditable(document.activeElement) ? document.activeElement : lastEditableEl;
      const inserted = insertTextIntoElement(target, msg.text || '');
      sendResponse({ ok: inserted });
      return true;
    }
    return false;
  });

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
    drawer.classList.toggle('open');
    if (drawer.classList.contains('open')) {
      renderDrawer();
    }
  });

  closeBtn.addEventListener('click', () => {
    drawer.classList.remove('open');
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

  async function renderDrawer() {
    const data = await chrome.storage.local.get([STORAGE_KEYS.SOPS, STORAGE_KEYS.TEMPLATES]);
    const sops = Array.isArray(data[STORAGE_KEYS.SOPS]) ? data[STORAGE_KEYS.SOPS] : [];
    const templates = Array.isArray(data[STORAGE_KEYS.TEMPLATES])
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
            (s.notes || '').toLowerCase().includes(q)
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
          <input class="shz-input" id="shz-search" type="text" placeholder="Search SOPs, modules..." value="${escapeHtml(drawerSearch)}">
          <button class="shz-btn shz-btn-primary" id="shz-scan-now" type="button">Scan Page</button>
        </div>
        <div id="shz-list"></div>
      `;

      const listEl = bodyEl.querySelector('#shz-list');
      if (scored.length === 0) {
        listEl.innerHTML = `<div class="shz-empty">No SOPs yet. Click <b>Scan Page</b> above or run <b>Auto-Crawl</b> inside the extension popup.</div>`;
      } else {
        listEl.innerHTML = scored
          .map(({ s, score }) => {
            const badge =
              score === 3
                ? '<span class="shz-badge shz-badge-teal">Current Page</span>'
                : score === 2
                  ? '<span class="shz-badge shz-badge-teal">Same Domain</span>'
                  : `<span class="shz-badge">${escapeHtml(s.domain || 'SOP')}</span>`;
            const inputsHtml = s.inputs?.length ? `<div class="shz-meta"><b>Inputs:</b> ${escapeHtml(s.inputs.slice(0, 8).join(', '))}</div>` : '';
            const btnsHtml = s.buttons?.length ? `<div class="shz-meta"><b>Buttons:</b> ${escapeHtml(s.buttons.slice(0, 8).join(', '))}</div>` : '';
            const tablesHtml = s.tableHeaders?.length ? `<div class="shz-meta"><b>Columns:</b> ${escapeHtml(s.tableHeaders.slice(0, 8).join(', '))}</div>` : '';
            return `
              <div class="shz-card ${score >= 2 ? 'match' : ''}">
                <div class="shz-card-title">
                  <span>${escapeHtml(s.title || s.path)}</span>
                  ${badge}
                </div>
                <div class="shz-meta">${escapeHtml(s.domain || '')}${escapeHtml(s.path || '')}</div>
                ${inputsHtml}
                ${btnsHtml}
                ${tablesHtml}
                ${s.notes ? `<div class="shz-text">${escapeHtml(s.notes)}</div>` : ''}
              </div>
            `;
          })
          .join('');
      }

      bodyEl.querySelector('#shz-scan-now').addEventListener('click', async () => {
        const scanned = extractPageDom();
        const current = await chrome.storage.local.get([STORAGE_KEYS.SOPS]);
        const list = Array.isArray(current[STORAGE_KEYS.SOPS]) ? current[STORAGE_KEYS.SOPS] : [];
        const idx = list.findIndex((item) => item.id === scanned.id);
        if (idx >= 0) list[idx] = { ...list[idx], ...scanned };
        else list.unshift(scanned);
        await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: list });
        showToast('Page SOP saved!');
        renderDrawer();
      });
    } else if (activeDrawerTab === 'templates') {
      const filtered = templates.filter(
        (t) =>
          !q ||
          (t.title || '').toLowerCase().includes(q) ||
          (t.category || '').toLowerCase().includes(q) ||
          (t.tag || '').toLowerCase().includes(q) ||
          (t.text || '').toLowerCase().includes(q)
      );

      bodyEl.innerHTML = `
        <div class="shz-toolbar">
          <input class="shz-input" id="shz-search" type="text" placeholder="Search Bangla / Banglish replies..." value="${escapeHtml(drawerSearch)}">
        </div>
        <div id="shz-list"></div>
      `;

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
      const filteredQa = qaList.filter(
        (qa) =>
          !q ||
          qa.question.toLowerCase().includes(q) ||
          qa.category.toLowerCase().includes(q) ||
          qa.cause.toLowerCase().includes(q) ||
          qa.reply.toLowerCase().includes(q)
      );

      bodyEl.innerHTML = `
        <div class="shz-toolbar">
          <input class="shz-input" id="shz-search" type="text" placeholder="Search POS questions (print, barcode, stock, due)..." value="${escapeHtml(drawerSearch)}">
        </div>
        <div id="shz-list"></div>
      `;

      const listEl = bodyEl.querySelector('#shz-list');
      if (filteredQa.length === 0) {
        listEl.innerHTML = `<div class="shz-empty">No matching Q&amp;A found.</div>`;
      } else {
        listEl.innerHTML = filteredQa
          .map(
            (qa) => `
            <div class="shz-card">
              <div class="shz-card-title">
                <span>${escapeHtml(qa.question)}</span>
                <span class="shz-badge shz-badge-teal">${escapeHtml(qa.category)}</span>
              </div>
              <div class="shz-meta"><b>Why:</b> ${escapeHtml(qa.cause)}</div>
              <ol class="shz-steps">${qa.steps.map((st) => `<li>${escapeHtml(st)}</li>`).join('')}</ol>
              <div class="shz-reply-box">${escapeHtml(qa.reply)}</div>
              <div class="shz-actions">
                <button class="shz-btn shz-copy-qa" data-id="${escapeHtml(qa.id)}" type="button">Copy Reply</button>
                <button class="shz-btn shz-btn-primary shz-insert-qa" data-id="${escapeHtml(qa.id)}" type="button">Insert</button>
              </div>
            </div>
          `
          )
          .join('');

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
