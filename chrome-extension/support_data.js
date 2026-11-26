/**
 * Shohoz Support Suite - Shared Support Knowledge Base (Single Source of Truth)
 * Contains:
 *  - Pre-loaded Bangla & Banglish Quick Reply Templates
 *  - A-to-Z Shohoz POS Support Executive Q&A Playbook (Client Questions, Root Cause, Steps & Reply)
 */

if (!globalThis.SHOHOZ_SUPPORT_DATA) {
  globalThis.SHOHOZ_SUPPORT_DATA = {
    DEFAULT_TEMPLATES: [
      {
        id: 'tpl_polite_greeting',
        title: 'Polite Greeting (Bangla)',
        category: 'Bangla',
        tag: 'General',
        text: 'আসসালামু আলাইকুম স্যার! সহজ সফটওয়্যার সাপোর্ট টিম থেকে বলছি। অনুগ্রহ করে আপনার শপের নাম (বা লিংক) এবং সমস্যার একটি স্ক্রিনশট/বিস্তারিত দিলে আমরা দ্রুত সমাধান করে দিচ্ছি।',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_anydesk_request',
        title: 'AnyDesk / Remote Support Request (Bangla)',
        category: 'Bangla',
        tag: 'Tech',
        text: 'স্যার, বিষয়টি সরাসরি আপনার পিসি থেকে চেক করে সমাধান করার জন্য অনুগ্রহ করে AnyDesk ওপেন করে আপনার ৯/১০ ডিজিটের আইডি কোডটি শেয়ার করবেন। কানেক্ট রিকোয়েস্ট গেলে Accept করে দেবেন।',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_discount_hide',
        title: 'Product Discount Hide Limitation Notice',
        category: 'Banglish',
        tag: 'POS & Print',
        text: 'Sir, POS system-e invoice print-er somoy product-wise discount column hide korar default option nei. Tobe global/overall discount off rakhte chaile Settings > POS Settings theke check korte paren, othoba custom invoice format-er jonno amader dev team-e request pathate parben.',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_customer_delete_sop',
        title: 'Customer Deletion SOP',
        category: 'Banglish',
        tag: 'Customer & Due',
        text: 'Sir, kono customer delete korar age oboshoy check korben tar kono due/ledger transaction ache kina. Jodi invoice ba payment history thake tahole customer delete kora jabe na (accounting integrity-r jonno). Customers > Customer List theke transaction-free customer-er Action menu-te Delete paben.',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_thermal_margin',
        title: 'Thermal Receipt Cut / Margin Fix (Banglish)',
        category: 'Banglish',
        tag: 'POS & Print',
        text: 'Sir, Chrome-e Print popup ashle "More settings"-e click kore: 1) Margins: None korun, 2) Headers and footers: Uncheck korun, 3) Scale: Default (100%) rakhun, 4) Paper size apnar printer onujayi 58mm ba 80mm select korun. Ete receipt kete jabe na ebong perfect print hobe.',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_printer_offline',
        title: 'Thermal Printer Not Printing Fix (Bangla)',
        category: 'Bangla',
        tag: 'POS & Print',
        text: 'স্যার, প্রিন্টার কাজ না করলে দয়া করে চেক করুন: ১) প্রিন্টারের পাওয়ার ও USB কেবল ঠিকমতো লাগানো আছে কিনা, ২) Windows-এর "Printers & Scanners" থেকে প্রিন্টারটি Online/Default হিসেবে সেট আছে কিনা এবং Queue-তে কোনো আটকে থাকা ডকুমেন্ট থাকলে Clear করে দিন। প্রয়োজনে প্রিন্টার অফ করে আবার অন করুন।',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_barcode_scanner',
        title: 'Barcode Scanner Not Scanning in POS (Banglish)',
        category: 'Banglish',
        tag: 'Stock & Barcode',
        text: 'Sir, barcode scan korar age ensure korun: 1) POS screen-er Product Search box-e cursor click kora ache, 2) Keyboard language English (US)-e ache (Bangla Bijoy/Avro on thakle barcode vul code type hoy), ebong 3) Notepad-e ekbar scan kore dekhun code-er sheshe auto Enter hocche kina.',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_stock_mismatch',
        title: 'Stock Mismatch / Negative Stock Check (Banglish)',
        category: 'Banglish',
        tag: 'Stock & Barcode',
        text: 'Sir, kono product-er stock kom ba beshi dekhale Product Ledger / Stock Report check korun. Purchase entry ba Opening Stock miss hole, othoba Sale Return / Stock Adjustment na kora thakle stock mismatch hoy. Stock > Stock Adjustment theke current physical stock match kore nite parben.',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_sale_return',
        title: 'Invoice Edit / Sale Return Process (Banglish)',
        category: 'Banglish',
        tag: 'Sales & Return',
        text: 'Sir, finalized invoice direct delete na kore Sale Return use kora uchit jate apnar cash o stock hisab thik thake. Sales > Sale List theke invoice-er Action menu-te Return/Edit option paben. Return korle stock auto add hoye jabe ebong cash/due adjust hobe.',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_cash_mismatch',
        title: 'Daily Cash & Accounts Mismatch (Banglish)',
        category: 'Banglish',
        tag: 'Accounts & Due',
        text: 'Sir, diner cash closing na mille Cashbook / Daily Report-e check korun: 1) Opening Cash thik chilo kina, 2) bKash/Nagad/Card payment gulo Cash hisabe entry hoyeche kina, 3) Customer Due Collection ba Expense entry bad poreche kina. Payment method filter korle difference dhora porbe.',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_cache_419',
        title: 'Slow Site / 419 Page Expired / Cache Fix (Bangla)',
        category: 'Bangla',
        tag: 'Tech',
        text: 'স্যার, পেজ লোড হতে দেরি হলে বা "419 Page Expired" / পুরনো ডেটা দেখালে কীবোর্ড থেকে Ctrl + Shift + R চাপ দিয়ে হার্ড রিলোড দিন অথবা লগআউট করে আবার লগইন করুন। এরপরও সমস্যা থাকলে ব্রাউজার Cache ক্লিয়ার করে চেষ্টা করুন।',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_role_permission',
        title: 'Cashier / Staff Permission Setup (Banglish)',
        category: 'Banglish',
        tag: 'Setup & Tech',
        text: 'Sir, apnar cashier ba staff-er access control korte Users > Role & Permission theke notun Role create kore shudhu POS Sale access din ebong Delete, Purchase Price, Profit Report permission off rakhun. Tarpor User create kore oi Role assign kore din.',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_backup_safety',
        title: 'Data Backup & Excel Export Info (Bangla)',
        category: 'Bangla',
        tag: 'Setup & Tech',
        text: 'স্যার, আপনার সব ডাটা আমাদের ক্লাউড সার্ভারে নিয়মিত অটো-ব্যাকআপ থাকে, তাই ডাটা হারানোর ভয় নেই। এছাড়াও আপনি যেকোনো রিপোর্ট (Sales, Stock, Ledger) থেকে Export/Excel বাটনে ক্লিক করে নিজের পিসিতে ব্যাকআপ সেভ রাখতে পারবেন।',
        updatedAt: '2026-11-26T00:00:00.000Z'
      },
      {
        id: 'tpl_escalated_dev',
        title: 'Escalated to Technical / Dev Team (Bangla)',
        category: 'Bangla',
        tag: 'General',
        text: 'স্যার, আপনার বিষয়টি আমরা নোট করে আমাদের টেকনিক্যাল/ডেভেলপমেন্ট টিমে ফরওয়ার্ড করেছি। চেক করে সমাধান হওয়া মাত্রই আমরা আপনাকে জানিয়ে দেবো। সাথে থাকার জন্য ধন্যবাদ।',
        updatedAt: '2026-11-26T00:00:00.000Z'
      }
    ],

    QA_PLAYBOOK: [
      {
        id: 'qa_thermal_cut',
        category: 'POS & Print',
        question: 'Print korle receipt-er side kete jay, chhoto hoye jay, ba khali page ber hoy?',
        cause: 'Chrome Print dialog-e wrong Margin, Header/Footer ON, Scale mismatch, ba wrong Paper Size (58mm vs 80mm) select kora thakle eta hoy.',
        steps: [
          'Ctrl+P / Print preview open kore "More settings" expand korun.',
          'Margins = "None", Options -> "Headers and footers" UNCHECK korun.',
          'Scale = "Default" (100%) ebong Paper Size = 58mm (or 80mm) select korun.',
          'Logo boro hole Tab 2 (Thermal POS) theke 384px/576px B&W logo baniye upload din.'
        ],
        reply: 'Sir, Chrome Print popup-e "More settings" open kore Margins: None korun, "Headers and footers" uncheck korun, Scale: Default rakhun ebong apnar printer onujayi 58mm ba 80mm paper select korun. Tahole receipt ar kete jabe na.'
      },
      {
        id: 'qa_printer_offline',
        category: 'POS & Print',
        question: 'Thermal printer-e print command jacche kintu paper ber hocche na / Offline dekhay?',
        cause: 'USB port change howa, Windows Print Spooler-e stuck job thaka, ba thermal roll ulto bhabe lagano.',
        steps: [
          'Thermal paper roll thik dik-e lagano ache kina check korun (shiny/coated side print head-er dike).',
          'Windows Settings > Printers & Scanners-e giye printer queue Clear korun.',
          'Printer-er USB cable khule abar lagan ba Printer Properties > Print Test Page din.'
        ],
        reply: 'স্যার, দয়া করে চেক করুন: ১) প্রিন্টারের USB ও পাওয়ার কেবল ঠিক আছে কিনা, ২) থার্মাল পেপার রোল উল্টো লাগানো হয়েছে কিনা, ৩) Windows "Printers & Scanners"-এ গিয়ে আটকে থাকা Print Queue Clear করে একটি Test Page দিয়ে দেখুন।'
      },
      {
        id: 'qa_discount_hide',
        category: 'POS & Print',
        question: 'POS invoice print-e product-wise Discount column hide kora jabe ki?',
        cause: 'Standard Shohoz POS invoice template-e itemized discount column built-in thake; user settings theke single column toggle thake na.',
        steps: [
          'Check Settings > POS Settings / Invoice Settings (global discount toggle ache kina).',
          'Client jodi strictly product-wise discount column hide korte chan, custom invoice modification lagbe.',
          'Tab 4-er Escalation Ticket Generator diye Dev Team-e custom request pathan.'
        ],
        reply: 'Sir, POS system-e invoice print-er somoy product-wise discount column hide korar default option nei. Tobe global discount off rakhte Settings > POS Settings check korte parben, ar custom invoice layout lagle ami dev team-e request diye dicchi.'
      },
      {
        id: 'qa_customer_delete',
        category: 'Accounts & Due',
        question: 'Customer delete korte gele delete hoy na ba error dey keno?',
        cause: 'Customer-er name-e sale invoice, payment collection, ba opening due/ledger entry thakle accounting integrity-r jonno delete block kora thake.',
        steps: [
          'Customers > Customer List theke oi customer-er Ledger / Transaction history check korun.',
          'Jodi kono invoice/payment thake, age segulo settle/return korte hobe othoba customer-ke Inactive rakhun.',
          'Transaction-free customer hole Action menu theke Delete kora jabe.'
        ],
        reply: 'Sir, kono customer-er under-e sale invoice, due ba payment ledger thakle accounting safety-r jonno system theke delete kora jay na. Apni transaction-free customer delete korte parben, othoba purono customer-ke Inactive kore rakhte parben.'
      },
      {
        id: 'qa_barcode_scan',
        category: 'Stock & Barcode',
        question: 'Barcode scanner diye scan korle product add hoy na ba vul code ashe keno?',
        cause: 'Keyboard input Bangla (Bijoy/Avro) mode-e thaka, cursor search box-e na thaka, ba scanner-er Auto-Enter (CR) suffix off thaka.',
        steps: [
          'Desktop/Taskbar-e keyboard language English (ENG) korun (Bangla thakle numeric barcode garbled hoy).',
          'POS screen-er Barcode/Search input-e click kore Notepad-e ekbar scan test korun.',
          'Notepad-e scan korar por cursor nicher line-e na namle scanner manual-er "Add CR/Enter Suffix" barcode scan korte hobe.'
        ],
        reply: 'Sir, barcode scan korar somoy keyboard language oboshoy English-e rakhben (Bijoy/Avro on thakle barcode scan hoy na). Tarpor POS search box-e cursor rekhe scan korun. Notepad-e scan kore check korun auto Enter hocche kina.'
      },
      {
        id: 'qa_stock_mismatch',
        category: 'Stock & Barcode',
        question: 'Product-er Stock kom/beshi ba Negative (-) dekhacche keno?',
        cause: 'Purchase entry na diye POS-e Allow Negative Stock diye sale kora, Sale Return skip kora, ba duplicate product code.',
        steps: [
          'Reports > Stock Report / Product Ledger-e giye oi product-er In/Out history dekhun.',
          'Opening Stock ba Purchase Invoice missing ache kina verify korun.',
          'Physical count onujayi thik korte Stock > Stock Adjustment / Damage entry din.'
        ],
        reply: 'Sir, Purchase ba Opening Stock entry na diye sale korle stock minus dekhate pare. Apni Product Ledger-e In/Out history check korte parben ebong Stock > Stock Adjustment theke physical stock-er sathe match kore nite parben.'
      },
      {
        id: 'qa_sale_return',
        category: 'Sales & Return',
        question: 'Customer product ferot dile ba invoice-e vul hole edit/return korbo kivabe?',
        cause: 'Completed POS sale directly delete korle cashbook o stock report-e discrepancy toiri hoy; tai Sale Return use korte hoy.',
        steps: [
          'Sales > Sale List theke invoice number search korun.',
          'Action button theke "Return" / "Sale Return" select kore return quantity din.',
          'Refund cash/due adjust hole stock automatically inventory-te back ashbe.'
        ],
        reply: 'Sir, invoice delete na kore Sales > Sale List theke oi invoice-er Action menu-te giye "Sale Return" korun. Return quantity dile product auto stock-e ferot ashbe ebong apnar cash/due hisab-o thik thakbe.'
      },
      {
        id: 'qa_cash_mismatch',
        category: 'Accounts & Due',
        question: 'Ajker Cash counter-er sathe POS Cash Report milche na keno?',
        cause: 'bKash/Nagad/Card sale bhul kore Cash method-e entry howa, Expense entry na kora, ba Opening Cash / Due Collection count bad pora.',
        steps: [
          'Reports > Daily Sales / Payment Method Wise Report open korun.',
          'Cash vs Mobile Banking (bKash/Nagad) vs Card totals alada kore check korun.',
          'Expense / Supplier Payment cash theke dewa hole Accounts > Expense-e entry ache kina check korun.'
        ],
        reply: 'Sir, Daily Report-e Payment Method wise (Cash, bKash, Card) check korun kono digital payment Cash hisabe entry hoyeche kina. Sathe Opening Cash, Due Collection ebong Expense entry gulo milalei difference peye jaben.'
      },
      {
        id: 'qa_role_permission',
        category: 'Setup & Tech',
        question: 'Cashier jeno Purchase Price, Profit, ba Invoice Delete dekhte na pare seta kibhabe korbo?',
        cause: 'Cashier account-e Admin/Manager role assign thakle shob menu o profit margin dekha jay.',
        steps: [
          'Settings / Users > Roles & Permissions-e jan.',
          '"Cashier" role edit kore Purchase Cost, Profit Report, Sale Delete, Stock Edit unchecked rakhun.',
          'Users list theke staff-er account-e oi Cashier role assign kore test login korun.'
        ],
        reply: 'Sir, Users > Roles & Permissions theke Cashier role-e giye Profit Report, Purchase Price ebong Delete permission off kore din, tarpor staff-er ID-te oi role assign korlei tara shudhu POS sale korte parbe.'
      },
      {
        id: 'qa_419_slow',
        category: 'Setup & Tech',
        question: 'Page-e "419 Page Expired", "500 Error", ba slow loading dekhale ki korbo?',
        cause: 'Long idle tab session timeout (CSRF token expire), stale browser cache, ba weak ISP connection.',
        steps: [
          'Ctrl + Shift + R press kore hard reload din (419 hole page refresh kore abar login korun).',
          'Network stable kina check korun; onno browser/Incognito-te login test korun.',
          '500 Server Error continuously ashle URL + screenshot niye Dev Team-e escalate korun.'
        ],
        reply: 'স্যার, অনেকক্ষণ ট্যাব খোলা থাকলে সিকিউরিটির জন্য 419 Page Expired দেখায়। অনুগ্রহ করে Ctrl + Shift + R দিয়ে পেজ রিফ্রেশ করে আবার লগইন করুন। আর 500 Error আসলে স্ক্রিনশট দিন, আমি দ্রুত টেকনিক্যাল টিমকে জানাচ্ছি।'
      }
    ]
  };
}

