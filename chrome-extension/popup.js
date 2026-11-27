/**
 * Shohoz Support Suite - Popup Script (Manifest V3)
 * Handles:
 *  1. Quick Reply & Template Manager (14 A-Z Bangla/Banglish templates, CRUD, Copy, Insert)
 *  2. Thermal POS Receipt Formatter (58mm/80mm + sample items) & B&W Canvas Logo Processor
 *  3. Deep SOP Analyzer (clicks safe buttons/tabs/modals, extracts all texts), Auto-Crawler, Reader/Editor & Exports
 *  4. A-Z Support Executive Q&A Accordion Playbook + Dev Escalation Ticket Generator
 */

const STORAGE_KEYS = {
  TEMPLATES: 'shohoz_templates',
  SOPS: 'shohoz_sops',
  CUSTOM_DOMAINS: 'shohoz_custom_domains',
  RECEIPT_SETTINGS: 'shohoz_receipt_settings',
  CRAWL_STATE: 'shohoz_crawl_state',
  CRAWL_URLS: 'shohoz_crawl_urls'
};

const DEFAULT_RECEIPT = {
  shopName: 'SHOHOZ SUPER SHOP',
  address: 'House 12, Road 4, Dhanmondi\nDhaka-1205, Bangladesh',
  mobile: '01700-000000',
  footer: 'Thank you for shopping with us!',
  paperWidth: 32
};

const SUPPORT_DATA = globalThis.SHOHOZ_SUPPORT_DATA || {
  DEFAULT_TEMPLATES: [],
  QA_PLAYBOOK: []
};

const SOP_ANALYZER = globalThis.SHOHOZ_SOP_ANALYZER || {
  getCleanSummary: (s) => s.summary || s.notes || '',
  formatSopPlainText: (s) => JSON.stringify(s, null, 2),
  formatSopMarkdown: (s) => `### ${s.title || s.path}`
};

let templates = [];
let sops = [];
let customDomains = [];
let activeCategory = 'All';
let activeQaCategory = 'All';
let selectedSopId = null;
let loadedLogoImage = null;
let paperWidth = 32;
const expandedReplyIds = new Set();
const expandedQaIds = new Set();

// --- Toast & Helpers ---
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function updateTabBadges() {
  document.getElementById('badge-replies-count').textContent = String(templates.length);
  document.getElementById('badge-sops-count').textContent = String(sops.length);
  document.getElementById('badge-qa-count').textContent = String((SUPPORT_DATA.QA_PLAYBOOK || []).length);
}

async function ensureContentScripts(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['support_data.js', 'sop_analyzer.js', 'content.js']
  });
  await chrome.scripting.insertCSS({
    target: { tabId },
    files: ['content.css']
  });
}

async function sendTabMessageWithInject(tabId, payload) {
  try {
    return await chrome.tabs.sendMessage(tabId, payload);
  } catch (_) {
    await ensureContentScripts(tabId);
    return await chrome.tabs.sendMessage(tabId, payload);
  }
}

async function insertTextIntoActiveTab(text) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return false;
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'INSERT_TEMPLATE', text });
    if (res?.ok) return true;
  } catch (_) {
    // Fallback via activeTab scripting
  }
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (txt) => {
        const el = document.activeElement;
        if (!el) return false;
        if (el.isContentEditable) {
          document.execCommand('insertText', false, txt);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        }
        if ('value' in el) {
          const s = el.selectionStart ?? el.value.length;
          const e = el.selectionEnd ?? el.value.length;
          el.value = el.value.slice(0, s) + txt + el.value.slice(e);
          el.selectionStart = el.selectionEnd = s + txt.length;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        return false;
      },
      args: [text]
    });
    return Boolean(results?.[0]?.result);
  } catch (_) {
    return false;
  }
}

// --- Header: Toggle On-Page Drawer ---
document.getElementById('open-drawer-btn').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || /^chrome(-extension)?:\/\//i.test(tab.url)) {
    showToast('Open a POS or web page tab first');
    return;
  }
  try {
    const res = await sendTabMessageWithInject(tab.id, { type: 'TOGGLE_DRAWER' });
    showToast(res?.open ? 'On-page drawer opened!' : 'On-page drawer closed');
  } catch (err) {
    showToast('Cannot open drawer on this page');
  }
});

// --- Tab Navigation ---
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// ==========================================
// TAB 1: Quick Reply & Template Manager
// ==========================================
const tplSearchEl = document.getElementById('tpl-search');
const tplListEl = document.getElementById('tpl-list');
const tplFormEl = document.getElementById('tpl-form');
const tplEditIdEl = document.getElementById('tpl-edit-id');
const tplTitleEl = document.getElementById('tpl-title');
const tplCatEl = document.getElementById('tpl-category');
const tplTagEl = document.getElementById('tpl-tag');
const tplTextEl = document.getElementById('tpl-text');
const tplFormTitleEl = document.getElementById('tpl-form-title');

function renderCategoryPills() {
  const counts = {
    All: templates.length,
    Bangla: templates.filter((t) => t.category === 'Bangla').length,
    Banglish: templates.filter((t) => t.category === 'Banglish').length
  };
  document.querySelectorAll('#tpl-cat-pills .pill').forEach((pill) => {
    const cat = pill.dataset.cat;
    pill.textContent = `${cat} (${counts[cat] ?? 0})`;
  });
}

function renderTemplates() {
  updateTabBadges();
  renderCategoryPills();

  const q = tplSearchEl.value.trim().toLowerCase();
  const filtered = templates.filter((t) => {
    const catOk = activeCategory === 'All' || t.category === activeCategory;
    const qOk =
      !q ||
      (t.title || '').toLowerCase().includes(q) ||
      (t.text || '').toLowerCase().includes(q) ||
      (t.tag || '').toLowerCase().includes(q) ||
      (t.category || '').toLowerCase().includes(q);
    return catOk && qOk;
  });

  if (filtered.length === 0) {
    tplListEl.innerHTML = `<div class="empty-state">No templates found.<br/>Click <b>+ New</b> to create one or <b>Defaults</b> to restore the 14 A-Z replies.</div>`;
    return;
  }

  tplListEl.innerHTML = filtered
    .map((t) => {
      const isLong = (t.text || '').length > 155;
      const isExpanded = expandedReplyIds.has(t.id);
      return `
      <div class="card card-interactive">
        <div class="row justify-between items-center gap-sm">
          <span class="item-title">${escapeHtml(t.title)}</span>
          <div class="row gap-xs">
            ${t.tag ? `<span class="badge badge-indigo">${escapeHtml(t.tag)}</span>` : ''}
            <span class="badge ${t.category === 'Bangla' ? 'badge-teal' : 'badge-amber'}">${escapeHtml(t.category)}</span>
          </div>
        </div>
        <div class="item-body ${isLong && !isExpanded ? 'clamped' : ''}">${escapeHtml(t.text)}</div>
        ${isLong ? `<button class="read-more-link tpl-expand" data-id="${escapeHtml(t.id)}" type="button">${isExpanded ? 'Show less' : 'Show full text'}</button>` : ''}
        <div class="row justify-end gap-xs">
          <button class="btn btn-xs tpl-edit" data-id="${escapeHtml(t.id)}" type="button">Edit</button>
          <button class="btn btn-xs btn-danger tpl-del" data-id="${escapeHtml(t.id)}" type="button">Delete</button>
          <button class="btn btn-xs btn-soft tpl-insert" data-id="${escapeHtml(t.id)}" type="button">Insert</button>
          <button class="btn btn-xs btn-primary tpl-copy" data-id="${escapeHtml(t.id)}" type="button">Copy</button>
        </div>
      </div>
    `;
    })
    .join('');

  tplListEl.querySelectorAll('.tpl-expand').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      if (expandedReplyIds.has(id)) expandedReplyIds.delete(id);
      else expandedReplyIds.add(id);
      renderTemplates();
    });
  });

  tplListEl.querySelectorAll('.tpl-copy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = templates.find((t) => t.id === btn.dataset.id);
      if (!item) return;
      await navigator.clipboard.writeText(item.text);
      showToast('Copied to clipboard!');
    });
  });

  tplListEl.querySelectorAll('.tpl-insert').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = templates.find((t) => t.id === btn.dataset.id);
      if (!item) return;
      const ok = await insertTextIntoActiveTab(item.text);
      showToast(ok ? 'Inserted into page input!' : 'Click a chat/text input first');
    });
  });

  tplListEl.querySelectorAll('.tpl-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = templates.find((t) => t.id === btn.dataset.id);
      if (!item) return;
      tplEditIdEl.value = item.id;
      tplTitleEl.value = item.title;
      tplCatEl.value = item.category;
      tplTagEl.value = item.tag || '';
      tplTextEl.value = item.text;
      tplFormTitleEl.textContent = 'Edit Support Template';
      tplFormEl.classList.remove('hidden');
      tplTitleEl.focus();
    });
  });

  tplListEl.querySelectorAll('.tpl-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      templates = templates.filter((t) => t.id !== btn.dataset.id);
      await chrome.storage.local.set({ [STORAGE_KEYS.TEMPLATES]: templates });
      renderTemplates();
      showToast('Template deleted');
    });
  });
}

document.querySelectorAll('#tpl-cat-pills .pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('#tpl-cat-pills .pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    activeCategory = pill.dataset.cat;
    renderTemplates();
  });
});

tplSearchEl.addEventListener('input', renderTemplates);

document.getElementById('tpl-add-toggle').addEventListener('click', () => {
  tplEditIdEl.value = '';
  tplFormEl.reset();
  tplFormTitleEl.textContent = 'New Support Template';
  tplFormEl.classList.toggle('hidden');
  if (!tplFormEl.classList.contains('hidden')) tplTitleEl.focus();
});

document.getElementById('tpl-restore-btn').addEventListener('click', async () => {
  const existingIds = new Set(templates.map((t) => t.id));
  const missing = SUPPORT_DATA.DEFAULT_TEMPLATES.filter((t) => !existingIds.has(t.id));
  if (missing.length === 0) {
    showToast('All 14 A-Z templates already loaded!');
    return;
  }
  templates = [...templates, ...missing];
  await chrome.storage.local.set({ [STORAGE_KEYS.TEMPLATES]: templates });
  renderTemplates();
  showToast(`Restored ${missing.length} default template(s)!`);
});

document.getElementById('tpl-cancel-btn').addEventListener('click', () => {
  tplFormEl.classList.add('hidden');
});

tplFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const editId = tplEditIdEl.value.trim();
  const title = tplTitleEl.value.trim();
  const category = tplCatEl.value;
  const tag = tplTagEl.value.trim() || 'Custom';
  const text = tplTextEl.value.trim();
  if (!title || !text) return;

  if (editId) {
    templates = templates.map((t) =>
      t.id === editId ? { ...t, title, category, tag, text, updatedAt: new Date().toISOString() } : t
    );
    showToast('Template updated!');
  } else {
    templates.unshift({
      id: `tpl_${Date.now()}`,
      title,
      category,
      tag,
      text,
      updatedAt: new Date().toISOString()
    });
    showToast('Template added!');
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.TEMPLATES]: templates });
  tplFormEl.classList.add('hidden');
  tplFormEl.reset();
  renderTemplates();
});

// ==========================================
// TAB 2: Thermal POS Receipt & Logo Formatter
// ==========================================
const rcptShopEl = document.getElementById('rcpt-shop');
const rcptAddressEl = document.getElementById('rcpt-address');
const rcptMobileEl = document.getElementById('rcpt-mobile');
const rcptFooterEl = document.getElementById('rcpt-footer');
const rcptSampleEl = document.getElementById('rcpt-sample-items');
const rcptPreviewEl = document.getElementById('rcpt-preview');
const logoFileEl = document.getElementById('logo-file');
const logoFileLabelEl = document.getElementById('logo-file-label');
const logoThresholdEl = document.getElementById('logo-threshold');
const logoThresholdValEl = document.getElementById('logo-threshold-val');
const logoInvertEl = document.getElementById('logo-invert');
const logoCanvas = document.getElementById('logo-canvas');
const logoPlaceholder = document.getElementById('logo-placeholder');
const logoDownloadBtn = document.getElementById('logo-download-btn');
const logoSizeBadge = document.getElementById('logo-size-badge');

document.querySelectorAll('#thermal-subtab-toggle .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#thermal-subtab-toggle .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const isReceipt = btn.dataset.subtab === 'receipt';
    document.getElementById('thermal-sub-receipt').classList.toggle('hidden', !isReceipt);
    document.getElementById('thermal-sub-logo').classList.toggle('hidden', isReceipt);
  });
});

function wrapText(text, maxWidth) {
  const result = [];
  const paragraphs = String(text || '').split(/\r?\n/);
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    let line = '';
    for (const word of words) {
      if (word.length > maxWidth) {
        if (line) {
          result.push(line);
          line = '';
        }
        for (let i = 0; i < word.length; i += maxWidth) {
          result.push(word.slice(i, i + maxWidth));
        }
      } else if (!line) {
        line = word;
      } else if (line.length + 1 + word.length <= maxWidth) {
        line += ` ${word}`;
      } else {
        result.push(line);
        line = word;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

function centerLine(line, width) {
  if (line.length >= width) return line.slice(0, width);
  const leftPad = Math.floor((width - line.length) / 2);
  return ' '.repeat(leftPad) + line;
}

function twoColLine(left, right, width) {
  const gap = Math.max(1, width - left.length - right.length);
  return `${left}${' '.repeat(gap)}${right}`.slice(0, width);
}

function buildThermalReceipt() {
  const w = paperWidth;
  const divider = '-'.repeat(w);
  const lines = [];

  const shop = rcptShopEl.value.trim();
  const address = rcptAddressEl.value.trim();
  const mobile = rcptMobileEl.value.trim();
  const footer = rcptFooterEl.value.trim();

  if (shop) {
    wrapText(shop.toUpperCase(), w).forEach((l) => lines.push(centerLine(l, w)));
  }
  if (address) {
    wrapText(address, w).forEach((l) => lines.push(centerLine(l, w)));
  }
  if (mobile) {
    wrapText(`Tel: ${mobile}`, w).forEach((l) => lines.push(centerLine(l, w)));
  }
  lines.push(divider);

  if (rcptSampleEl.checked) {
    lines.push(twoColLine('Inv: #POS-1024', 'Cashier: Admin', w));
    lines.push(divider);
    lines.push(twoColLine('Miniket Rice 5kg x1', '380.00', w));
    lines.push(twoColLine('Soybean Oil 2L x1', '340.00', w));
    lines.push(divider);
    lines.push(twoColLine('Subtotal', '720.00', w));
    lines.push(twoColLine('Discount', '-20.00', w));
    lines.push(twoColLine('NET PAYABLE', '700.00', w));
    lines.push(divider);
  }

  if (footer) {
    wrapText(footer, w).forEach((l) => lines.push(centerLine(l, w)));
  }

  return lines.join('\n');
}

async function saveAndRenderReceipt() {
  rcptPreviewEl.textContent = buildThermalReceipt();
  await chrome.storage.local.set({
    [STORAGE_KEYS.RECEIPT_SETTINGS]: {
      shopName: rcptShopEl.value,
      address: rcptAddressEl.value,
      mobile: rcptMobileEl.value,
      footer: rcptFooterEl.value,
      paperWidth
    }
  });
}

[rcptShopEl, rcptAddressEl, rcptMobileEl, rcptFooterEl].forEach((el) => {
  el.addEventListener('input', saveAndRenderReceipt);
});
rcptSampleEl.addEventListener('change', () => {
  rcptPreviewEl.textContent = buildThermalReceipt();
});

document.getElementById('rcpt-reset-btn').addEventListener('click', () => {
  rcptShopEl.value = DEFAULT_RECEIPT.shopName;
  rcptAddressEl.value = DEFAULT_RECEIPT.address;
  rcptMobileEl.value = DEFAULT_RECEIPT.mobile;
  rcptFooterEl.value = DEFAULT_RECEIPT.footer;
  saveAndRenderReceipt();
  showToast('Reset to sample shop header');
});

document.querySelectorAll('#paper-width-toggle .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#paper-width-toggle .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    paperWidth = Number(btn.dataset.width) || 32;
    logoSizeBadge.textContent = paperWidth === 48 ? '576px (80mm)' : '384px (58mm)';
    saveAndRenderReceipt();
    if (loadedLogoImage) processLogoToCanvas();
  });
});

document.getElementById('rcpt-copy-btn').addEventListener('click', async () => {
  await navigator.clipboard.writeText(rcptPreviewEl.textContent);
  showToast('Thermal receipt copied!');
});

function processLogoToCanvas() {
  if (!loadedLogoImage) return;
  const targetWidth = paperWidth === 48 ? 576 : 384;
  const maxLogoWidth = Math.floor(targetWidth * 0.85);
  const scale = Math.min(1, maxLogoWidth / loadedLogoImage.width);
  const drawW = Math.max(1, Math.round(loadedLogoImage.width * scale));
  const drawH = Math.max(1, Math.round(loadedLogoImage.height * scale));
  const padY = 12;

  logoCanvas.width = targetWidth;
  logoCanvas.height = drawH + padY * 2;

  const ctx = logoCanvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, logoCanvas.width, logoCanvas.height);

  const offsetX = Math.floor((targetWidth - drawW) / 2);
  ctx.drawImage(loadedLogoImage, offsetX, padY, drawW, drawH);

  const threshold = Number(logoThresholdEl.value) || 150;
  const invert = logoInvertEl.checked;
  const imgData = ctx.getImageData(0, 0, logoCanvas.width, logoCanvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const alpha = d[i + 3] / 255;
    const r = d[i] * alpha + 255 * (1 - alpha);
    const g = d[i + 1] * alpha + 255 * (1 - alpha);
    const b = d[i + 2] * alpha + 255 * (1 - alpha);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    let bw = lum < threshold ? 0 : 255;
    if (invert && alpha > 0.1) {
      bw = bw === 0 ? 255 : 0;
    }
    d[i] = bw;
    d[i + 1] = bw;
    d[i + 2] = bw;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  logoPlaceholder.classList.add('hidden');
  logoDownloadBtn.disabled = false;
}

logoFileEl.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  logoFileLabelEl.textContent = file.name;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      loadedLogoImage = img;
      processLogoToCanvas();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
});

logoThresholdEl.addEventListener('input', () => {
  logoThresholdValEl.textContent = logoThresholdEl.value;
  if (loadedLogoImage) processLogoToCanvas();
});
logoInvertEl.addEventListener('change', () => {
  if (loadedLogoImage) processLogoToCanvas();
});

logoDownloadBtn.addEventListener('click', () => {
  const link = document.createElement('a');
  const mm = paperWidth === 48 ? '80mm' : '58mm';
  link.download = `shohoz-thermal-logo-${mm}.png`;
  link.href = logoCanvas.toDataURL('image/png');
  link.click();
  showToast('Thermal logo PNG downloaded!');
});

// ==========================================
// TAB 3: Deep SOP Analyzer, Crawler & Reader/Editor
// ==========================================
const sopHomeView = document.getElementById('sop-home-view');
const sopDetailView = document.getElementById('sop-detail-view');
const importantPermissionCard = document.getElementById('important-permission-card');
const analyzeBtn = document.getElementById('analyze-page-btn');
const deepInspectToggle = document.getElementById('deep-inspect-toggle');
const analyzeStatusEl = document.getElementById('analyze-status');
const crawlPanelToggle = document.getElementById('crawl-panel-toggle');
const crawlPanel = document.getElementById('crawl-panel');
const sopToolsToggle = document.getElementById('sop-tools-toggle');
const sopToolsPanel = document.getElementById('sop-tools-panel');
const sopImportBtn = document.getElementById('sop-import-btn');
const sopExportBtn = document.getElementById('sop-export-btn');
const sopExportMdBtn = document.getElementById('sop-export-md-btn');
const sopClearAllBtn = document.getElementById('sop-clear-all-btn');
const sopFileInput = document.getElementById('sop-file-input');
const crawlUrlsEl = document.getElementById('crawl-urls');
const crawlMaxPagesEl = document.getElementById('crawl-max-pages');
const crawlPaceEl = document.getElementById('crawl-pace');
const crawlSkipVisitedEl = document.getElementById('crawl-skip-visited');
const crawlStartBtn = document.getElementById('crawl-start-btn');
const crawlStopBtn = document.getElementById('crawl-stop-btn');
const crawlProgressWrap = document.getElementById('crawl-progress-wrap');
const crawlProgressFill = document.getElementById('crawl-progress-fill');
const crawlStatsPages = document.getElementById('crawl-stats-pages');
const crawlStatsInteractions = document.getElementById('crawl-stats-interactions');
const crawlStatusEl = document.getElementById('crawl-status');
const sopSearchEl = document.getElementById('sop-search');
const sopDomainFilterEl = document.getElementById('sop-domain-filter');
const sopListEl = document.getElementById('sop-list');
const customDomainInput = document.getElementById('custom-domain-input');
const addDomainBtn = document.getElementById('add-domain-btn');
const customDomainListEl = document.getElementById('custom-domain-list');

crawlPanelToggle.addEventListener('click', () => {
  const hidden = crawlPanel.classList.toggle('hidden');
  crawlPanelToggle.classList.toggle('btn-active-toggle', !hidden);
  if (!hidden) {
    sopToolsPanel.classList.add('hidden');
    sopToolsToggle.classList.remove('btn-active-toggle');
  }
});

sopToolsToggle.addEventListener('click', () => {
  const hidden = sopToolsPanel.classList.toggle('hidden');
  sopToolsToggle.classList.toggle('btn-active-toggle', !hidden);
  if (!hidden) {
    crawlPanel.classList.add('hidden');
    crawlPanelToggle.classList.remove('btn-active-toggle');
  }
});

function renderCustomDomains() {
  if (customDomains.length === 0) {
    customDomainListEl.innerHTML = '<span class="muted">Default: *.ssbd.site is already enabled automatically.</span>';
    return;
  }
  customDomainListEl.innerHTML = customDomains
    .map(
      (d) => `
      <span class="domain-chip">
        <span>${escapeHtml(d)}</span>
        <button type="button" class="remove-domain" data-domain="${escapeHtml(d)}" title="Remove">&times;</button>
      </span>
    `
    )
    .join('');

  customDomainListEl.querySelectorAll('.remove-domain').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = btn.dataset.domain;
      customDomains = customDomains.filter((d) => d !== target);
      await chrome.storage.local.set({ [STORAGE_KEYS.CUSTOM_DOMAINS]: customDomains });
      chrome.runtime.sendMessage({ type: 'SYNC_CUSTOM_DOMAINS' });
      renderCustomDomains();
      showToast(`Removed ${target}`);
    });
  });
}

addDomainBtn.addEventListener('click', async () => {
  const raw = customDomainInput.value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!raw) return;

  try {
    const granted = await chrome.permissions.request({ origins: [`*://${raw}/*`] });
    if (!granted) {
      showToast('Permission denied for domain');
      return;
    }
  } catch (_) {
    showToast('Invalid domain format');
    return;
  }

  if (!customDomains.includes(raw)) {
    customDomains.push(raw);
    await chrome.storage.local.set({ [STORAGE_KEYS.CUSTOM_DOMAINS]: customDomains });
    chrome.runtime.sendMessage({ type: 'SYNC_CUSTOM_DOMAINS' });
  }
  customDomainInput.value = '';
  renderCustomDomains();
  showToast(`Added ${raw}`);
});

function syncDomainFilterOptions() {
  const current = sopDomainFilterEl.value || 'All';
  const domains = [...new Set(sops.map((s) => s.domain || 'custom').filter(Boolean))];
  sopDomainFilterEl.innerHTML = [
    `<option value="All">All Domains (${sops.length})</option>`,
    ...domains.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`)
  ].join('');
  sopDomainFilterEl.value = domains.includes(current) ? current : 'All';
}

function getButtonKindBadgeClass(kind) {
  if (kind === 'Danger' || kind === 'Security' || kind === 'Important') return 'badge-rose';
  if (kind === 'Modal' || kind === 'Approved Modal' || kind === 'Panel' || kind === 'Route View' || kind === 'Approved Route' || kind === 'Dropdown') return 'badge-indigo';
  if (kind === 'Tab' || kind === 'UI Action' || kind === 'Approved Action') return 'badge-amber';
  if (kind === 'Create' || kind === 'Submit' || kind === 'View/Edit' || kind === 'Approved Click') return 'badge-teal';
  return 'badge-slate';
}

function getPendingImportantButtons(s) {
  if (Array.isArray(s.pendingImportantButtons)) return s.pendingImportantButtons;
  return [];
}

async function performApprovedButtonsOnActiveTab(sop, selectedLabels, triggerBtn) {
  if (!selectedLabels.length) {
    showToast('Select at least one button first');
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || /^chrome(-extension)?:\/\//i.test(tab.url)) {
    showToast('Open the target page tab first');
    return;
  }

  let tabHost = '';
  try {
    tabHost = new URL(tab.url).hostname;
  } catch (_) {}
  if (sop.domain && tabHost && tabHost !== sop.domain) {
    showToast(`Switch to ${sop.domain} tab first`);
    return;
  }

  const prevLabel = triggerBtn.textContent;
  triggerBtn.disabled = true;
  triggerBtn.textContent = 'Clicking...';

  try {
    const res = await sendTabMessageWithInject(tab.id, {
      type: 'PERFORM_APPROVED_CLICKS',
      labels: selectedLabels,
      paceMs: 750
    });
    if (res?.ok) {
      const newInteractions = Array.isArray(res.interactions) ? res.interactions : [];
      const doneSet = new Set((res.performedLabels || selectedLabels).map((l) => l.toLowerCase()));

      sops = sops.map((item) => {
        if (item.id !== sop.id) return item;
        const mergedInteractions = [...(item.interactions || []), ...newInteractions];
        const remainingPending = getPendingImportantButtons(item).filter(
          (b) => !doneSet.has((b.label || '').toLowerCase())
        );
        return {
          ...item,
          interactions: mergedInteractions,
          pendingImportantButtons: remainingPending,
          skippedSecurityButtons: remainingPending.map((b) => `${b.label} (${b.kind})`),
          updatedAt: new Date().toISOString()
        };
      });

      await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: sops });
      const updatedSop = sops.find((item) => item.id === sop.id);
      if (updatedSop && !importantPermissionCard.classList.contains('hidden')) {
        renderPermissionPromptCard(updatedSop);
      }
      renderSops();
      showToast(`Performed ${doneSet.size} approved click(s)!`);
    } else {
      showToast('Could not perform approved clicks');
    }
  } catch (err) {
    showToast(`Failed: ${err.message}`);
  } finally {
    triggerBtn.disabled = false;
    triggerBtn.textContent = prevLabel;
  }
}

function renderPermissionPromptCard(sop) {
  const pending = getPendingImportantButtons(sop);
  if (!sop || pending.length === 0) {
    importantPermissionCard.classList.add('hidden');
    importantPermissionCard.innerHTML = '';
    return;
  }

  importantPermissionCard.classList.remove('hidden');
  importantPermissionCard.innerHTML = `
    <div class="row justify-between items-center gap-sm">
      <span class="section-label">Permission Needed: Important Clicks</span>
      <span class="badge badge-amber">${pending.length} pending</span>
    </div>
    <p class="muted mt-xs">These important/sensitive buttons on <b>${escapeHtml(sop.title || sop.path)}</b> were NOT clicked automatically. Tick only what you allow:</p>
    <div class="perm-list">
      ${pending.map((b, idx) => `
        <label class="perm-row">
          <span class="perm-row-left">
            <input type="checkbox" class="perm-chk" value="${escapeHtml(b.label)}" data-idx="${idx}" />
            <span>${escapeHtml(b.label)}</span>
          </span>
          <span class="badge ${getButtonKindBadgeClass(b.kind)}">${escapeHtml(b.kind)}</span>
        </label>
      `).join('')}
    </div>
    <div class="row justify-end gap-xs">
      <button id="perm-skip-btn" class="btn btn-xs" type="button">Skip All</button>
      <button id="perm-approve-btn" class="btn btn-xs btn-primary" type="button">Approve &amp; Click Selected</button>
    </div>
  `;

  document.getElementById('perm-skip-btn').addEventListener('click', () => {
    importantPermissionCard.classList.add('hidden');
    showToast('Kept important buttons unclicked');
  });

  document.getElementById('perm-approve-btn').addEventListener('click', async (e) => {
    const selected = Array.from(importantPermissionCard.querySelectorAll('.perm-chk:checked')).map((c) => c.value);
    await performApprovedButtonsOnActiveTab(sop, selected, e.currentTarget);
  });
}

function renderSopDetail(id) {
  const s = sops.find((item) => item.id === id);
  if (!s) {
    selectedSopId = null;
    sopDetailView.classList.add('hidden');
    sopHomeView.classList.remove('hidden');
    return;
  }

  sopHomeView.classList.add('hidden');
  sopDetailView.classList.remove('hidden');

  const fields = Array.isArray(s.fields) && s.fields.length
    ? s.fields
    : (s.inputs || []).map((label) => ({ label, type: 'input', options: [] }));

  const buttons = Array.isArray(s.buttonDetails) && s.buttonDetails.length
    ? s.buttonDetails
    : (s.buttons || []).map((label) => ({ label, kind: 'Action' }));

  const interactions = Array.isArray(s.interactions) ? s.interactions : [];
  const pendingImportant = getPendingImportantButtons(s);
  const skippedSecurity = Array.isArray(s.skippedSecurityButtons) ? s.skippedSecurityButtons : [];
  const tableHeaders = Array.isArray(s.tableHeaders) ? s.tableHeaders : [];
  const pageTexts = Array.isArray(s.pageTexts) ? s.pageTexts : [];
  const guideSteps = Array.isArray(s.guideSteps) ? s.guideSteps : [];
  const summary = SOP_ANALYZER.getCleanSummary(s);

  sopDetailView.innerHTML = `
    <div class="detail-topbar">
      <button id="sop-back-btn" class="btn btn-xs" type="button">&larr; Back to SOPs</button>
      <div class="row gap-xs">
        <button id="sop-copy-txt-btn" class="btn btn-xs btn-soft" type="button">Copy Text</button>
        <button id="sop-copy-md-btn" class="btn btn-xs btn-primary" type="button">Copy MD</button>
        ${s.url ? `<button id="sop-open-url-btn" class="btn btn-xs" type="button" title="Open page in new tab">Open</button>` : ''}
      </div>
    </div>

    <div class="card card-accent mb-sm">
      <div class="row justify-between items-center gap-sm">
        <span class="item-title">${escapeHtml(s.title || s.path)}</span>
        <span class="badge badge-teal">${escapeHtml(s.domain || 'custom')}</span>
      </div>
      ${s.breadcrumbs?.length ? `<div class="muted mt-xs">${escapeHtml(s.breadcrumbs.join(' > '))}</div>` : ''}
      <div class="sop-path-pill">${escapeHtml(s.path || '/')}</div>
      <div class="sop-summary mb-0">${escapeHtml(summary)}</div>
    </div>

    ${guideSteps.length ? `
      <div class="detail-section">
        <div class="detail-section-head">
          <span class="detail-section-title">How to Use (SOP Guide)</span>
          <span class="badge badge-teal">${guideSteps.length} steps</span>
        </div>
        <ol class="sop-steps-list">
          ${guideSteps.map((st) => `<li>${escapeHtml(st)}</li>`).join('')}
        </ol>
      </div>
    ` : ''}

    ${interactions.length ? `
      <div class="detail-section">
        <div class="detail-section-head">
          <span class="detail-section-title">Clicked Buttons, Tabs &amp; Modals</span>
          <span class="badge badge-indigo">${interactions.length} performed</span>
        </div>
        ${interactions.map((it) => `
          <div class="interaction-item">
            <div class="interaction-head">
              <span>${escapeHtml(it.trigger)} &rarr; ${escapeHtml(it.revealedTitle || 'Opened')}</span>
              <span class="badge ${getButtonKindBadgeClass(it.kind)}">${escapeHtml(it.kind)}</span>
            </div>
            ${it.revealedFields?.length ? `<div class="interaction-detail"><b>Fields:</b> ${escapeHtml(it.revealedFields.join(', '))}</div>` : ''}
            ${it.revealedButtons?.length ? `<div class="interaction-detail"><b>Buttons/Options:</b> ${escapeHtml(it.revealedButtons.join(', '))}</div>` : ''}
            ${it.revealedTables?.length ? `<div class="interaction-detail"><b>Columns:</b> ${escapeHtml(it.revealedTables.join(', '))}</div>` : ''}
            ${it.revealedTexts?.length ? `<div class="interaction-detail"><b>Text:</b> ${escapeHtml(it.revealedTexts.join(' · '))}</div>` : ''}
          </div>
        `).join('')}
      </div>
    ` : ''}

    ${pendingImportant.length ? `
      <div class="detail-section card-warn">
        <div class="detail-section-head">
          <span class="detail-section-title">Important Clicks (Needs Permission)</span>
          <span class="badge badge-amber">${pendingImportant.length} waiting</span>
        </div>
        <p class="muted mb-xs">Check the buttons you want to click on the open page tab, then approve:</p>
        <div class="perm-list">
          ${pendingImportant.map((b) => `
            <label class="perm-row">
              <span class="perm-row-left">
                <input type="checkbox" class="detail-perm-chk" value="${escapeHtml(b.label)}" />
                <span>${escapeHtml(b.label)}</span>
              </span>
              <span class="badge ${getButtonKindBadgeClass(b.kind)}">${escapeHtml(b.kind)}</span>
            </label>
          `).join('')}
        </div>
        <div class="row justify-end gap-xs">
          <button id="detail-perm-clear" class="btn btn-xs" type="button">Dismiss</button>
          <button id="detail-perm-run" class="btn btn-xs btn-primary" type="button">Approve &amp; Click Selected</button>
        </div>
      </div>
    ` : (skippedSecurity.length ? `
      <div class="detail-section">
        <div class="detail-section-head">
          <span class="detail-section-title">Safely Skipped (Security / Submit / Delete)</span>
          <span class="badge badge-rose">${skippedSecurity.length} skipped</span>
        </div>
        <div class="chip-wrap">
          ${skippedSecurity.map((lbl) => `<span class="badge badge-rose">${escapeHtml(lbl)}</span>`).join('')}
        </div>
      </div>
    ` : '')}

    ${buttons.length ? `
      <div class="detail-section">
        <div class="detail-section-head">
          <span class="detail-section-title">Buttons &amp; Actions</span>
          <span class="badge">${buttons.length}</span>
        </div>
        <div class="chip-wrap">
          ${buttons.map((b) => `<span class="badge ${getButtonKindBadgeClass(b.kind)}">${escapeHtml(b.label)} · ${escapeHtml(b.kind)}</span>`).join('')}
        </div>
      </div>
    ` : ''}

    ${fields.length ? `
      <div class="detail-section">
        <div class="detail-section-head">
          <span class="detail-section-title">Form Fields &amp; Filters</span>
          <span class="badge">${fields.length}</span>
        </div>
        <div>
          ${fields.map((f) => `
            <div class="field-row">
              <div>
                <div class="field-label">${escapeHtml(f.label)}${f.required ? ' <span style="color:#dc2626">*</span>' : ''}</div>
                ${f.options?.length ? `<div class="field-opts">Options: ${escapeHtml(f.options.join(', '))}</div>` : ''}
              </div>
              <span class="badge badge-slate">${escapeHtml(f.type || 'input')}</span>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${tableHeaders.length ? `
      <div class="detail-section">
        <div class="detail-section-head">
          <span class="detail-section-title">Table Columns</span>
          <span class="badge">${tableHeaders.length}</span>
        </div>
        <div class="chip-wrap">
          ${tableHeaders.map((col) => `<span class="metric-chip">${escapeHtml(col)}</span>`).join('')}
        </div>
      </div>
    ` : ''}

    ${pageTexts.length ? `
      <div class="detail-section">
        <div class="detail-section-head">
          <span class="detail-section-title">Extracted Page Texts</span>
          <span class="badge">${pageTexts.length}</span>
        </div>
        <ul class="text-line-list">
          ${pageTexts.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}
        </ul>
      </div>
    ` : ''}

    <div class="detail-section">
      <div class="detail-section-head">
        <span class="detail-section-title">Support Executive Notes</span>
      </div>
      <textarea id="sop-custom-notes" class="input textarea mb-xs" rows="3" placeholder="Write client-specific instructions, troubleshooting tips, or remarks for this page...">${escapeHtml(s.customNotes || '')}</textarea>
      <div class="row justify-end">
        <button id="sop-save-notes-btn" class="btn btn-primary btn-xs" type="button">Save Notes</button>
      </div>
    </div>
  `;

  document.getElementById('sop-back-btn').addEventListener('click', () => {
    selectedSopId = null;
    sopDetailView.classList.add('hidden');
    sopHomeView.classList.remove('hidden');
  });

  document.getElementById('sop-copy-txt-btn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(SOP_ANALYZER.formatSopPlainText(s));
    showToast('Formatted SOP text copied!');
  });

  document.getElementById('sop-copy-md-btn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(SOP_ANALYZER.formatSopMarkdown(s));
    showToast('Markdown SOP copied!');
  });

  const openUrlBtn = document.getElementById('sop-open-url-btn');
  if (openUrlBtn && s.url) {
    openUrlBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: s.url });
    });
  }

  document.getElementById('sop-save-notes-btn').addEventListener('click', async () => {
    const notesVal = document.getElementById('sop-custom-notes').value.trim();
    sops = sops.map((item) =>
      item.id === s.id ? { ...item, customNotes: notesVal, updatedAt: new Date().toISOString() } : item
    );
    await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: sops });
    showToast('Support notes saved!');
  });

  const detailPermRun = document.getElementById('detail-perm-run');
  if (detailPermRun) {
    detailPermRun.addEventListener('click', async (e) => {
      const selected = Array.from(sopDetailView.querySelectorAll('.detail-perm-chk:checked')).map((c) => c.value);
      await performApprovedButtonsOnActiveTab(s, selected, e.currentTarget);
    });
  }

  const detailPermClear = document.getElementById('detail-perm-clear');
  if (detailPermClear) {
    detailPermClear.addEventListener('click', async () => {
      sops = sops.map((item) =>
        item.id === s.id ? { ...item, pendingImportantButtons: [], skippedSecurityButtons: [] } : item
      );
      await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: sops });
      renderSops();
      showToast('Permission list dismissed');
    });
  }
}

function renderSops() {
  updateTabBadges();
  syncDomainFilterOptions();

  if (selectedSopId) {
    renderSopDetail(selectedSopId);
    return;
  }

  const q = sopSearchEl.value.trim().toLowerCase();
  const domainFilter = sopDomainFilterEl.value || 'All';

  const filtered = sops.filter((s) => {
    const domOk = domainFilter === 'All' || (s.domain || 'custom') === domainFilter;
    if (!domOk) return false;
    if (!q) return true;
    return (
      (s.title || '').toLowerCase().includes(q) ||
      (s.domain || '').toLowerCase().includes(q) ||
      (s.path || '').toLowerCase().includes(q) ||
      (s.summary || '').toLowerCase().includes(q) ||
      (s.customNotes || '').toLowerCase().includes(q) ||
      (s.inputs || []).some((x) => x.toLowerCase().includes(q)) ||
      (s.buttons || []).some((x) => x.toLowerCase().includes(q)) ||
      (s.pageTexts || []).some((x) => x.toLowerCase().includes(q))
    );
  });

  if (filtered.length === 0) {
    sopListEl.innerHTML = `<div class="empty-state">No SOPs captured yet.<br/>Open a POS page and click <b>Analyze This Page</b>, or use <b>Auto-Crawl</b> to scan all pages &amp; buttons automatically.</div>`;
    return;
  }

  sopListEl.innerHTML = filtered
    .map((s) => {
      const fCount = s.fields?.length || s.inputs?.length || 0;
      const bCount = s.buttonDetails?.length || s.buttons?.length || 0;
      const tCount = s.tableHeaders?.length || 0;
      const iCount = s.interactions?.length || 0;
      const pCount = getPendingImportantButtons(s).length;
      const txtCount = s.pageTexts?.length || 0;
      const summary = SOP_ANALYZER.getCleanSummary(s);

      return `
      <div class="card card-interactive">
        <div class="row justify-between items-center gap-sm">
          <span class="item-title">${escapeHtml(s.title || s.path)}</span>
          <span class="badge badge-teal">${escapeHtml(s.domain || 'custom')}</span>
        </div>
        <div class="sop-path-pill" title="${escapeHtml(s.url || s.path)}">${escapeHtml(s.path || '/')}</div>
        <div class="sop-summary">${escapeHtml(summary)}</div>
        <div class="metric-row">
          ${pCount ? `<span class="metric-chip warn">${pCount} Need Permission</span>` : ''}
          ${iCount ? `<span class="metric-chip accent">${iCount} Clicked</span>` : ''}
          ${bCount ? `<span class="metric-chip">${bCount} Buttons</span>` : ''}
          ${fCount ? `<span class="metric-chip">${fCount} Fields</span>` : ''}
          ${tCount ? `<span class="metric-chip">${tCount} Columns</span>` : ''}
          ${txtCount ? `<span class="metric-chip">${txtCount} Texts</span>` : ''}
        </div>
        <div class="row justify-end gap-xs">
          <button class="btn btn-xs btn-danger sop-del" data-id="${escapeHtml(s.id)}" type="button">Delete</button>
          <button class="btn btn-xs sop-copy" data-id="${escapeHtml(s.id)}" type="button">Copy</button>
          <button class="btn btn-xs btn-primary sop-view" data-id="${escapeHtml(s.id)}" type="button">View Full SOP</button>
        </div>
      </div>
    `;
    })
    .join('');

  sopListEl.querySelectorAll('.sop-view').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedSopId = btn.dataset.id;
      renderSopDetail(selectedSopId);
    });
  });

  sopListEl.querySelectorAll('.sop-copy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const s = sops.find((item) => item.id === btn.dataset.id);
      if (!s) return;
      await navigator.clipboard.writeText(SOP_ANALYZER.formatSopPlainText(s));
      showToast('Full SOP copied!');
    });
  });

  sopListEl.querySelectorAll('.sop-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      sops = sops.filter((s) => s.id !== btn.dataset.id);
      await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: sops });
      renderSops();
      showToast('SOP removed');
    });
  });
}

sopSearchEl.addEventListener('input', renderSops);
sopDomainFilterEl.addEventListener('change', renderSops);

async function upsertSop(entry) {
  const idx = sops.findIndex((s) => s.id === entry.id);
  if (idx >= 0) {
    const preservedNotes = sops[idx].customNotes || '';
    sops[idx] = { ...sops[idx], ...entry, customNotes: entry.customNotes || preservedNotes };
  } else {
    sops.unshift(entry);
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: sops });
  renderSops();
}

const BLOCKED_SOCIAL_HOST_RE =
  /(^|\.)(facebook\.com|fb\.com|messenger\.com|instagram\.com|threads\.net|whatsapp\.com|x\.com|twitter\.com|linkedin\.com|youtube\.com|tiktok\.com|reddit\.com|discord\.com|telegram\.org|snapchat\.com|pinterest\.com|google\.com|gmail\.com|github\.com|gitlab\.com|amazon\.|daraz\.)/i;

function isPosHost(host) {
  if (!host) return false;
  return host === 'ssbd.site' || host.endsWith('.ssbd.site') || customDomains.includes(host);
}

analyzeBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || /^chrome(-extension)?:\/\//i.test(tab.url)) {
    analyzeStatusEl.textContent = 'Cannot analyze internal browser pages.';
    return;
  }

  const deepInspect = deepInspectToggle.checked;
  analyzeBtn.disabled = true;
  analyzeStatusEl.textContent = deepInspect
    ? 'Clicking safe buttons/tabs patiently (important clicks will ask your permission)...'
    : 'Quick-scanning active page DOM...';

  try {
    const res = await sendTabMessageWithInject(tab.id, {
      type: 'ANALYZE_PAGE',
      deepInspect,
      paceMs: 750
    });
    if (res?.ok && res.data) {
      await upsertSop(res.data);
      const pendingCount = getPendingImportantButtons(res.data).length;
      const clickInfo = res.data.interactions?.length
        ? `${res.data.interactions.length} safe clicks done`
        : 'DOM scanned';
      analyzeStatusEl.textContent = pendingCount
        ? `Saved "${res.data.title}" (${clickInfo}) — ${pendingCount} important click(s) need your permission below.`
        : `Saved SOP: ${res.data.title} (${clickInfo})`;
      renderPermissionPromptCard(res.data);
      showToast(pendingCount ? `${pendingCount} important click(s) need permission!` : 'Page analyzed & SOP saved!');
    } else {
      analyzeStatusEl.textContent = 'Could not extract page SOP.';
    }
  } catch (err) {
    analyzeStatusEl.textContent = `Scan failed: ${err.message}`;
  } finally {
    analyzeBtn.disabled = false;
  }
});

sopImportBtn.addEventListener('click', () => sopFileInput.click());

sopFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!Array.isArray(parsed)) throw new Error('Expected a JSON array');
      let count = 0;
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const normalized = {
          ...item,
          id: item.id || `sop_${Date.now()}_${count}`,
          domain: item.domain || 'imported',
          url: item.url || '',
          path: item.path || '/',
          title: item.title || item.path || 'Imported SOP',
          category: item.category || 'general',
          inputs: Array.isArray(item.inputs) ? item.inputs : [],
          buttons: Array.isArray(item.buttons) ? item.buttons : [],
          tableHeaders: Array.isArray(item.tableHeaders) ? item.tableHeaders : [],
          notes: item.notes || '',
          updatedAt: item.updatedAt || new Date().toISOString(),
          source: item.source || 'json-import'
        };
        const idx = sops.findIndex((s) => s.id === normalized.id);
        if (idx >= 0) sops[idx] = normalized;
        else sops.push(normalized);
        count++;
      }
      await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: sops });
      renderSops();
      showToast(`Imported ${count} SOP record(s)!`);
    } catch (err) {
      showToast(`Invalid JSON: ${err.message}`);
    } finally {
      sopFileInput.value = '';
    }
  };
  reader.readAsText(file);
});

sopExportBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(sops, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'shohoz_sop_data.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported shohoz_sop_data.json');
});

sopExportMdBtn.addEventListener('click', () => {
  const grouped = {};
  for (const item of sops) {
    const dom = item.domain || 'custom';
    if (!grouped[dom]) grouped[dom] = [];
    grouped[dom].push(item);
  }
  const lines = [
    '# Shohoz POS System Manual',
    '',
    `_Generated on ${new Date().toLocaleString()} by Shohoz Support Suite_`,
    ''
  ];
  if (sops.length === 0) {
    lines.push('No SOPs captured yet.');
  } else {
    for (const [dom, items] of Object.entries(grouped)) {
      lines.push(`## Domain: \`${dom}\``, '');
      for (const item of items) {
        lines.push(SOP_ANALYZER.formatSopMarkdown(item));
        lines.push('');
      }
    }
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'system_manual.md';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported system_manual.md');
});

sopClearAllBtn.addEventListener('click', async () => {
  if (sops.length === 0) return;
  if (sopClearAllBtn.dataset.armed !== '1') {
    sopClearAllBtn.dataset.armed = '1';
    sopClearAllBtn.textContent = 'Confirm Clear?';
    setTimeout(() => {
      sopClearAllBtn.dataset.armed = '0';
      sopClearAllBtn.textContent = 'Clear All';
    }, 3000);
    return;
  }
  sopClearAllBtn.dataset.armed = '0';
  sopClearAllBtn.textContent = 'Clear All';
  sops = [];
  selectedSopId = null;
  await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: [] });
  renderSops();
  showToast('All SOPs cleared');
});

function renderCrawlState(state) {
  const running = Boolean(state?.running);
  crawlStartBtn.disabled = running;
  crawlStartBtn.textContent = running ? 'Crawling...' : 'Start Auto-Crawl';
  crawlStopBtn.classList.toggle('hidden', !running);

  const crawled = Number(state?.crawledCount) || 0;
  const maxPages = Math.max(1, Number(state?.maxPages) || 25);
  const interactions = Number(state?.interactionsCount) || 0;
  const showProgress = running || crawled > 0;
  crawlProgressWrap.classList.toggle('hidden', !showProgress);

  if (showProgress) {
    const pct = running ? Math.min(95, Math.max(8, Math.round((crawled / maxPages) * 100))) : 100;
    crawlProgressFill.style.width = `${pct}%`;
    crawlStatsPages.textContent = `${crawled} page${crawled === 1 ? '' : 's'} saved`;
    crawlStatsInteractions.textContent = `${interactions} tabs/modals clicked`;
  }

  if (state?.message) {
    crawlStatusEl.textContent = state.message;
  }
}

crawlUrlsEl.addEventListener('input', () => {
  chrome.storage.local.set({ [STORAGE_KEYS.CRAWL_URLS]: crawlUrlsEl.value });
});

crawlStartBtn.addEventListener('click', async () => {
  const lines = crawlUrlsEl.value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => (/^https?:\/\//i.test(l) ? l : `https://${l}`));

  if (lines.length === 0) {
    showToast('Enter at least one POS URL');
    return;
  }

  const extraOrigins = [];
  for (const raw of lines) {
    try {
      const u = new URL(raw);
      if (BLOCKED_SOCIAL_HOST_RE.test(u.hostname)) {
        showToast(`Blocked "${u.hostname}": Auto-Crawl is only for POS sites`);
        return;
      }
      if (!u.hostname.endsWith('.ssbd.site') && u.hostname !== 'ssbd.site') {
        extraOrigins.push(`${u.protocol}//${u.host}/*`);
      }
    } catch (_) {
      showToast(`Invalid URL: ${raw}`);
      return;
    }
  }

  if (extraOrigins.length > 0) {
    try {
      const granted = await chrome.permissions.request({ origins: extraOrigins });
      if (!granted) {
        showToast('Host permission required to crawl custom domains');
        return;
      }
    } catch (_) {
      showToast('Permission error for custom URL');
      return;
    }
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.CRAWL_URLS]: crawlUrlsEl.value });
  const maxPages = Number(crawlMaxPagesEl.value) || 25;
  const paceMs = Number(crawlPaceEl.value) || 850;
  const deepInspect = deepInspectToggle.checked;
  const skipVisited = crawlSkipVisitedEl.checked;
  chrome.runtime.sendMessage({ type: 'START_AUTO_CRAWL', urls: lines, maxPages, deepInspect, paceMs, skipVisited });
  renderCrawlState({ running: true, crawledCount: 0, maxPages, interactionsCount: 0, message: 'Starting background crawler...' });
});

crawlStopBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_AUTO_CRAWL' });
  crawlStatusEl.textContent = 'Stopping crawler...';
});

// ==========================================
// TAB 4: A-Z Support Q&A & Escalation Ticket Builder
// ==========================================
const qaSearchEl = document.getElementById('qa-search');
const qaListEl = document.getElementById('qa-list');
const ticketToggleBtn = document.getElementById('ticket-toggle-btn');
const ticketFormEl = document.getElementById('ticket-form');
const tktDomainEl = document.getElementById('tkt-domain');
const tktModuleEl = document.getElementById('tkt-module');
const tktSummaryEl = document.getElementById('tkt-summary');
const tktPriorityEl = document.getElementById('tkt-priority');
const tktStepsEl = document.getElementById('tkt-steps');

function renderQaPlaybook() {
  const q = qaSearchEl.value.trim().toLowerCase();
  const list = SUPPORT_DATA.QA_PLAYBOOK || [];
  const filtered = list.filter((item) => {
    const catOk = activeQaCategory === 'All' || item.category === activeQaCategory;
    const qOk =
      !q ||
      item.question.toLowerCase().includes(q) ||
      item.cause.toLowerCase().includes(q) ||
      item.reply.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.steps.some((s) => s.toLowerCase().includes(q));
    return catOk && qOk;
  });

  if (filtered.length === 0) {
    qaListEl.innerHTML = `<div class="empty-state">No matching Q&amp;A topics found.</div>`;
    return;
  }

  qaListEl.innerHTML = filtered
    .map((qa, index) => {
      const isOpen = expandedQaIds.has(qa.id) || (Boolean(q) && index === 0);
      return `
      <div class="card card-interactive qa-card ${isOpen ? 'open' : ''}" data-qaid="${escapeHtml(qa.id)}">
        <button class="qa-toggle-btn" type="button" data-id="${escapeHtml(qa.id)}">
          <span class="item-title">${escapeHtml(qa.question)}</span>
          <div class="row items-center gap-xs" style="flex-shrink:0">
            <span class="badge badge-teal">${escapeHtml(qa.category)}</span>
            <span class="qa-chevron">&#9662;</span>
          </div>
        </button>

        <div class="qa-details">
          <div class="qa-cause"><b>Why:</b> ${escapeHtml(qa.cause)}</div>
          <ol class="qa-steps">${qa.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
          <div class="qa-reply">${escapeHtml(qa.reply)}</div>
        </div>

        <div class="row justify-end gap-xs mt-xs">
          <button class="btn btn-xs qa-expand-btn" data-id="${escapeHtml(qa.id)}" type="button">${isOpen ? 'Hide Steps' : 'View Steps'}</button>
          <button class="btn btn-xs btn-soft qa-insert" data-id="${escapeHtml(qa.id)}" type="button">Insert</button>
          <button class="btn btn-xs btn-primary qa-copy" data-id="${escapeHtml(qa.id)}" type="button">Copy Reply</button>
        </div>
      </div>
    `;
    })
    .join('');

  const toggleQa = (id) => {
    if (expandedQaIds.has(id)) expandedQaIds.delete(id);
    else expandedQaIds.add(id);
    renderQaPlaybook();
  };

  qaListEl.querySelectorAll('.qa-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => toggleQa(btn.dataset.id));
  });
  qaListEl.querySelectorAll('.qa-expand-btn').forEach((btn) => {
    btn.addEventListener('click', () => toggleQa(btn.dataset.id));
  });

  qaListEl.querySelectorAll('.qa-copy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const qa = list.find((x) => x.id === btn.dataset.id);
      if (!qa) return;
      await navigator.clipboard.writeText(qa.reply);
      showToast('Client reply copied!');
    });
  });

  qaListEl.querySelectorAll('.qa-insert').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const qa = list.find((x) => x.id === btn.dataset.id);
      if (!qa) return;
      const ok = await insertTextIntoActiveTab(qa.reply);
      showToast(ok ? 'Inserted into input!' : 'Click a chat/text input first');
    });
  });
}

document.querySelectorAll('#qa-cat-pills .pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('#qa-cat-pills .pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    activeQaCategory = pill.dataset.qacat;
    renderQaPlaybook();
  });
});

qaSearchEl.addEventListener('input', renderQaPlaybook);

ticketToggleBtn.addEventListener('click', () => {
  const isHidden = ticketFormEl.classList.toggle('hidden');
  ticketToggleBtn.textContent = isHidden ? 'New Ticket' : 'Close';
});

ticketFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const ticket = [
    `*SHOHOZ POS SUPPORT ESCALATION*`,
    `• *Priority:* ${tktPriorityEl.value}`,
    `• *Client Domain:* ${tktDomainEl.value.trim() || 'N/A'}`,
    `• *Module:* ${tktModuleEl.value}`,
    `• *Issue:* ${tktSummaryEl.value.trim()}`,
    `• *Details / Steps:* ${tktStepsEl.value.trim() || 'N/A'}`,
    `• *Reported At:* ${new Date().toLocaleString()}`
  ].join('\n');

  await navigator.clipboard.writeText(ticket);
  showToast('Escalation ticket copied!');
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes[STORAGE_KEYS.SOPS]) {
    sops = Array.isArray(changes[STORAGE_KEYS.SOPS].newValue) ? changes[STORAGE_KEYS.SOPS].newValue : [];
    renderSops();
  }
  if (changes[STORAGE_KEYS.CRAWL_STATE]) {
    renderCrawlState(changes[STORAGE_KEYS.CRAWL_STATE].newValue);
  }
});

// ==========================================
// Initialize Popup State
// ==========================================
async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const activePill = document.getElementById('active-domain-pill');
  let activeHost = '';
  if (tab?.url && /^https?:\/\//i.test(tab.url)) {
    try {
      activeHost = new URL(tab.url).hostname;
      activePill.textContent = activeHost;
      activePill.title = tab.url;
    } catch (_) {
      activePill.textContent = 'Active Tab';
    }
  }

  const data = await chrome.storage.local.get([
    STORAGE_KEYS.TEMPLATES,
    STORAGE_KEYS.SOPS,
    STORAGE_KEYS.CUSTOM_DOMAINS,
    STORAGE_KEYS.RECEIPT_SETTINGS,
    STORAGE_KEYS.CRAWL_STATE,
    STORAGE_KEYS.CRAWL_URLS
  ]);

  templates = Array.isArray(data[STORAGE_KEYS.TEMPLATES]) && data[STORAGE_KEYS.TEMPLATES].length > 0
    ? data[STORAGE_KEYS.TEMPLATES]
    : SUPPORT_DATA.DEFAULT_TEMPLATES;
  sops = Array.isArray(data[STORAGE_KEYS.SOPS]) ? data[STORAGE_KEYS.SOPS] : [];
  customDomains = Array.isArray(data[STORAGE_KEYS.CUSTOM_DOMAINS]) ? data[STORAGE_KEYS.CUSTOM_DOMAINS] : [];

  const savedCrawlUrls = typeof data[STORAGE_KEYS.CRAWL_URLS] === 'string' ? data[STORAGE_KEYS.CRAWL_URLS].trim() : '';
  if (savedCrawlUrls && !BLOCKED_SOCIAL_HOST_RE.test(savedCrawlUrls)) {
    crawlUrlsEl.value = savedCrawlUrls;
  } else {
    crawlUrlsEl.value =
      tab?.url && /^https?:\/\//i.test(tab.url) && isPosHost(activeHost)
        ? tab.url
        : 'https://padma.ssbd.site/home';
    if (savedCrawlUrls && BLOCKED_SOCIAL_HOST_RE.test(savedCrawlUrls)) {
      await chrome.storage.local.set({ [STORAGE_KEYS.CRAWL_URLS]: crawlUrlsEl.value });
    }
  }
  if (activeHost && !tktDomainEl.value) {
    tktDomainEl.value = activeHost;
  }
  if (data[STORAGE_KEYS.CRAWL_STATE]) {
    renderCrawlState(data[STORAGE_KEYS.CRAWL_STATE]);
  }

  const rcpt = data[STORAGE_KEYS.RECEIPT_SETTINGS] || DEFAULT_RECEIPT;
  rcptShopEl.value = rcpt.shopName || '';
  rcptAddressEl.value = rcpt.address || '';
  rcptMobileEl.value = rcpt.mobile || '';
  rcptFooterEl.value = rcpt.footer || '';
  paperWidth = rcpt.paperWidth === 48 ? 48 : 32;
  document.querySelectorAll('#paper-width-toggle .seg-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.width) === paperWidth);
  });
  logoSizeBadge.textContent = paperWidth === 48 ? '576px (80mm)' : '384px (58mm)';
  rcptPreviewEl.textContent = buildThermalReceipt();

  renderTemplates();
  renderCustomDomains();
  renderSops();
  renderQaPlaybook();
}

init();
