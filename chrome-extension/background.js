/**
 * Shohoz Support Suite - Background Service Worker (Manifest V3)
 * - Loads shared A-Z templates & knowledge base from support_data.js
 * - Syncs Right-Click Context Menus for 1-click template insertion into chat inputs
 * - Registers/injects content scripts for user-added custom client domains
 * - Runs the In-Extension Multi-Domain Auto-Crawler
 */

importScripts('support_data.js');

const STORAGE_KEYS = {
  TEMPLATES: 'shohoz_templates',
  SOPS: 'shohoz_sops',
  CUSTOM_DOMAINS: 'shohoz_custom_domains',
  RECEIPT_SETTINGS: 'shohoz_receipt_settings',
  CRAWL_STATE: 'shohoz_crawl_state',
  CRAWL_URLS: 'shohoz_crawl_urls'
};

const DEFAULT_TEMPLATES = globalThis.SHOHOZ_SUPPORT_DATA?.DEFAULT_TEMPLATES || [];

const DEFAULT_RECEIPT_SETTINGS = {
  shopName: 'SHOHOZ SUPER SHOP',
  address: 'House 12, Road 4, Dhanmondi\nDhaka-1205, Bangladesh',
  mobile: '01700-000000',
  footer: 'Thank you for shopping with us!',
  paperWidth: 32
};

const CONTEXT_MENU_ROOT_ID = 'shohoz_root_menu';
const CONTEXT_MENU_ITEM_PREFIX = 'shohoz_tpl_';

let crawlStopRequested = false;
let activeCrawlTabId = null;

async function ensureDefaults() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.TEMPLATES,
    STORAGE_KEYS.SOPS,
    STORAGE_KEYS.CUSTOM_DOMAINS,
    STORAGE_KEYS.RECEIPT_SETTINGS,
    STORAGE_KEYS.CRAWL_STATE
  ]);

  const updates = {};
  const existingTemplates = Array.isArray(data[STORAGE_KEYS.TEMPLATES]) ? data[STORAGE_KEYS.TEMPLATES] : [];
  if (existingTemplates.length === 0) {
    updates[STORAGE_KEYS.TEMPLATES] = DEFAULT_TEMPLATES;
  } else {
    // Seamlessly add any newly introduced default templates without overwriting user edits
    const existingIds = new Set(existingTemplates.map((t) => t.id));
    const additions = DEFAULT_TEMPLATES.filter((t) => !existingIds.has(t.id));
    if (additions.length > 0 && existingTemplates.length <= 5) {
      updates[STORAGE_KEYS.TEMPLATES] = [...existingTemplates, ...additions];
    }
  }

  if (!Array.isArray(data[STORAGE_KEYS.SOPS])) {
    updates[STORAGE_KEYS.SOPS] = [];
  }
  if (!Array.isArray(data[STORAGE_KEYS.CUSTOM_DOMAINS])) {
    updates[STORAGE_KEYS.CUSTOM_DOMAINS] = [];
  }
  if (!data[STORAGE_KEYS.RECEIPT_SETTINGS]) {
    updates[STORAGE_KEYS.RECEIPT_SETTINGS] = DEFAULT_RECEIPT_SETTINGS;
  }
  if (!data[STORAGE_KEYS.CRAWL_STATE]) {
    updates[STORAGE_KEYS.CRAWL_STATE] = {
      running: false,
      crawledCount: 0,
      currentUrl: '',
      message: 'Ready to crawl using your logged-in Chrome session.'
    };
  }

  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
}

let menuRebuildQueue = Promise.resolve();

function createMenuItemAsync(options) {
  return new Promise((resolve) => {
    chrome.contextMenus.create(options, () => {
      // Read runtime.lastError to prevent "Unchecked runtime.lastError" warnings
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

function rebuildContextMenus() {
  menuRebuildQueue = menuRebuildQueue
    .then(async () => {
      const data = await chrome.storage.local.get([STORAGE_KEYS.TEMPLATES]);
      const templates = Array.isArray(data[STORAGE_KEYS.TEMPLATES]) ? data[STORAGE_KEYS.TEMPLATES] : [];

      await new Promise((resolve) => chrome.contextMenus.removeAll(() => {
        void chrome.runtime.lastError;
        resolve();
      }));

      await createMenuItemAsync({
        id: CONTEXT_MENU_ROOT_ID,
        title: 'Shohoz Support: Insert Template',
        contexts: ['editable']
      });

      if (templates.length === 0) {
        await createMenuItemAsync({
          id: `${CONTEXT_MENU_ITEM_PREFIX}empty`,
          parentId: CONTEXT_MENU_ROOT_ID,
          title: '(No templates saved)',
          enabled: false,
          contexts: ['editable']
        });
        return;
      }

      const seenIds = new Set();
      for (const tpl of templates) {
        if (!tpl?.id || seenIds.has(tpl.id)) continue;
        seenIds.add(tpl.id);
        await createMenuItemAsync({
          id: `${CONTEXT_MENU_ITEM_PREFIX}${tpl.id}`,
          parentId: CONTEXT_MENU_ROOT_ID,
          title: `[${tpl.category}] ${tpl.title}`,
          contexts: ['editable']
        });
      }
    })
    .catch((err) => {
      console.warn('[Shohoz] Context menu rebuild error:', err);
    });

  return menuRebuildQueue;
}

async function syncCustomDomainScripts() {
  const SCRIPT_ID = 'shohoz_custom_domains_widget';
  const data = await chrome.storage.local.get([STORAGE_KEYS.CUSTOM_DOMAINS]);
  const domains = Array.isArray(data[STORAGE_KEYS.CUSTOM_DOMAINS]) ? data[STORAGE_KEYS.CUSTOM_DOMAINS] : [];

  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
    if (existing.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
    }
  } catch (_) {
    // Ignore if none registered
  }

  const matches = [];
  for (const domain of domains) {
    const clean = String(domain || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (!clean) continue;
    const originPattern = `*://${clean}/*`;
    try {
      const hasPerm = await chrome.permissions.contains({ origins: [originPattern] });
      if (hasPerm) {
        matches.push(originPattern);
      }
    } catch (_) {
      // Skip invalid patterns
    }
  }

  if (matches.length > 0) {
    try {
      await chrome.scripting.registerContentScripts([
        {
          id: SCRIPT_ID,
          matches,
          js: ['support_data.js', 'content.js'],
          css: ['content.css'],
          runAt: 'document_idle'
        }
      ]);
    } catch (err) {
      console.warn('[Shohoz] Failed to register custom domain scripts:', err);
    }
  }
}

// ==================================================
// In-Extension Multi-Domain Auto-Crawler
// ==================================================
const SKIP_LINK_RE = /(logout|signout|sign-out|log-out|delete|destroy|remove|reset|javascript:|mailto:|tel:|^#)/i;

function normalizeSameOriginUrl(baseUrl, href, origin) {
  if (!href || SKIP_LINK_RE.test(href)) return null;
  try {
    const resolved = new URL(href, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    if (resolved.origin !== origin) return null;
    resolved.hash = '';
    return resolved.toString();
  } catch (_) {
    return null;
  }
}

function pageDomExtractorFunc() {
  const clean = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const unique = (arr) => [...new Set(arr.filter(Boolean))];
  const isVisible = (el) => {
    if (!el || el.closest('#shohoz-support-root')) return false;
    const st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
  };

  const navSelectors = [
    'nav a[href]',
    'aside a[href]',
    '.sidebar a[href]',
    '.main-sidebar a[href]',
    '.nav-sidebar a[href]',
    '.navbar a[href]',
    '.menu a[href]',
    '[role="navigation"] a[href]'
  ];
  const navLinks = [];
  const seenHref = new Set();
  document.querySelectorAll(navSelectors.join(',')).forEach((el) => {
    const href = el.getAttribute('href');
    if (!href || seenHref.has(href)) return;
    seenHref.add(href);
    navLinks.push({
      text: clean(el.innerText || el.getAttribute('title') || ''),
      href
    });
  });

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
  if (uInputs.length) summaryParts.push(`Fields (${uInputs.length}): ${uInputs.slice(0, 8).join(', ')}`);
  if (uButtons.length) summaryParts.push(`Actions (${uButtons.length}): ${uButtons.slice(0, 8).join(', ')}`);
  if (uTables.length) summaryParts.push(`Columns: ${uTables.slice(0, 10).join(', ')}`);

  return {
    sop: {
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
      source: 'extension-auto-crawler'
    },
    navLinks
  };
}

function waitForTabComplete(tabId, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      clearTimeout(timer);
      resolve(ok);
    };

    const onUpdated = (updatedId, changeInfo) => {
      if (updatedId === tabId && changeInfo.status === 'complete') {
        setTimeout(() => finish(true), 450);
      }
    };

    const timer = setTimeout(() => finish(false), timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);

    chrome.tabs.get(tabId).then((t) => {
      if (t?.status === 'complete') {
        setTimeout(() => finish(true), 450);
      }
    }).catch(() => finish(false));
  });
}

async function setCrawlState(patch) {
  const current = await chrome.storage.local.get([STORAGE_KEYS.CRAWL_STATE]);
  const next = { ...(current[STORAGE_KEYS.CRAWL_STATE] || {}), ...patch };
  await chrome.storage.local.set({ [STORAGE_KEYS.CRAWL_STATE]: next });
}

async function upsertSopInStorage(entry) {
  const current = await chrome.storage.local.get([STORAGE_KEYS.SOPS]);
  const list = Array.isArray(current[STORAGE_KEYS.SOPS]) ? current[STORAGE_KEYS.SOPS] : [];
  const idx = list.findIndex((item) => item.id === entry.id);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...entry };
  } else {
    list.unshift(entry);
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: list });
}

async function runAutoCrawl(startUrls, maxPagesPerDomain = 20) {
  crawlStopRequested = false;
  let totalCrawled = 0;
  let skippedAuth = 0;

  await setCrawlState({
    running: true,
    crawledCount: 0,
    currentUrl: startUrls[0] || '',
    message: 'Starting background crawler...'
  });

  try {
    const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
    activeCrawlTabId = tab.id;

    for (const rawStart of startUrls) {
      if (crawlStopRequested) break;
      let startParsed;
      try {
        startParsed = new URL(rawStart);
      } catch (_) {
        continue;
      }

      const origin = startParsed.origin;
      const queue = [startParsed.toString()];
      const visited = new Set();

      while (queue.length > 0 && visited.size < maxPagesPerDomain) {
        if (crawlStopRequested) break;
        const targetUrl = queue.shift();
        if (visited.has(targetUrl)) continue;
        visited.add(targetUrl);

        await setCrawlState({
          running: true,
          crawledCount: totalCrawled,
          currentUrl: targetUrl,
          message: `Scanning (${visited.size}/${maxPagesPerDomain}): ${targetUrl}`
        });

        try {
          await chrome.tabs.update(activeCrawlTabId, { url: targetUrl });
          const loaded = await waitForTabComplete(activeCrawlTabId, 15000);
          if (!loaded) continue;

          const liveTab = await chrome.tabs.get(activeCrawlTabId);
          const finalUrl = liveTab?.url || targetUrl;
          const finalParsed = new URL(finalUrl);

          if (
            finalParsed.pathname.toLowerCase().includes('login') &&
            !new URL(targetUrl).pathname.toLowerCase().includes('login')
          ) {
            skippedAuth++;
            continue;
          }

          const results = await chrome.scripting.executeScript({
            target: { tabId: activeCrawlTabId },
            func: pageDomExtractorFunc
          });

          const payload = results?.[0]?.result;
          if (!payload?.sop) continue;

          await upsertSopInStorage(payload.sop);
          totalCrawled++;

          for (const link of payload.navLinks || []) {
            const nextUrl = normalizeSameOriginUrl(finalUrl, link.href, origin);
            if (nextUrl && !visited.has(nextUrl) && !queue.includes(nextUrl)) {
              queue.push(nextUrl);
            }
          }
        } catch (err) {
          console.warn('[Shohoz Crawl] Error on', targetUrl, err);
        }
      }
    }
  } finally {
    if (activeCrawlTabId !== null) {
      try {
        await chrome.tabs.remove(activeCrawlTabId);
      } catch (_) {
        // Tab may already be closed
      }
      activeCrawlTabId = null;
    }

    const finalMsg = crawlStopRequested
      ? `Stopped. Saved ${totalCrawled} page SOP(s).`
      : skippedAuth > 0 && totalCrawled === 0
        ? 'Redirected to login. Please log into the POS in Chrome first, then re-run.'
        : `Completed! Saved ${totalCrawled} page SOP(s).`;

    await setCrawlState({
      running: false,
      crawledCount: totalCrawled,
      currentUrl: '',
      message: finalMsg
    });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureDefaults();
  await rebuildContextMenus();
  await syncCustomDomainScripts();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureDefaults();
  await rebuildContextMenus();
  await syncCustomDomainScripts();
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes[STORAGE_KEYS.TEMPLATES]) {
    await rebuildContextMenus();
  }
  if (changes[STORAGE_KEYS.CUSTOM_DOMAINS]) {
    await syncCustomDomainScripts();
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id || !String(info.menuItemId).startsWith(CONTEXT_MENU_ITEM_PREFIX)) return;

  const tplId = String(info.menuItemId).slice(CONTEXT_MENU_ITEM_PREFIX.length);
  const data = await chrome.storage.local.get([STORAGE_KEYS.TEMPLATES]);
  const templates = Array.isArray(data[STORAGE_KEYS.TEMPLATES]) ? data[STORAGE_KEYS.TEMPLATES] : [];
  const tpl = templates.find((t) => t.id === tplId);
  if (!tpl) return;

  try {
    await chrome.tabs.sendMessage(tab.id, {
      type: 'INSERT_TEMPLATE',
      text: tpl.text
    });
  } catch (_) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (textToInsert) => {
          const el = document.activeElement;
          if (!el) return;
          if (el.isContentEditable) {
            document.execCommand('insertText', false, textToInsert);
            el.dispatchEvent(new Event('input', { bubbles: true }));
          } else if ('value' in el) {
            const start = el.selectionStart ?? el.value.length;
            const end = el.selectionEnd ?? el.value.length;
            el.value = el.value.slice(0, start) + textToInsert + el.value.slice(end);
            el.selectionStart = el.selectionEnd = start + textToInsert.length;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          }
        },
        args: [tpl.text]
      });
    } catch (err) {
      console.warn('[Shohoz] Context menu insert failed:', err);
    }
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'SYNC_CUSTOM_DOMAINS') {
    syncCustomDomainScripts().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message?.type === 'START_AUTO_CRAWL') {
    const urls = Array.isArray(message.urls) ? message.urls : [];
    const maxPages = Number(message.maxPages) || 20;
    runAutoCrawl(urls, maxPages);
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === 'STOP_AUTO_CRAWL') {
    crawlStopRequested = true;
    sendResponse({ ok: true });
    return true;
  }
  return false;
});
