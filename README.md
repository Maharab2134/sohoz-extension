# Shohoz Support Suite (Chrome Extension - Manifest V3)

An all-in-one **Shohoz Software POS Support Executive** productivity suite built as a zero-dependency Chrome Extension. Works seamlessly on `*.ssbd.site` and custom client domains without needing Python or any terminal setup.

---

## Installation (Office & Personal PC)

1. Open Google Chrome and go to `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `chrome-extension/` folder.
4. Pin **Shohoz Support Suite** to your Chrome toolbar.

---

## Features & Modules (4 Tabs + On-Page Floating Drawer)

1. **Tab 1 — Replies (Quick Reply & Template Manager)**
   - Pre-loaded with **14 A-to-Z Bangla & Banglish support templates** (Polite Greeting, AnyDesk Request, Thermal Margin Fix, Printer Offline, Barcode Scanner, Stock Mismatch, Sale Return, Cash Mismatch, Customer Delete SOP, Discount Hide Notice, Cache/419 Fix, Role Permissions, Data Backup, Dev Escalation).
   - Filter by **All / Bangla / Banglish**, instant keyword search, Add/Edit/Delete CRUD (`chrome.storage.local`), **Pack** button to restore missing default templates, 1-click **Copy**, **Insert**, and **Right-Click Context Menu** insertion into any chat box.

2. **Tab 2 — Thermal (POS Receipt & B&W Logo Formatter)**
   - **58mm (32 chars/line)** and **80mm (48 chars/line)** receipt header formatter with smart word-wrapping, space-based center alignment, and a **Preview with sample items** toggle.
   - **HTML5 Canvas Logo Processor**: Upload any shop logo, adjust B&W threshold (`60–220`), optional **Invert** toggle for dark logos, pure white background (`384px` for 58mm / `576px` for 80mm), and 1-click PNG download.

3. **Tab 3 — SOPs (In-Browser Auto-Crawler & Page Analyzer)**
   - **Analyze Current Page**: Scans the active tab's DOM (inputs, dropdowns, action buttons, table headers) in real time.
   - **Auto-Crawl POS Site(s)**: Uses your already logged-in Chrome session to crawl all sidebar/navbar menu pages in a background tab and save SOPs automatically.
   - **Import / Export**: Import or export `shohoz_sop_data.json` and export a formatted `system_manual.md`.
   - **Custom POS Domains**: Add non-`ssbd.site` client domains to enable the floating widget there too.

4. **Tab 4 — A-Z Q&A (Support Playbook & Dev Escalation Ticket Generator)**
   - Searchable A-to-Z client questions grouped by module (**POS & Print**, **Sales**, **Stock**, **Accounts**, **Setup**) with **Root Cause**, **Step-by-Step Support Checklist**, and **1-Click Copy / Insert Client Reply**.
   - **Dev Escalation Ticket Generator**: Auto-detects the current client domain and formats a clean Slack/WhatsApp/Jira bug or custom-request ticket.

5. **On-Page Floating Assistant Drawer (`*.ssbd.site` & custom domains)**
   - Draggable **Shohoz Support** button that opens a 3-tab side drawer (**Page SOPs**, **Quick Replies**, **A-Z Q&A**) right over the POS screen.
