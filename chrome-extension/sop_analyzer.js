/**
 * Shohoz Support Suite - Shared SOP Deep Analyzer & Formatter
 * Safely visits/performs all non-security/non-destructive buttons (tabs, dropdowns,
 * action menus, modals, drawers, collapse panels, SPA views), waits patiently for
 * dynamic content to load, extracts all page texts, and writes structured SOPs.
 */

(() => {
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();

  const unique = (arr) => {
    const out = [];
    const seen = new Set();
    for (const item of arr) {
      const val = typeof item === 'string' ? clean(item) : item;
      if (!val) continue;
      const key = typeof val === 'string' ? val.toLowerCase() : JSON.stringify(val);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(val);
      }
    }
    return out;
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Important / sensitive / social / commit actions that MUST ask user permission before clicking
  const IMPORTANT_ACTION_RE =
    /\b(logout|log\s*out|sign\s*out|signout|password|passcode|pin\s*code|2fa|otp|token|secret|api\s*key|revoke|lock\s*screen|delete|remove|destroy|trash|erase|void|wipe|purge|deactivate|disable|suspend|ban|terminate|save|submit|store|update|confirm|approve|reject|decline|accept|pay\s*now|checkout|complete\s*sale|finalize|place\s*order|purchase|buy\s*now|transfer|withdraw|deposit|print|download|export|import|upload|reset|clear\s*all|backup|restore|send|sms|email|message|chat|call|add\s*friend|friend|follow|unfollow|connect|invite|request|like|unlike|react|love|share|post|comment|reply|subscribe|unsubscribe|join|leave|block|unblock|report|poke)\b/i;

  const SKIP_LINK_RE =
    /(logout|signout|sign-out|log-out|password|delete|destroy|remove|reset|print|export|download|add[-_]?friend|friend|follow|javascript:|mailto:|tel:|^#)/i;

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    if (el.closest && el.closest('#shohoz-support-root')) return false;
    const st = window.getComputedStyle(el);
    if (!st || st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const waitForSettled = async (baseMs = 600, maxExtraMs = 1200) => {
    await sleep(baseMs);
    const start = Date.now();
    while (Date.now() - start < maxExtraMs) {
      const spinner = document.querySelector(
        '.spinner-border:not(.d-none), .spinner-grow:not(.d-none), .loading:not(.d-none), .loader:not(.d-none), .swal2-loading'
      );
      if (!spinner || !isVisible(spinner)) break;
      await sleep(200);
    }
  };

  const getFieldLabel = (el) => {
    let labelText = '';
    if (el.id) {
      try {
        const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (lbl) labelText = clean(lbl.innerText);
      } catch (_) {
        // Ignore invalid CSS selector edge cases
      }
    }
    if (!labelText) {
      const parentLbl = el.closest('label');
      if (parentLbl) labelText = clean(parentLbl.innerText);
    }
    if (!labelText) {
      const group = el.closest('.form-group, .mb-3, .mb-2, .field, .input-group, .form-row, td');
      if (group) {
        const lbl = group.querySelector('label, .control-label, .form-label, .input-group-text');
        if (lbl) labelText = clean(lbl.innerText);
      }
    }
    if (!labelText) {
      labelText = clean(
        el.getAttribute('aria-label') ||
          el.getAttribute('placeholder') ||
          el.getAttribute('title') ||
          el.getAttribute('name') ||
          ''
      );
    }
    return labelText.replace(/\s*\*\s*$/, '').trim();
  };

  const extractFieldsInScope = (scopeEl) => {
    const fields = [];
    const seen = new Set();
    scopeEl
      .querySelectorAll(
        'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]), select, textarea'
      )
      .forEach((el) => {
        if (!isVisible(el)) return;
        const label = getFieldLabel(el);
        if (!label) return;

        const tag = el.tagName.toLowerCase();
        const type = tag === 'select' ? 'dropdown' : tag === 'textarea' ? 'textarea' : (el.type || 'text').toLowerCase();
        const required = Boolean(el.required || el.getAttribute('aria-required') === 'true');
        const placeholder = clean(el.getAttribute('placeholder') || '');

        let options = [];
        if (tag === 'select') {
          options = Array.from(el.options)
            .map((o) => clean(o.text))
            .filter((t) => t && !/^(--|select|choose|all\s*--)/i.test(t))
            .slice(0, 8);
        }

        const key = `${label.toLowerCase()}|${type}`;
        if (seen.has(key)) return;
        seen.add(key);

        fields.push({
          label,
          type,
          required,
          placeholder: placeholder && placeholder.toLowerCase() !== label.toLowerCase() ? placeholder : '',
          options
        });
      });
    return fields;
  };

  const getButtonLabel = (el) => {
    const raw =
      el.innerText ||
      el.value ||
      el.getAttribute('title') ||
      el.getAttribute('aria-label') ||
      el.getAttribute('data-original-title') ||
      el.getAttribute('data-bs-original-title') ||
      '';
    const text = clean(raw);
    if (text) return text;
    const icon = el.querySelector('i[class], svg');
    if (icon) {
      const cls = String(icon.getAttribute('class') || '');
      if (/edit|pencil/i.test(cls)) return 'Edit';
      if (/eye|view/i.test(cls)) return 'View';
      if (/plus|add/i.test(cls)) return 'Add';
      if (/trash|delete/i.test(cls)) return 'Delete';
      if (/cog|gear|setting/i.test(cls)) return 'Settings';
      if (/ellipsis|dots|menu/i.test(cls)) return 'Menu';
    }
    return '';
  };

  const classifyButton = (el, label) => {
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    const role = (el.getAttribute('role') || '').toLowerCase();
    const toggle = (el.getAttribute('data-bs-toggle') || el.getAttribute('data-toggle') || '').toLowerCase();
    const href = tag === 'a' ? (el.getAttribute('href') || '').trim() : '';

    if (/\b(logout|log\s*out|sign\s*out|signout|password|2fa|otp|token|revoke)\b/i.test(label)) {
      return 'Security';
    }
    if (/\b(add\s*friend|friend|follow|unfollow|connect|invite|request|like|unlike|react|love|share|post|comment|reply|subscribe|join|leave|poke|message|chat|call|send)\b/i.test(label)) {
      return 'Important';
    }
    if (/\b(delete|remove|destroy|trash|erase|void|cancel|deactivate|disable|suspend)\b/i.test(label) || el.classList.contains('btn-danger')) {
      return 'Danger';
    }
    if (/\b(save|submit|store|update|confirm|approve|reject|decline|accept|pay|checkout|finalize|purchase|buy|transfer|reset|restore|backup)\b/i.test(label)) {
      return 'Submit';
    }
    if (/\b(print|download|export|import|upload)\b/i.test(label)) {
      return 'Export/Print';
    }
    if (role === 'tab' || toggle === 'tab' || toggle === 'pill') return 'Tab';
    if (toggle === 'modal' || el.hasAttribute('data-target') || el.hasAttribute('data-bs-target')) {
      return toggle === 'collapse' ? 'Collapse' : 'Modal';
    }
    if (toggle === 'collapse') return 'Collapse';
    if (toggle === 'dropdown' || el.classList.contains('dropdown-toggle')) return 'Dropdown';
    if (type === 'submit') return 'Submit';
    if (href && !href.startsWith('#') && !/^javascript:/i.test(href)) return 'Link';
    if (/\b(filter|search|find|apply)\b/i.test(label)) return 'Filter';
    if (/\b(add|new|create|plus|\+)\b/i.test(label)) return 'Create';
    if (/\b(view|detail|info|help|preview|history|ledger|edit)\b/i.test(label)) return 'View/Edit';
    return 'Action';
  };

  const extractButtonsInScope = (scopeEl) => {
    const list = [];
    const seen = new Set();
    scopeEl
      .querySelectorAll(
        'button, input[type="submit"], input[type="button"], a.btn, .btn, [role="button"], .nav-tabs a, .nav-tabs button, .nav-pills a, .nav-pills button, [role="tab"], [data-bs-toggle="tab"], [data-toggle="tab"]'
      )
      .forEach((el) => {
        if (!isVisible(el)) return;
        const label = getButtonLabel(el);
        if (!label || label.length > 60) return;
        const kind = classifyButton(el, label);
        const href = el.tagName.toLowerCase() === 'a' ? (el.getAttribute('href') || '').trim() : '';
        const key = `${label.toLowerCase()}|${kind}`;
        if (seen.has(key)) return;
        seen.add(key);
        list.push({
          label,
          kind,
          target: href && !href.startsWith('#') && !/^javascript:/i.test(href) ? href : ''
        });
      });
    return list;
  };

  const extractTablesInScope = (scopeEl) => {
    const headers = [];
    scopeEl.querySelectorAll('table').forEach((table) => {
      if (!isVisible(table)) return;
      let ths = Array.from(table.querySelectorAll('thead th'));
      if (ths.length === 0) {
        const firstRow = table.querySelector('tr');
        if (firstRow) ths = Array.from(firstRow.querySelectorAll('th'));
      }
      ths.forEach((th) => {
        const txt = clean(th.innerText);
        if (txt && txt.length <= 50) headers.push(txt);
      });
    });
    return unique(headers);
  };

  const extractTextsInScope = (scopeEl) => {
    const texts = [];
    const selectors = [
      'h1',
      'h2',
      'h3',
      'h4',
      '.page-title',
      '.card-title',
      '.card-header',
      '.box-title',
      '.panel-title',
      '.modal-title',
      '.alert',
      '.callout',
      '.help-block',
      '.form-text',
      'small.text-muted',
      '.empty-state',
      '.dataTables_empty',
      '.toast-body',
      '.swal2-html-container',
      'p'
    ];
    scopeEl.querySelectorAll(selectors.join(',')).forEach((el) => {
      if (!isVisible(el)) return;
      if (el.closest('nav, aside, .sidebar, .main-sidebar, .pagination')) return;
      const txt = clean(el.innerText);
      if (!txt || txt.length < 2 || txt.length > 260) return;
      texts.push(txt);
    });
    return unique(texts).slice(0, 70);
  };

  const extractBreadcrumbs = () => {
    const crumbs = [];
    document
      .querySelectorAll('.breadcrumb li, .breadcrumb-item, nav[aria-label="breadcrumb"] li')
      .forEach((el) => {
        if (!isVisible(el)) return;
        const txt = clean(el.innerText);
        if (txt) crumbs.push(txt);
      });
    return unique(crumbs).slice(0, 6);
  };

  const extractNavLinks = () => {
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
    const links = [];
    const seen = new Set();

    const addLink = (el, isInPage = false) => {
      if (el.closest('#shohoz-support-root')) return;
      if (el.closest('.pagination, [aria-label*="pagination" i]')) return;
      const href = (el.getAttribute('href') || '').trim();
      if (!href || SKIP_LINK_RE.test(href) || seen.has(href)) return;
      if (/[?&]page=\d+/i.test(href)) return;
      const label = clean(el.innerText || el.getAttribute('title') || '');
      if (IMPORTANT_ACTION_RE.test(label)) return;
      seen.add(href);

      let group = '';
      if (!isInPage) {
        const parentTree = el.closest('.has-treeview, .menu-item, .nav-item, li.dropdown');
        if (parentTree) {
          const parentLink = parentTree.querySelector(':scope > a, :scope > button');
          if (parentLink && parentLink !== el) {
            group = clean(parentLink.innerText);
          }
        }
      }
      links.push({ text: label, href, group });
    };

    document.querySelectorAll(navSelectors.join(',')).forEach((el) => addLink(el, false));
    // Also collect safe in-page action/card route links (Add, Create, Settings, Details)
    document
      .querySelectorAll('main a.btn[href], .content a.btn[href], .card a[href], table a[href]')
      .forEach((el) => {
        if (!isVisible(el)) return;
        addLink(el, true);
      });

    return links;
  };

  const isExternalNavLink = (el) => {
    if (el.tagName.toLowerCase() !== 'a') return false;
    const href = (el.getAttribute('href') || '').trim();
    const toggle = (el.getAttribute('data-bs-toggle') || el.getAttribute('data-toggle') || '').toLowerCase();
    const role = (el.getAttribute('role') || '').toLowerCase();
    return Boolean(
      href &&
        !href.startsWith('#') &&
        !/^javascript:/i.test(href) &&
        toggle !== 'tab' &&
        toggle !== 'modal' &&
        toggle !== 'collapse' &&
        toggle !== 'dropdown' &&
        role !== 'tab'
    );
  };

  const needsUserPermission = (el, label) => {
    if (!label || label.length > 60) return false;
    if (IMPORTANT_ACTION_RE.test(label)) return true;
    if (el.classList.contains('btn-danger')) return true;
    if (String(el.getAttribute('data-method') || '').toUpperCase() === 'DELETE') return true;
    if (String(el.getAttribute('onclick') || '').match(/location\.|window\.open|print\(|delete|remove/i)) {
      return true;
    }

    const type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'submit' || type === 'reset') return true;

    const tag = el.tagName.toLowerCase();
    if (tag !== 'button' && tag !== 'input' && tag !== 'a') {
      const hasUiAttr =
        el.hasAttribute('data-toggle') ||
        el.hasAttribute('data-bs-toggle') ||
        el.hasAttribute('aria-controls') ||
        el.hasAttribute('aria-expanded') ||
        el.hasAttribute('aria-haspopup');
      if (!hasUiAttr) return true;
    }
    return false;
  };

  const findOpenModalOrDialog = () => {
    const candidates = document.querySelectorAll(
      '.modal.show, .modal[style*="display: block"], [role="dialog"]:not([aria-hidden="true"]), .offcanvas.show, .swal2-popup, .ant-modal-wrap:not([style*="display: none"]), .MuiDialog-root'
    );
    for (const el of candidates) {
      if (isVisible(el) && !el.closest('#shohoz-support-root')) {
        return el;
      }
    }
    return null;
  };

  const findOpenDropdownMenu = (triggerEl) => {
    const parent = triggerEl.closest('.dropdown, .btn-group, .dropup, .dropend, .dropstart');
    if (parent) {
      const menu = parent.querySelector('.dropdown-menu.show, .dropdown-menu[style*="display: block"], ul.dropdown-menu');
      if (menu && isVisible(menu)) return menu;
    }
    const globalMenus = document.querySelectorAll('.dropdown-menu.show, [role="menu"], .ant-dropdown:not(.ant-dropdown-hidden)');
    for (const m of globalMenus) {
      if (isVisible(m) && !m.closest('#shohoz-support-root')) return m;
    }
    return null;
  };

  const closeModalSafely = async (modalEl) => {
    if (!modalEl) return;
    const closeTrigger = modalEl.querySelector(
      '[data-bs-dismiss="modal"], [data-dismiss="modal"], .btn-close, button.close, .swal2-close, .swal2-cancel, [aria-label="Close"]'
    );
    if (closeTrigger && isVisible(closeTrigger)) {
      closeTrigger.click();
    } else {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    }
    await sleep(250);
  };

  const getActiveTabPanel = () => {
    return (
      document.querySelector('.tab-content .tab-pane.active, .tab-content .tab-pane.show, [role="tabpanel"]:not([hidden])') ||
      null
    );
  };

  const expandSidebarSubmenusSafely = async () => {
    const toggles = Array.from(
      document.querySelectorAll(
        'aside a[href="#"], .sidebar a[href="#"], .main-sidebar .has-treeview > a, [data-bs-toggle="collapse"][href^="#"], [data-toggle="collapse"][href^="#"]'
      )
    ).slice(0, 15);

    for (const el of toggles) {
      if (!isVisible(el)) continue;
      if (el.closest('#shohoz-support-root')) continue;
      if (el.getAttribute('aria-expanded') === 'true') continue;
      const label = getButtonLabel(el);
      if (IMPORTANT_ACTION_RE.test(label)) continue;
      try {
        el.click();
        await sleep(100);
      } catch (_) {
        // Ignore click failures
      }
    }
  };

  const executeAndCaptureClick = async (el, label, startUrl, paceMs, visitedSpaUrls, isApprovedImportant = false) => {
    const beforeTexts = new Set(extractTextsInScope(document.body));
    const beforeFields = new Set(extractFieldsInScope(document.body).map((f) => f.label));
    const beforeButtons = new Set(extractButtonsInScope(document.body).map((b) => b.label));

    el.scrollIntoView({ block: 'center' });
    await sleep(80);
    el.click();
    await waitForSettled(paceMs, 1200);

    // Case A: SPA navigation changed URL without unloading page
    if (window.location.href !== startUrl) {
      const spaNorm = window.location.href.replace(/\/+$/, '');
      let interaction = null;
      if (!visitedSpaUrls.has(spaNorm)) {
        visitedSpaUrls.add(spaNorm);
        const routeTitle = clean(document.querySelector('h1, .page-title, .card-title')?.innerText) || window.location.pathname;
        const rFields = extractFieldsInScope(document.body);
        const rButtons = extractButtonsInScope(document.body);
        const rTables = extractTablesInScope(document.body);
        const rTexts = extractTextsInScope(document.body);

        interaction = {
          trigger: label,
          kind: isApprovedImportant ? 'Approved Route' : 'Route View',
          revealedTitle: `${routeTitle} (${window.location.pathname})`,
          revealedFields: rFields.map((f) => f.label).slice(0, 12),
          revealedButtons: rButtons.map((b) => b.label).slice(0, 10),
          revealedTables: rTables.slice(0, 10),
          revealedTexts: rTexts.slice(0, 6)
        };
      }

      history.back();
      await waitForSettled(paceMs, 1200);
      return interaction;
    }

    // Case B: Modal / Offcanvas / Dialog opened
    const modalEl = findOpenModalOrDialog();
    if (modalEl) {
      const modalTitle =
        clean(modalEl.querySelector('.modal-title, h1, h2, h3, h4, h5')?.innerText) || `${label} Dialog`;
      const mFields = extractFieldsInScope(modalEl);
      const mButtons = extractButtonsInScope(modalEl);
      const mTables = extractTablesInScope(modalEl);
      const mTexts = extractTextsInScope(modalEl);

      const interaction = {
        trigger: label,
        kind: isApprovedImportant ? 'Approved Modal' : 'Modal',
        revealedTitle: modalTitle,
        revealedFields: mFields.map((f) => (f.options?.length ? `${f.label} (${f.options.slice(0, 3).join('/')})` : f.label)).slice(0, 14),
        revealedButtons: mButtons.map((b) => b.label).slice(0, 10),
        revealedTables: mTables.slice(0, 8),
        revealedTexts: mTexts.slice(0, 8)
      };

      await closeModalSafely(modalEl);
      return interaction;
    }

    // Case C: Dropdown / Action menu opened
    const menuEl = findOpenDropdownMenu(el);
    if (menuEl) {
      const items = Array.from(menuEl.querySelectorAll('a, button, .dropdown-item, [role="menuitem"], li'))
        .map((m) => clean(m.innerText))
        .filter((t) => t && t.length <= 50);
      const uniqueItems = unique(items);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      if (el.getAttribute('aria-expanded') === 'true') el.click();
      await sleep(180);
      if (uniqueItems.length) {
        return {
          trigger: label,
          kind: 'Dropdown',
          revealedTitle: `${label} Menu (${uniqueItems.length} options)`,
          revealedFields: [],
          revealedButtons: uniqueItems.slice(0, 14),
          revealedTables: [],
          revealedTexts: []
        };
      }
      return null;
    }

    // Case D: Inline Collapse / Panel / Dynamic UI reveal
    const targetSel =
      el.getAttribute('data-bs-target') ||
      el.getAttribute('data-target') ||
      (el.getAttribute('href')?.startsWith('#') ? el.getAttribute('href') : '');
    let scopeEl = null;
    if (targetSel && targetSel.length > 1) {
      try {
        const found = document.querySelector(targetSel);
        if (found && isVisible(found)) scopeEl = found;
      } catch (_) {
        // Ignore invalid selector
      }
    }

    if (scopeEl) {
      const cFields = extractFieldsInScope(scopeEl);
      const cButtons = extractButtonsInScope(scopeEl);
      const cTables = extractTablesInScope(scopeEl);
      const cTexts = extractTextsInScope(scopeEl);
      if (el.getAttribute('aria-expanded') === 'true') {
        el.click();
        await sleep(150);
      }
      return {
        trigger: label,
        kind: 'Panel',
        revealedTitle: `${label} Section`,
        revealedFields: cFields.map((f) => f.label).slice(0, 12),
        revealedButtons: cButtons.map((b) => b.label).slice(0, 10),
        revealedTables: cTables.slice(0, 8),
        revealedTexts: cTexts.slice(0, 6)
      };
    }

    const newFields = extractFieldsInScope(document.body).map((f) => f.label).filter((l) => !beforeFields.has(l));
    const newButtons = extractButtonsInScope(document.body).map((b) => b.label).filter((l) => !beforeButtons.has(l));
    const newTexts = extractTextsInScope(document.body).filter((t) => !beforeTexts.has(t));

    if (newFields.length || newButtons.length || newTexts.length) {
      return {
        trigger: label,
        kind: isApprovedImportant ? 'Approved Action' : 'UI Action',
        revealedTitle: `${label} Result`,
        revealedFields: newFields.slice(0, 10),
        revealedButtons: newButtons.slice(0, 10),
        revealedTables: [],
        revealedTexts: newTexts.slice(0, 6)
      };
    }

    return {
      trigger: label,
      kind: isApprovedImportant ? 'Approved Click' : 'Clicked',
      revealedTitle: isApprovedImportant ? 'Approved click performed' : 'Clicked (no modal/new fields opened)',
      revealedFields: [],
      revealedButtons: [],
      revealedTables: [],
      revealedTexts: []
    };
  };

  const inspectInteractiveElements = async (paceMs = 600) => {
    const interactions = [];
    const pendingImportantButtons = [];
    const seenImportantKeys = new Set();
    const startUrl = window.location.href;
    const seenTriggers = new Set();
    const visitedSpaUrls = new Set([startUrl.replace(/\/+$/, '')]);
    const seenModalTargets = new Set();

    // 1. Click all safe Tabs patiently
    const tabSelectors = '[role="tab"], [data-bs-toggle="tab"], [data-toggle="tab"], .nav-tabs a, .nav-tabs button, .nav-pills a, .nav-pills button';
    const tabs = Array.from(document.querySelectorAll(tabSelectors)).filter((el) => isVisible(el));
    const initiallyActiveTab = tabs.find(
      (t) => t.classList.contains('active') || t.getAttribute('aria-selected') === 'true'
    );

    for (const tabEl of tabs.slice(0, 18)) {
      const label = getButtonLabel(tabEl);
      if (!label || seenTriggers.has(`tab:${label.toLowerCase()}`)) continue;
      if (IMPORTANT_ACTION_RE.test(label)) {
        const key = label.toLowerCase();
        if (!seenImportantKeys.has(key)) {
          seenImportantKeys.add(key);
          pendingImportantButtons.push({ label, kind: classifyButton(tabEl, label) });
        }
        continue;
      }

      const href = tabEl.tagName.toLowerCase() === 'a' ? (tabEl.getAttribute('href') || '').trim() : '';
      const toggle = (tabEl.getAttribute('data-bs-toggle') || tabEl.getAttribute('data-toggle') || '').toLowerCase();
      if (href && !href.startsWith('#') && !/^javascript:/i.test(href) && toggle !== 'tab' && toggle !== 'pill') continue;

      seenTriggers.add(`tab:${label.toLowerCase()}`);
      try {
        tabEl.scrollIntoView({ block: 'nearest' });
        tabEl.click();
        await waitForSettled(Math.max(350, Math.round(paceMs * 0.7)), 900);
        if (window.location.href !== startUrl) {
          history.back();
          await waitForSettled(500, 800);
          continue;
        }

        const panel = getActiveTabPanel() || document.body;
        const fields = extractFieldsInScope(panel);
        const buttons = extractButtonsInScope(panel);
        const tables = extractTablesInScope(panel);
        const texts = extractTextsInScope(panel).slice(0, 10);

        interactions.push({
          trigger: label,
          kind: 'Tab',
          revealedTitle: label,
          revealedFields: fields.map((f) => f.label).slice(0, 12),
          revealedButtons: buttons.map((b) => b.label).slice(0, 10),
          revealedTables: tables.slice(0, 10),
          revealedTexts: texts.slice(0, 6)
        });
      } catch (_) {
        // Skip failing tab
      }
    }

    if (initiallyActiveTab && isVisible(initiallyActiveTab)) {
      try {
        initiallyActiveTab.click();
        await sleep(200);
      } catch (_) {
        // Ignore restore failure
      }
    }

    // 2. Click all safe UI buttons automatically; hold important buttons for user permission
    const allBtnCandidates = Array.from(
      document.querySelectorAll(
        'button, input[type="button"], input[type="submit"], a.btn, .btn, [role="button"], [data-bs-toggle="modal"], [data-toggle="modal"], [data-bs-toggle="collapse"], [data-toggle="collapse"], [data-bs-toggle="dropdown"], [data-toggle="dropdown"], .dropdown-toggle'
      )
    );

    let performedCount = 0;
    const MAX_CLICKS_PER_PAGE = 25;

    for (const el of allBtnCandidates) {
      if (!isVisible(el)) continue;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
      if (el.closest('nav, aside, .sidebar, .main-sidebar, .pagination, #shohoz-support-root')) continue;
      if (el.getAttribute('role') === 'tab' || el.closest('.nav-tabs, .nav-pills')) continue;

      const label = getButtonLabel(el);
      if (!label || label.length > 60) continue;
      if (isExternalNavLink(el)) continue;

      if (needsUserPermission(el, label)) {
        const key = label.toLowerCase();
        if (!seenImportantKeys.has(key)) {
          seenImportantKeys.add(key);
          const rawKind = classifyButton(el, label);
          const kind = rawKind === 'Action' ? 'Important' : rawKind;
          pendingImportantButtons.push({ label, kind });
        }
        continue;
      }

      if (performedCount >= MAX_CLICKS_PER_PAGE) continue;

      const dedupeKey = `btn:${label.toLowerCase()}`;
      if (seenTriggers.has(dedupeKey)) continue;

      const modalTarget = (el.getAttribute('data-bs-target') || el.getAttribute('data-target') || '').trim();
      if (modalTarget && seenModalTargets.has(modalTarget)) continue;

      seenTriggers.add(dedupeKey);
      if (modalTarget) seenModalTargets.add(modalTarget);
      performedCount++;

      try {
        const interaction = await executeAndCaptureClick(el, label, startUrl, paceMs, visitedSpaUrls, false);
        if (interaction) interactions.push(interaction);
      } catch (_) {
        // Continue safely to next button
      }
    }

    return {
      interactions,
      performedCount,
      pendingImportantButtons
    };
  };

  async function performApprovedClicks(approvedLabels = [], paceMs = 750) {
    const wanted = new Set(
      (Array.isArray(approvedLabels) ? approvedLabels : []).map((l) => clean(l).toLowerCase()).filter(Boolean)
    );
    if (wanted.size === 0) {
      return { ok: true, interactions: [], performedLabels: [] };
    }

    const startUrl = window.location.href;
    const visitedSpaUrls = new Set([startUrl.replace(/\/+$/, '')]);
    const candidates = Array.from(
      document.querySelectorAll(
        'button, input[type="button"], input[type="submit"], a.btn, .btn, [role="button"], [role="tab"], [data-bs-toggle], [data-toggle]'
      )
    );

    const interactions = [];
    const performedLabels = [];
    const doneKeys = new Set();

    for (const el of candidates) {
      if (!isVisible(el)) continue;
      if (el.closest('#shohoz-support-root')) continue;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;

      const label = getButtonLabel(el);
      const key = label.toLowerCase();
      if (!label || !wanted.has(key) || doneKeys.has(key)) continue;

      doneKeys.add(key);
      performedLabels.push(label);

      try {
        const interaction = await executeAndCaptureClick(el, label, startUrl, paceMs, visitedSpaUrls, true);
        if (interaction) interactions.push(interaction);
      } catch (_) {
        // Continue
      }
    }

    return { ok: true, interactions, performedLabels };
  }

  const buildReadableGuide = ({ title, path, fields, buttonDetails, tableHeaders, interactions, pageTexts }) => {
    const stats = [];
    if (fields.length) stats.push(`${fields.length} form field${fields.length > 1 ? 's' : ''}`);
    if (tableHeaders.length) stats.push(`${tableHeaders.length} table column${tableHeaders.length > 1 ? 's' : ''}`);
    if (buttonDetails.length) stats.push(`${buttonDetails.length} button${buttonDetails.length > 1 ? 's' : ''}`);
    if (interactions.length) stats.push(`${interactions.length} inspected trigger${interactions.length > 1 ? 's' : ''}`);

    const summary = stats.length
      ? `${title} (${path}) provides ${stats.join(', ')}.`
      : `${title} (${path}) POS screen.`;

    const steps = [];
    if (fields.length > 0) {
      const topFields = fields.slice(0, 5).map((f) => f.label).join(', ');
      steps.push(`Fill or filter using the available fields: ${topFields}${fields.length > 5 ? ', etc.' : '.'}`);
    }
    const richInteractions = interactions.filter((it) => it.kind !== 'Clicked');
    if (richInteractions.length > 0) {
      const triggers = richInteractions.slice(0, 4).map((it) => `"${it.trigger}" (${it.kind})`).join(', ');
      steps.push(`Interactive triggers verified: ${triggers}.`);
    }
    if (tableHeaders.length > 0) {
      steps.push(`Review listed records in the table (${tableHeaders.slice(0, 6).join(', ')}${tableHeaders.length > 6 ? '...' : ''}).`);
    }
    const primaryActions = buttonDetails.filter((b) => b.kind !== 'Tab').slice(0, 5).map((b) => `"${b.label}"`);
    if (primaryActions.length > 0) {
      steps.push(`Available page actions: ${primaryActions.join(', ')}.`);
    }
    if (pageTexts.length > 0 && steps.length === 0) {
      steps.push(`Key page content: ${pageTexts[0]}`);
    }

    return { summary, guideSteps: steps };
  };

  async function analyzePage(options = {}) {
    const domain = window.location.hostname || 'local';
    const deepInspect = options.deepInspect !== false;
    const expandNav = options.expandNav === true;
    const paceMs = Number(options.paceMs) || 600;

    if (expandNav) {
      await expandSidebarSubmenusSafely();
    }

    await waitForSettled(Math.min(450, paceMs), 1000);

    const path = window.location.pathname || '/';
    const slug = `${domain}_${path}`
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase();
    const pathParts = path.split('/').filter(Boolean);
    const category = pathParts[0] ? pathParts[0].toLowerCase() : 'home';

    const h1Text = clean(document.querySelector('h1, .page-title, .content-header h1, .card-title')?.innerText);
    const docTitle = clean(document.title);
    const title = h1Text && h1Text.length <= 70 ? h1Text : docTitle || path;

    const breadcrumbs = extractBreadcrumbs();
    const fields = extractFieldsInScope(document.body);
    const buttonDetails = extractButtonsInScope(document.body);
    const tableHeaders = extractTablesInScope(document.body);
    const pageTexts = extractTextsInScope(document.body);

    let interactions = [];
    let performedCount = 0;
    let pendingImportantButtons = [];

    if (deepInspect) {
      const inspectResult = await inspectInteractiveElements(paceMs);
      interactions = inspectResult.interactions;
      performedCount = inspectResult.performedCount;
      pendingImportantButtons = inspectResult.pendingImportantButtons;
    }

    const navLinks = extractNavLinks();

    const inputs = fields.map((f) =>
      f.options && f.options.length ? `${f.label} [${f.options.slice(0, 4).join(', ')}]` : f.label
    );
    const buttons = buttonDetails.map((b) => b.label);

    const { summary, guideSteps } = buildReadableGuide({
      title,
      path,
      fields,
      buttonDetails,
      tableHeaders,
      interactions,
      pageTexts
    });

    const sop = {
      id: `sop_${slug.slice(0, 80)}`,
      domain,
      url: window.location.href,
      path,
      title,
      category,
      breadcrumbs,
      summary,
      guideSteps,
      fields,
      buttonDetails,
      interactions,
      performedClicks: performedCount,
      pendingImportantButtons,
      skippedSecurityButtons: pendingImportantButtons.map((b) => `${b.label} (${b.kind})`),
      pageTexts,
      inputs,
      buttons,
      tableHeaders,
      notes: '',
      updatedAt: new Date().toISOString(),
      source: deepInspect ? 'deep-page-analyzer' : 'quick-page-analyzer'
    };

    return { sop, navLinks };
  }

  function getCleanSummary(s) {
    if (s.summary) return s.summary;
    if (s.notes && !/^Module:\s*.*\|/i.test(s.notes)) {
      return s.notes;
    }
    const stats = [];
    const fCount = s.fields?.length || s.inputs?.length || 0;
    const bCount = s.buttonDetails?.length || s.buttons?.length || 0;
    const tCount = s.tableHeaders?.length || 0;
    if (fCount) stats.push(`${fCount} field${fCount > 1 ? 's' : ''}`);
    if (bCount) stats.push(`${bCount} action${bCount > 1 ? 's' : ''}`);
    if (tCount) stats.push(`${tCount} table column${tCount > 1 ? 's' : ''}`);
    return stats.length
      ? `${s.title || s.path} includes ${stats.join(', ')}.`
      : `${s.title || s.path || 'POS Page'} reference.`;
  }

  function formatSopPlainText(s) {
    const lines = [];
    lines.push(`=== ${s.title || s.path || 'POS Page SOP'} ===`);
    lines.push(`URL: ${s.url || `${s.domain || ''}${s.path || '/'}`}`);
    if (s.breadcrumbs?.length) lines.push(`Navigation: ${s.breadcrumbs.join(' > ')}`);
    const overview = getCleanSummary(s);
    if (overview) lines.push(`\nOverview:\n${overview}`);

    if (s.guideSteps?.length) {
      lines.push(`\nHow to Use (SOP Steps):`);
      s.guideSteps.forEach((st, i) => lines.push(`${i + 1}. ${st}`));
    }

    const fieldsList = s.fields?.length
      ? s.fields.map((f) => `${f.label} (${f.type}${f.required ? ', required' : ''}${f.options?.length ? `: ${f.options.join(', ')}` : ''})`)
      : s.inputs || [];
    if (fieldsList.length) {
      lines.push(`\nForm Fields & Filters (${fieldsList.length}):`);
      fieldsList.forEach((f) => lines.push(`- ${f}`));
    }

    const btnsList = s.buttonDetails?.length
      ? s.buttonDetails.map((b) => `${b.label} [${b.kind}]`)
      : s.buttons || [];
    if (btnsList.length) {
      lines.push(`\nButtons & Actions (${btnsList.length}):`);
      btnsList.forEach((b) => lines.push(`- ${b}`));
    }

    if (s.interactions?.length) {
      lines.push(`\nPerformed & Inspected Triggers (${s.interactions.length}):`);
      s.interactions.forEach((it) => {
        lines.push(`- [${it.kind}] ${it.trigger} -> ${it.revealedTitle || 'Opened'}`);
        if (it.revealedFields?.length) lines.push(`  Fields: ${it.revealedFields.join(', ')}`);
        if (it.revealedButtons?.length) lines.push(`  Buttons/Options: ${it.revealedButtons.join(', ')}`);
        if (it.revealedTexts?.length) lines.push(`  Text: ${it.revealedTexts.join(' | ')}`);
      });
    }

    if (s.skippedSecurityButtons?.length) {
      lines.push(`\nSafely Skipped (Security/Submit/Delete): ${s.skippedSecurityButtons.join(', ')}`);
    }

    if (s.tableHeaders?.length) {
      lines.push(`\nTable Columns (${s.tableHeaders.length}):\n${s.tableHeaders.join(' | ')}`);
    }

    if (s.pageTexts?.length) {
      lines.push(`\nExtracted Page Texts:`);
      s.pageTexts.forEach((t) => lines.push(`- ${t}`));
    }

    if (s.customNotes) {
      lines.push(`\nSupport Notes:\n${s.customNotes}`);
    }

    return lines.join('\n');
  }

  function formatSopMarkdown(s) {
    const lines = [];
    lines.push(`### ${s.title || s.path} (\`${s.path || '/'}\`)`);
    if (s.url) lines.push(`- **URL:** ${s.url}`);
    if (s.breadcrumbs?.length) lines.push(`- **Navigation:** ${s.breadcrumbs.join(' > ')}`);
    const overview = getCleanSummary(s);
    if (overview) lines.push(`- **Overview:** ${overview}`);

    if (s.guideSteps?.length) {
      lines.push(`- **SOP Steps:**`);
      s.guideSteps.forEach((st, i) => lines.push(`  ${i + 1}. ${st}`));
    }

    const fieldsList = s.fields?.length
      ? s.fields.map((f) => `${f.label} (${f.type}${f.options?.length ? `: ${f.options.join(', ')}` : ''})`)
      : s.inputs || [];
    if (fieldsList.length) lines.push(`- **Form Fields:** ${fieldsList.join(', ')}`);

    const btnsList = s.buttonDetails?.length
      ? s.buttonDetails.map((b) => `${b.label} (${b.kind})`)
      : s.buttons || [];
    if (btnsList.length) lines.push(`- **Buttons:** ${btnsList.join(', ')}`);

    if (s.tableHeaders?.length) lines.push(`- **Table Columns:** ${s.tableHeaders.join(', ')}`);

    if (s.interactions?.length) {
      lines.push(`- **Performed Button & Tab Inspections:**`);
      s.interactions.forEach((it) => {
        const bits = [];
        if (it.revealedFields?.length) bits.push(`Fields: ${it.revealedFields.join(', ')}`);
        if (it.revealedButtons?.length) bits.push(`Buttons/Options: ${it.revealedButtons.join(', ')}`);
        if (it.revealedTexts?.length) bits.push(`Text: ${it.revealedTexts[0]}`);
        lines.push(`  - **${it.trigger}** (${it.kind}): ${bits.join(' · ') || it.revealedTitle}`);
      });
    }

    if (s.skippedSecurityButtons?.length) {
      lines.push(`- **Safely Skipped (Security/Submit/Delete):** ${s.skippedSecurityButtons.join(', ')}`);
    }

    if (s.pageTexts?.length) {
      lines.push(`- **Page Texts:** ${s.pageTexts.slice(0, 12).join(' | ')}`);
    }

    if (s.customNotes) {
      lines.push(`- **Support Notes:** ${s.customNotes}`);
    }

    return lines.join('\n');
  }

  globalThis.SHOHOZ_SOP_ANALYZER = {
    analyzePage,
    performApprovedClicks,
    formatSopPlainText,
    formatSopMarkdown,
    getCleanSummary
  };
})();
