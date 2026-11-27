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
          js: ['support_data.js', 'sop_analyzer.js', 'content.js'],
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
const SKIP_LINK_RE = /(logout|signout|sign-out|log-out|password|2fa|otp|delete|destroy|remove|reset|print|export|download|add[-_]?friend|friend|follow|javascript:|mailto:|tel:|^#)/i;
const BLOCKED_SOCIAL_HOST_RE =
  /(^|\.)(facebook\.com|fb\.com|messenger\.com|instagram\.com|threads\.net|whatsapp\.com|x\.com|twitter\.com|linkedin\.com|youtube\.com|tiktok\.com|reddit\.com|discord\.com|telegram\.org|snapchat\.com|pinterest\.com|google\.com|gmail\.com|github\.com|gitlab\.com|amazon\.|daraz\.)/i;

function canonicalizeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    u.hash = '';
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.replace(/\/+$/, '');
    }
    u.searchParams.sort();
    return u.toString();
  } catch (_) {
    return String(rawUrl || '').trim();
  }
}

function normalizeSameOriginUrl(baseUrl, href, origin) {
  if (!href || SKIP_LINK_RE.test(href)) return null;
  try {
    const resolved = new URL(href, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    if (resolved.origin !== origin) return null;
    if (resolved.searchParams.has('page')) return null;
    return canonicalizeUrl(resolved.toString());
  } catch (_) {
    return null;
  }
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
        setTimeout(() => finish(true), 800);
      }
    };

    const timer = setTimeout(() => finish(false), timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);

    chrome.tabs.get(tabId).then((t) => {
      if (t?.status === 'complete') {
        setTimeout(() => finish(true), 800);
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
    const preservedNotes = list[idx].customNotes || '';
    list[idx] = { ...list[idx], ...entry, customNotes: entry.customNotes || preservedNotes };
  } else {
    list.unshift(entry);
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.SOPS]: list });
}

async function runAutoCrawl(startUrls, maxPagesPerDomain = 25, deepInspect = true, paceMs = 800, skipVisited = true) {
  crawlStopRequested = false;
  let totalCrawled = 0;
  let interactionsCount = 0;
  let skippedAuth = 0;
  let skippedAlreadyVisited = 0;
  const maxTotal = Math.max(1, startUrls.length * maxPagesPerDomain);

  // Build global visited set across the whole crawl (and saved SOPs when skipVisited is enabled)
  const visited = new Set();
  const visitedSopIds = new Set();
  const savedLinksByOrigin = new Map();
  const sopsWithLinks = new Set();

  if (skipVisited) {
    const stored = await chrome.storage.local.get([STORAGE_KEYS.SOPS]);
    const existingSops = Array.isArray(stored[STORAGE_KEYS.SOPS]) ? stored[STORAGE_KEYS.SOPS] : [];
    for (const s of existingSops) {
      if (s?.id) visitedSopIds.add(s.id);
      if (s?.url) {
        visited.add(canonicalizeUrl(s.url));
      } else if (s?.domain && s?.path) {
        const cleanPath = s.path === '/' ? '/' : s.path.replace(/\/+$/, '');
        visited.add(`https://${s.domain}${cleanPath}`);
      }
      if (Array.isArray(s?.discoveredLinks) && s.discoveredLinks.length > 0 && s.url) {
        try {
          const orig = new URL(s.url).origin;
          if (!savedLinksByOrigin.has(orig)) savedLinksByOrigin.set(orig, []);
          const arr = savedLinksByOrigin.get(orig);
          for (const lnk of s.discoveredLinks) {
            const c = canonicalizeUrl(lnk);
            if (!arr.includes(c)) arr.push(c);
          }
          sopsWithLinks.add(canonicalizeUrl(s.url));
        } catch (_) {
          // Ignore malformed saved URL
        }
      }
    }
  }

  await setCrawlState({
    running: true,
    crawledCount: 0,
    queueCount: startUrls.length,
    interactionsCount: 0,
    maxPages: maxTotal,
    currentUrl: startUrls[0] || '',
    currentTitle: '',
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

      if (BLOCKED_SOCIAL_HOST_RE.test(startParsed.hostname)) {
        await setCrawlState({
          running: false,
          message: `Blocked "${startParsed.hostname}": Auto-Crawl only runs on POS systems, not social/personal websites.`
        });
        return;
      }

      const origin = startParsed.origin;
      const canonStart = canonicalizeUrl(startParsed.toString());
      const queue = [];
      let pagesScannedThisDomain = 0;

      // Seed queue with any unvisited links discovered from earlier scans of this domain
      const knownDomainLinks = savedLinksByOrigin.get(origin) || [];
      for (const lnk of knownDomainLinks) {
        if (!visited.has(lnk) && !queue.includes(lnk)) {
          queue.push(lnk);
        }
      }

      let seedDiscoveryOnlyUrl = null;
      if (!visited.has(canonStart)) {
        queue.unshift(canonStart);
      } else if (queue.length === 0) {
        if (sopsWithLinks.has(canonStart)) {
          skippedAlreadyVisited++;
          continue;
        }
        // Start page was previously scanned without storing nav links: discover links once without re-scanning it
        seedDiscoveryOnlyUrl = canonStart;
        queue.push(canonStart);
      } else {
        skippedAlreadyVisited++;
      }

      while (queue.length > 0 && pagesScannedThisDomain < maxPagesPerDomain) {
        if (crawlStopRequested) break;
        const targetUrl = queue.shift();
        const canonTarget = canonicalizeUrl(targetUrl);
        const isDiscoveryOnly = seedDiscoveryOnlyUrl === canonTarget;

        if (!isDiscoveryOnly && visited.has(canonTarget)) {
          skippedAlreadyVisited++;
          continue;
        }
        visited.add(canonTarget);

        await setCrawlState({
          running: true,
          crawledCount: totalCrawled,
          queueCount: queue.length,
          interactionsCount,
          maxPages: maxTotal,
          currentUrl: canonTarget,
          message: isDiscoveryOnly
            ? `Finding unvisited menu links from ${canonTarget}`
            : `Scanning (${pagesScannedThisDomain + 1}/${maxPagesPerDomain}): ${canonTarget}`
        });

        try {
          await chrome.tabs.update(activeCrawlTabId, { url: canonTarget });
          const loaded = await waitForTabComplete(activeCrawlTabId, 15000);
          if (!loaded) continue;

          const liveTab = await chrome.tabs.get(activeCrawlTabId);
          const finalUrl = canonicalizeUrl(liveTab?.url || canonTarget);
          const finalParsed = new URL(finalUrl);

          if (
            finalParsed.pathname.toLowerCase().includes('login') &&
            !new URL(canonTarget).pathname.toLowerCase().includes('login')
          ) {
            skippedAuth++;
            continue;
          }

          if (!isDiscoveryOnly && finalUrl !== canonTarget && visited.has(finalUrl)) {
            skippedAlreadyVisited++;
            continue;
          }
          visited.add(finalUrl);

          await chrome.scripting.executeScript({
            target: { tabId: activeCrawlTabId },
            files: ['sop_analyzer.js']
          });

          const results = await chrome.scripting.executeScript({
            target: { tabId: activeCrawlTabId },
            func: (inspectFlag, pace) =>
              globalThis.SHOHOZ_SOP_ANALYZER.analyzePage({ deepInspect: inspectFlag, expandNav: true, paceMs: pace }),
            args: [isDiscoveryOnly ? false : deepInspect, paceMs]
          });

          const payload = results?.[0]?.result;
          if (!payload) continue;

          const discoveredLinks = [];
          for (const link of payload.navLinks || []) {
            const nextUrl = normalizeSameOriginUrl(finalUrl, link.href, origin);
            if (!nextUrl) continue;
            if (!discoveredLinks.includes(nextUrl)) discoveredLinks.push(nextUrl);
            if (!visited.has(nextUrl) && !queue.includes(nextUrl)) {
              queue.push(nextUrl);
            }
          }

          if (isDiscoveryOnly) {
            seedDiscoveryOnlyUrl = null;
            if (payload.sop?.id) {
              await upsertSopInStorage({ id: payload.sop.id, discoveredLinks });
            }
            skippedAlreadyVisited++;
            continue;
          }

          if (!payload.sop) continue;
          if (skipVisited && visitedSopIds.has(payload.sop.id)) {
            skippedAlreadyVisited++;
            continue;
          }

          visitedSopIds.add(payload.sop.id);
          payload.sop.discoveredLinks = discoveredLinks;
          await upsertSopInStorage(payload.sop);
          totalCrawled++;
          pagesScannedThisDomain++;
          interactionsCount += payload.sop.interactions?.length || 0;

          await setCrawlState({
            running: true,
            crawledCount: totalCrawled,
            queueCount: queue.length,
            interactionsCount,
            maxPages: maxTotal,
            currentUrl: finalUrl,
            currentTitle: payload.sop.title || '',
            message: `Saved "${payload.sop.title || finalParsed.pathname}" (${queue.length} queued)`
          });
        } catch (err) {
          console.warn('[Shohoz Crawl] Error on', canonTarget, err);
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
      ? `Stopped. Saved ${totalCrawled} new page SOP(s), ${interactionsCount} tab/modal inspection(s).`
      : skippedAuth > 0 && totalCrawled === 0
        ? 'Redirected to login. Please log into the POS in Chrome first, then re-run.'
        : totalCrawled === 0 && skippedAlreadyVisited > 0
          ? 'All discovered pages are already visited! Uncheck "Skip already visited" to re-crawl.'
          : `Completed! Saved ${totalCrawled} new page SOP(s) & inspected ${interactionsCount} triggers.${skippedAlreadyVisited ? ` (${skippedAlreadyVisited} already-visited skipped)` : ''}`;

    await setCrawlState({
      running: false,
      crawledCount: totalCrawled,
      queueCount: 0,
      interactionsCount,
      currentUrl: '',
      currentTitle: '',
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
    const maxPages = Number(message.maxPages) || 25;
    const deepInspect = message.deepInspect !== false;
    const paceMs = Number(message.paceMs) || 800;
    const skipVisited = message.skipVisited !== false;
    runAutoCrawl(urls, maxPages, deepInspect, paceMs, skipVisited);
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
