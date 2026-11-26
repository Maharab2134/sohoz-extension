/**
 * Shohoz Support Suite - Popup Script (Manifest V3)
 * Handles:
 *  1. Quick Reply & Template Manager (14 A-Z Bangla/Banglish templates, CRUD, Copy, Insert)
 *  2. Thermal POS Receipt Formatter (58mm/80mm + sample items) & B&W Canvas Logo Processor (Threshold + Invert)
 *  3. Auto-Page Analyzer, Background Multi-Domain Crawler, JSON/MD Export & Custom Domains
 *  4. A-Z Support Executive Q&A Playbook + Dev Escalation Ticket Generator
 */

const STORAGE_KEYS = {
  TEMPLATES: 'shohoz_templates',
  SOPS: 'shohoz_sops',
  CUSTOM_DOMAINS: 'shohoz_custom_domains',
  RECEIPT_SETTINGS: 'shohoz_receipt_settings',
  CRAWL_STATE: 'shohoz_crawl_state',
  CRAWL_URLS: 'shohoz_crawl_urls'
};

const SUPPORT_DATA = globalThis.SHOHOZ_SUPPORT_DATA || {
  DEFAULT_TEMPLATES: [],
  QA_PLAYBOOK: []
};

let templates = [];
let sops = [];
let customDomains = [];
let activeCategory = 'All';
let activeQaCategory = 'All';
let loadedLogoImage = null;
let paperWidth = 32;

// --- Toast ---
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
const tplTextEl = document.getElementById('tpl-text');
const tplFormTitleEl = document.getElementById('tpl-form-title');

function renderTemplates() {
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
    tplListEl.innerHTML = `<div class="empty-state">No templates found. Click <b>+ Add</b> or <b>Pack</b> to load A-Z replies.</div>`;
    return;
  }

  tplListEl.innerHTML = filtered
    .map(
      (t) => `
      <div class="card">
        <div class="row justify-between items-center gap-sm">
          <span class="item-title">${escapeHtml(t.title)}</span>
          <div class="row gap-sm">
            ${t.tag ? `<span class="badge badge-indigo">${escapeHtml(t.tag)}</span>` : ''}
            <span class="badge ${t.category === 'Bangla' ? 'badge-teal' : 'badge-amber'}">${escapeHtml(t.category)}</span>
          </div>
        </div>
        <div class="item-body">${escapeHtml(t.text)}</div>
        <div class="row justify-end gap-sm">
          <button class="btn btn-xs tpl-edit" data-id="${escapeHtml(t.id)}" type="button">Edit</button>
          <button class="btn btn-xs btn-danger tpl-del" data-id="${escapeHtml(t.id)}" type="button">Delete</button>
          <button class="btn btn-xs tpl-insert" data-id="${escapeHtml(t.id)}" type="button">Insert</button>
          <button class="btn btn-xs btn-primary tpl-copy" data-id="${escapeHtml(t.id)}" type="button">Copy</button>
        </div>
      </div>
    `
    )
    .join('');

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
      tplTextEl.value = item.text;
      tplFormTitleEl.textContent = 'Edit Template';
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

document.querySelectorAll('#tab-replies .filter-pills .pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('#tab-replies .filter-pills .pill').forEach((p) => p.classList.remove('active'));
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
  showToast(`Added ${missing.length} A-Z support template(s)!`);
});

document.getElementById('tpl-cancel-btn').addEventListener('click', () => {
  tplFormEl.classList.add('hidden');
});

tplFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const editId = tplEditIdEl.value.trim();
  const title = tplTitleEl.value.trim();
  const category = tplCatEl.value;
  const text = tplTextEl.value.trim();
  if (!title || !text) return;

  if (editId) {
    templates = templates.map((t) =>
      t.id === editId ? { ...t, title, category, text, updatedAt: new Date().toISOString() } : t
    );
    showToast('Template updated!');
  } else {
    templates.unshift({
      id: `tpl_${Date.now()}`,
      title,
      category,
      tag: 'Custom',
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
const logoThresholdEl = document.getElementById('logo-threshold');
const logoThresholdValEl = document.getElementById('logo-threshold-val');
const logoInvertEl = document.getElementById('logo-invert');
const logoCanvas = document.getElementById('logo-canvas');
const logoPlaceholder = document.getElementById('logo-placeholder');
const logoDownloadBtn = document.getElementById('logo-download-btn');
const logoSizeBadge = document.getElementById('logo-size-badge');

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
// TAB 3: Auto-Page Analyzer & SOP Knowledge Base
// ==========================================
const analyzeBtn = document.getElementById('analyze-page-btn');
const analyzeStatusEl = document.getElementById('analyze-status');
const sopImportBtn = document.getElementById('sop-import-btn');
const sopExportBtn = document.getElementById('sop-export-btn');
const sopExportMdBtn = document.getElementById('sop-export-md-btn');
const sopFileInput = document.getElementById('sop-file-input');
const crawlUrlsEl = document.getElementById('crawl-urls');
const crawlMaxPagesEl = document.getElementById('crawl-max-pages');
const crawlStartBtn = document.getElementById('crawl-start-btn');
const crawlStopBtn = document.getElementById('crawl-stop-btn');
const crawlStatusEl = document.getElementById('crawl-status');
const sopSearchEl = document.getElementById('sop-search');
const sopCountEl = document.getElementById('sop-count');
const sopListEl = document.getElementById('sop-list');
const customDomainInput = document.getElementById('custom-domain-input');
const addDomainBtn = document.getElementById('add-domain-btn');
const customDomainListEl = document.getElementById('custom-domain-list');

function renderCustomDomains() {
  if (customDomains.length === 0) {
    customDomainListEl.innerHTML = '<span class="muted">Default: *.ssbd.site enabled automatically.</span>';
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

function renderSops() {
  const q = sopSearchEl.value.trim().toLowerCase();
  const filtered = sops.filter(
    (s) =>
      !q ||
      (s.title || '').toLowerCase().includes(q) ||
      (s.domain || '').toLowerCase().includes(q) ||
      (s.path || '').toLowerCase().includes(q) ||
      (s.notes || '').toLowerCase().includes(q)
  );

  sopCountEl.textContent = `${filtered.length} SOP${filtered.length === 1 ? '' : 's'}`;

  if (filtered.length === 0) {
    sopListEl.innerHTML = `<div class="empty-state">No SOPs yet. Click <b>Analyze Current Page</b> or <b>Start Auto-Crawl</b> above.</div>`;
    return;
  }

  sopListEl.innerHTML = filtered
    .map(
      (s) => `
      <div class="card">
        <div class="row justify-between items-center gap-sm">
          <span class="item-title">${escapeHtml(s.title || s.path)}</span>
          <span class="badge badge-teal">${escapeHtml(s.domain || 'custom')}</span>
        </div>
        <div class="item-meta">${escapeHtml(s.path || '/')}</div>
        ${s.inputs?.length ? `<div class="item-meta"><b>Inputs:</b> ${escapeHtml(s.inputs.slice(0, 6).join(', '))}</div>` : ''}
        ${s.buttons?.length ? `<div class="item-meta"><b>Buttons:</b> ${escapeHtml(s.buttons.slice(0, 6).join(', '))}</div>` : ''}
        ${s.tableHeaders?.length ? `<div class="item-meta"><b>Tables:</b> ${escapeHtml(s.tableHeaders.slice(0, 6).join(', '))}</div>` : ''}
        <div class="item-body">${escapeHtml(s.notes || '')}</div>
        <div class="row justify-end gap-sm">
          <button class="btn btn-xs btn-danger sop-del" data-id="${escapeHtml(s.id)}" type="button">Delete</button>
        </div>
      </div>
    `
    )
    .join('');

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

async function upsertSop(entry) {
  const idx = sops.findIndex((s) => s.id === entry.id);
  if (idx >= 0) sops[idx] = { ...sops[idx], ...entry };
  else sops.unshift(entry);
  await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: sops });
  renderSops();
}

analyzeBtn.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || tab.url.startsWith('chrome://')) {
    analyzeStatusEl.textContent = 'Cannot analyze internal browser pages.';
    return;
  }

  analyzeStatusEl.textContent = 'Scanning page DOM...';
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'ANALYZE_PAGE' });
    if (res?.ok && res.data) {
      await upsertSop(res.data);
      analyzeStatusEl.textContent = `Saved SOP for ${res.data.domain}${res.data.path}`;
      showToast('Page analyzed & saved!');
      return;
    }
  } catch (_) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['support_data.js', 'content.js'] });
      await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ['content.css'] });
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'ANALYZE_PAGE' });
      if (res?.ok && res.data) {
        await upsertSop(res.data);
        analyzeStatusEl.textContent = `Saved SOP for ${res.data.domain}${res.data.path}`;
        showToast('Page analyzed & saved!');
        return;
      }
    } catch (err) {
      analyzeStatusEl.textContent = `Scan failed: ${err.message}`;
    }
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
    `_Generated on ${new Date().toISOString()} by Shohoz Support Suite Extension_`,
    ''
  ];
  if (sops.length === 0) {
    lines.push('No SOPs captured yet.');
  } else {
    for (const [dom, items] of Object.entries(grouped)) {
      lines.push(`## Domain: \`${dom}\``, '');
      for (const item of items) {
        lines.push(`### ${item.title || item.path} (\`${item.path || '/'}\`)`);
        if (item.url) lines.push(`- **URL:** ${item.url}`);
        if (item.category) lines.push(`- **Module:** \`${item.category}\``);
        if (item.inputs?.length) lines.push(`- **Form Inputs & Dropdowns:** ${item.inputs.join(', ')}`);
        if (item.buttons?.length) lines.push(`- **Action Buttons:** ${item.buttons.join(', ')}`);
        if (item.tableHeaders?.length) lines.push(`- **Table Headers:** ${item.tableHeaders.join(', ')}`);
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

function renderCrawlState(state) {
  const running = Boolean(state?.running);
  crawlStartBtn.disabled = running;
  crawlStartBtn.textContent = running ? 'Crawling...' : 'Start Auto-Crawl';
  crawlStopBtn.classList.toggle('hidden', !running);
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
  chrome.runtime.sendMessage({ type: 'START_AUTO_CRAWL', urls: lines, maxPages });
  renderCrawlState({ running: true, message: 'Starting background crawler...' });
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
    .map(
      (qa) => `
      <div class="card">
        <div class="row justify-between items-center gap-sm">
          <span class="item-title">${escapeHtml(qa.question)}</span>
          <span class="badge badge-teal">${escapeHtml(qa.category)}</span>
        </div>
        <div class="qa-cause"><b>Why:</b> ${escapeHtml(qa.cause)}</div>
        <ol class="qa-steps">${qa.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
        <div class="qa-reply">${escapeHtml(qa.reply)}</div>
        <div class="row justify-end gap-sm">
          <button class="btn btn-xs qa-insert" data-id="${escapeHtml(qa.id)}" type="button">Insert</button>
          <button class="btn btn-xs btn-primary qa-copy" data-id="${escapeHtml(qa.id)}" type="button">Copy Client Reply</button>
        </div>
      </div>
    `
    )
    .join('');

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
  ticketToggleBtn.textContent = isHidden ? 'Open' : 'Close';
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

  if (typeof data[STORAGE_KEYS.CRAWL_URLS] === 'string' && data[STORAGE_KEYS.CRAWL_URLS].trim()) {
    crawlUrlsEl.value = data[STORAGE_KEYS.CRAWL_URLS];
  } else {
    crawlUrlsEl.value = tab?.url && /^https?:\/\//i.test(tab.url) ? tab.url : 'https://padma.ssbd.site/home';
  }
  if (activeHost && !tktDomainEl.value) {
    tktDomainEl.value = activeHost;
  }
  if (data[STORAGE_KEYS.CRAWL_STATE]) {
    renderCrawlState(data[STORAGE_KEYS.CRAWL_STATE]);
  }

  const rcpt = data[STORAGE_KEYS.RECEIPT_SETTINGS] || {
    shopName: 'SHOHOZ SUPER SHOP',
    address: 'House 12, Road 4, Dhanmondi\nDhaka-1205, Bangladesh',
    mobile: '01700-000000',
    footer: 'Thank you for shopping with us!',
    paperWidth: 32
  };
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
