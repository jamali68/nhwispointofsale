// ============================================
// 🧭 EASY BILL GENERATOR — SIDEBAR SYSTEM (v2)
// ✅ Mobile: Hamburger + slide-in
// ✅ PC: Permanent sidebar (250px)
// ✅ Profile: Sidebar neeche + Top-right avatar
// ✅ Theme toggle: Quick dark/light toggle
// ✅ Role-aware menu (Booker ko limited)
// ============================================

window.EASYBILL_VERSION = window.EASYBILL_VERSION || (function() { try { return localStorage.getItem('eb_sw_version') || ''; } catch (_) { return ''; } })();

(function initSidebar() {
    if (typeof window.__nhPatchFirebaseFirestore === 'function') {
        window.__nhPatchFirebaseFirestore();
    } else if (window.firebase && window.firebase.firestore) {
        try {
            if (typeof window.firebase.firestore.setLogLevel === 'function') {
                window.firebase.firestore.setLogLevel('silent');
            }
        } catch (_) {}
    }
    // Inject dark-theme.css link dynamically if not present
    if (!document.getElementById('eb-dark-theme-style')) {
        const link = document.createElement('link');
        link.id = 'eb-dark-theme-style';
        link.rel = 'stylesheet';
        link.href = 'dark-theme.css';
        document.head.appendChild(link);
    }

    // Inject sync-engine.js dynamically if not present
    if (!window.CloudSync && !document.getElementById('eb-sync-engine-script')) {
        const script = document.createElement('script');
        script.id = 'eb-sync-engine-script';
        script.src = 'sync-engine.js';
        document.head.appendChild(script);
    }

    // Inject saas-modules.js dynamically if not present
    if (!window.SaaSModules && !document.getElementById('eb-saas-modules-script')) {
        const script = document.createElement('script');
        script.id = 'eb-saas-modules-script';
        script.src = 'saas-modules.js';
        document.head.appendChild(script);
    }

    // Inject fbr-tax-engine.js dynamically if not present (for QR/IRN rendering on bills & offline sync queue)
    if (!window.EBFbrTaxEngine && !document.getElementById('eb-fbr-tax-engine-script')) {
        const fbrScript = document.createElement('script');
        fbrScript.id = 'eb-fbr-tax-engine-script';
        fbrScript.src = 'fbr-tax-engine.js';
        document.head.appendChild(fbrScript);
    }

    // Inject smart-assistant.js dynamically (Store-scoped Offline Smart Assistant Bot — never on auth/landing/super-admin)
    const __ebPageFile = (window.location.pathname.split('/').pop() || '').toLowerCase();
    if (__ebPageFile !== 'auth.html' && __ebPageFile !== 'landing.html' && __ebPageFile !== 'admin.html' && !window.EBSmartBot && !document.getElementById('eb-smart-assistant-script')) {
        const botScript = document.createElement('script');
        botScript.id = 'eb-smart-assistant-script';
        botScript.src = 'smart-assistant.js';
        document.head.appendChild(botScript);
    }

    function getModuleIdFromUrl(url) {
        if (!url) return null;
        if (url.includes('fbr-invoicing.html')) return 'fbr_invoicing';
        if (url.includes('customer-portal-admin.html')) return 'customer_portal';
        if (url.includes('profit.html')) return 'profit';
        if (url.includes('multi-agency.html')) return 'multi_agency';
        if (url.includes('delivery-returns.html')) {
            return url.includes('claims') ? 'claims' : 'delivery_returns';
        }
        if (url.includes('booker-orders.html')) return 'booker_orders';
        if (url.includes('owner.html')) return 'owner';
        if (url.includes('backup.html')) return 'backup';
        if (url.includes('expenses.html')) return 'expenses';
        if (url.includes('alerts.html')) return 'alerts';
        if (url.includes('reports.html')) return 'reports';
        if (url.includes('stock.html')) return 'stock';
        if (url.includes('customers.html')) return 'customers';
        if (url.includes('bills.html')) return 'bills';
        if (url.includes('settings.html')) return 'settings';
        if (url.includes('dashboard.html')) return 'dashboard';
        return null;
    }

    // Helper: Split English title and Urdu subtitle
    function splitEnUrText(rawText) {
        if (!rawText) return { en: '', ur: '' };
        const spanMatch = rawText.match(/^(.*?)(?:<span class=["']ur-sub["']>([^<]*)<\/span>)?$/i);
        if (spanMatch && spanMatch[2]) {
            return {
                en: spanMatch[1].trim(),
                ur: spanMatch[2].trim()
            };
        }
        return { en: rawText.trim(), ur: '' };
    }

    // Apply saved language (English default vs English + Urdu mix)
    const savedLang = localStorage.getItem('eb_app_language') || 'en';
    document.documentElement.setAttribute('data-lang', savedLang);
    if (document.body) document.body.setAttribute('data-lang', savedLang);

    // Apply saved theme (Light Mode is the default)
    const savedThemeRaw = localStorage.getItem('eb_theme_mode') || 'light';
    const savedTheme = savedThemeRaw === 'night' ? 'dark' : savedThemeRaw;
    const ALL_THEME_CLASSES = ['dark', 'dark-theme', 'theme-green', 'theme-red', 'theme-blue', 'theme-purple', 'theme-yellow', 'theme-orange'];
    document.documentElement.classList.remove(...ALL_THEME_CLASSES);
    if (document.body) document.body.classList.remove(...ALL_THEME_CLASSES);

    if (savedTheme === 'dark') {
        document.documentElement.classList.add('dark', 'dark-theme');
        document.documentElement.setAttribute('data-theme', 'dark');
        if (document.body) {
            document.body.classList.add('dark', 'dark-theme');
            document.body.setAttribute('data-theme', 'dark');
        }
    } else if (savedTheme === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
        if (document.body) {
            document.body.setAttribute('data-theme', 'light');
        }
    } else {
        document.documentElement.classList.add(savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
        if (document.body) {
            document.body.classList.add(savedTheme);
            document.body.setAttribute('data-theme', savedTheme);
        }
    }

    // Global toggle & close functions
    function toggleSidebar() {
        const sidebar = document.getElementById('ebSidebar');
        const overlay = document.getElementById('ebSidebarOverlay');
        if (sidebar) sidebar.classList.toggle('open');
        if (overlay) overlay.classList.toggle('show');
    }
    function closeSidebar() {
        const sidebar = document.getElementById('ebSidebar');
        const overlay = document.getElementById('ebSidebarOverlay');
        if (sidebar) sidebar.classList.remove('open');
        if (overlay) overlay.classList.remove('show');
    }
    window.toggleSidebar = toggleSidebar;
    window.closeSidebar = closeSidebar;

    // 1️⃣ CONFIG: Menu items
    const MENU = [
        {
            title: 'MAIN <span class="ur-sub">(مین مینو)</span>',
            items: [
                { icon: 'fa-chart-line', text: 'Dashboard <span class="ur-sub">(ڈیش بورڈ)</span>', url: 'dashboard.html', roles: ['super-admin', 'owner', 'booker'] },
                { icon: 'fa-file-invoice-dollar', text: 'Create New Bill <span class="ur-sub">(نیا بل بنائیں)</span>', url: 'bills.html', roles: ['super-admin', 'owner', 'booker'] },
            ]
        },
        {
            title: 'MANAGEMENT <span class="ur-sub">(انتظامیہ)</span>',
            items: [
                { icon: 'fa-clipboard-check', text: 'Booker Orders & Dispatch <span class="ur-sub">(بکر آرڈرز و ترسیل)</span>', url: 'booker-orders.html', roles: ['super-admin', 'owner', 'booker'] },
                { icon: 'fa-truck-loading', text: 'Delivery & Returns <span class="ur-sub">(وین ڈسپیچ و واپسی)</span>', url: 'delivery-returns.html', roles: ['super-admin', 'owner', 'supplier'] },
                { icon: 'fa-triangle-exclamation', text: 'Damage, Expire & Claims <span class="ur-sub">(کلیم و زائد المیعاد)</span>', url: 'delivery-returns.html?tab=claims', roles: ['super-admin', 'owner', 'supplier', 'booker'] },
                { icon: 'fa-user-friends', text: 'Customers <span class="ur-sub">(گاہک و کھاتہ)</span>', url: 'customers.html', roles: ['super-admin', 'owner', 'booker'] },
                { icon: 'fa-user-plus', text: '+ Add New Customer <span class="ur-sub">(نیا گاہک بنائیں)</span>', url: 'customers.html?action=new', roles: ['super-admin', 'owner', 'booker'] },
                { icon: 'fa-store', text: 'Customer Online Portal <span class="ur-sub">(کسٹمر آن لائن پورٹل)</span>', url: 'customer-portal-admin.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-boxes-stacked', text: 'Stock Manager <span class="ur-sub">(اسٹاک و گودام)</span>', url: 'stock.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-file-shield', text: 'FBR / PRA Tax Invoicing <span class="ur-sub">(ایف بی آر ڈیجیٹل ٹیکس بلنگ)</span>', url: 'fbr-invoicing.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-wallet', text: 'Daily Expenses <span class="ur-sub">(روزانہ اخراجات)</span>', url: 'expenses.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-bell', text: 'Low Stock Alerts <span class="ur-sub">(کم اسٹاک الرٹس)</span>', url: 'alerts.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-network-wired', text: 'Multi-Agency Hub <span class="ur-sub">(ملٹی ایجنسی کنٹرول)</span>', url: 'multi-agency.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-users', text: 'Staff & Bookers <span class="ur-sub">(اسٹاف و سیلز ٹیم)</span>', url: 'owner.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-building', text: 'Agencies <span class="ur-sub">(تمام برانچز)</span>', url: 'admin.html', roles: ['super-admin'] },
            ]
        },
        {
            title: 'REPORTS <span class="ur-sub">(کاروباری رپورٹس)</span>',
            items: [
                { icon: 'fa-sack-dollar', text: 'Profit Analytics <span class="ur-sub">(منافع کا تجزیہ)</span>', url: 'profit.html', roles: ['super-admin', 'owner'], phase: 'PROFIT' },
                { icon: 'fa-mobile-screen-button', text: 'Mobile & IMEI Reports <span class="ur-sub">(موبائل و ریپئرنگ رپورٹ)</span>', url: 'reports.html?tab=mobile_analytics', roles: ['super-admin', 'owner'], categories: ['mobile'] },
                { icon: 'fa-book-open', text: 'Publisher & Class Reports <span class="ur-sub">(کتب و نصاب رپورٹ)</span>', url: 'reports.html?tab=books_analytics', roles: ['super-admin', 'owner'], categories: ['books'] },
                { icon: 'fa-boxes-stacked', text: 'Wholesale & PJP Reports <span class="ur-sub">(ہول سیل و ڈسٹری بیوشن)</span>', url: 'reports.html?tab=wholesaler_analytics', roles: ['super-admin', 'owner'], categories: ['wholesaler'] },
                { icon: 'fa-truck-fast', text: 'Distributor & FMCG Reports <span class="ur-sub">(ڈسٹری بیوشن و روٹ رپورٹ)</span>', url: 'reports.html?tab=wholesaler_analytics', roles: ['super-admin', 'owner'], categories: ['distributor'] },
                { icon: 'fa-pills', text: 'Pharmacy & Expiry Reports <span class="ur-sub">(میڈیکل و ایکسپائری رپورٹ)</span>', url: 'reports.html?tab=medical_analytics', roles: ['super-admin', 'owner'], categories: ['medical'] },
                { icon: 'fa-utensils', text: 'Restaurant & Fast Food Reports <span class="ur-sub">(ریسٹورنٹ و کچن رپورٹ)</span>', url: 'reports.html?tab=restaurant_analytics', roles: ['super-admin', 'owner'], categories: ['restaurant'] },
                { icon: 'fa-chart-column', text: 'Sales Reports <span class="ur-sub">(سیلز رپورٹس)</span>', url: 'reports.html?tab=sales', roles: ['super-admin', 'owner', 'booker'] },
                { icon: 'fa-trophy', text: 'Best Sellers <span class="ur-sub">(زیادہ بکنے والا سامان)</span>', url: 'reports.html?tab=bestsellers', roles: ['super-admin', 'owner'] },
                { icon: 'fa-hourglass-half', text: 'Slow & Dead Stock <span class="ur-sub">(سست و رکا ہوا مال)</span>', url: 'reports.html?tab=slow', roles: ['super-admin', 'owner'] },
                { icon: 'fa-rotate-left', text: 'Claims & Returns <span class="ur-sub">(کلیمز و واپسی مال)</span>', url: 'reports.html?tab=claims', roles: ['super-admin', 'owner'] },
                { icon: 'fa-triangle-exclamation', text: 'Damage & Lost <span class="ur-sub">(خراب و ضائع شدہ مال)</span>', url: 'reports.html?tab=damage', roles: ['super-admin', 'owner'] },
            ]
        },
        {
            title: 'SETTINGS <span class="ur-sub">(ترتیبات و سیٹنگز)</span>',
            items: [
                { icon: 'fa-cloud-arrow-up', text: 'Backup & Restore <span class="ur-sub">(بیک اپ و ڈیٹا بحالی)</span>', url: 'backup.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-cloud-arrow-down', text: 'Cloud Sync & Shifts <span class="ur-sub">(کلاؤڈ سنک و شفٹس)</span>', url: 'settings.html?tab=secSyncSchedule', roles: ['super-admin', 'owner', 'booker'] },
                { icon: 'fa-gear', text: 'Settings <span class="ur-sub">(ایجنسی سیٹنگز)</span>', url: 'settings.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-book-open-reader', text: 'User Guide <span class="ur-sub">(یوزر گائیڈ)</span>', url: 'user-guide.html', roles: ['super-admin', 'owner', 'booker', 'supplier'] },
            ]
        }
    ];

    // 👑 DEDICATED SUPER ADMIN SAAS PLATFORM SUITE MENU
    const SUPER_ADMIN_MENU = [
        {
            title: 'SAAS PLATFORM <span class="ur-sub">(سپر ایڈمن کنٹرول روم)</span>',
            items: [
                { icon: 'fa-gauge-high', text: 'Executive Dashboard <span class="ur-sub">(پلیٹ فارم جائزہ)</span>', url: 'admin.html', roles: ['super-admin'] },
                { icon: 'fa-server', text: 'Cloud Quota & Usage <span class="ur-sub">(فائر بیس و نیٹلی فائی رپورٹ)</span>', url: 'admin.html#tabCloudQuota', roles: ['super-admin'] },
                { icon: 'fa-trophy', text: 'Store Intelligence & Rankings <span class="ur-sub">(رینکنگ و کارکردگی)</span>', url: 'admin.html#tabLeaderboard', roles: ['super-admin'] },
                { icon: 'fa-building', text: 'Client Stores & Governance <span class="ur-sub">(تمام رجسٹرڈ دکانیں)</span>', url: 'admin.html#tabAgencies', roles: ['super-admin'] },
                { icon: 'fa-palette', text: 'Store Templates <span class="ur-sub">(اسٹور ٹیمپلیٹس)</span>', url: 'admin.html#tabStoreTemplates', roles: ['super-admin'] },
                { icon: 'fa-cubes', text: 'Customizable Packages <span class="ur-sub">(پیکیجز و کسٹمائزیشن)</span>', url: 'admin.html#tabPackages', roles: ['super-admin'] },
                { icon: 'fa-inbox', text: 'Upgrade Requests <span class="ur-sub">(پیکیج اپ گریڈ درخواستیں)</span>', url: 'admin.html#tabRequests', roles: ['super-admin'] },
                { icon: 'fa-plus-circle', text: 'Register New Store <span class="ur-sub">(نئی دکان رجسٹریشن)</span>', url: 'admin.html#tabCreateAgency', roles: ['super-admin'] },
            ]
        },
        {
            title: 'SYSTEM & LOGS <span class="ur-sub">(سسٹم و ڈیٹا لاگز)</span>',
            items: [
                { icon: 'fa-network-wired', text: 'Multi-Agency Hub <span class="ur-sub">(ملٹی ایجنسی و برانچز آڈٹ)</span>', url: 'multi-agency.html', roles: ['super-admin', 'owner'] },
                { icon: 'fa-money-bill-wave', text: 'Subscriptions & Revenue <span class="ur-sub">(ماہانہ فیس لاگ)</span>', url: 'admin.html#tabOverview', roles: ['super-admin'] },
                { icon: 'fa-cloud-arrow-up', text: 'Cloud Data Backup <span class="ur-sub">(بیک اپ و ڈیٹا بحالی)</span>', url: 'backup.html', roles: ['super-admin'] },
                { icon: 'fa-book-open-reader', text: 'User Guide <span class="ur-sub">(یوزر گائیڈ)</span>', url: 'user-guide.html', roles: ['super-admin'] },
            ]
        }
    ];

    // 2️⃣ CSS INJECT
    const style = document.createElement('style');
    style.textContent = `
        /* ========== SweetAlert2 Modal: ALWAYS IN FRONT OF SIDEBAR ========== */
        .swal2-container {
            z-index: 99999999 !important;
        }

        /* ========== SIDEBAR STYLES ========== */
        .eb-sidebar {
            position: fixed;
            top: 0; left: -295px;
            width: 280px; height: 100vh;
            max-width: 86vw;
            background: #1e293b;
            color: #fff;
            z-index: 99998;
            transition: left 0.3s ease;
            overflow-y: auto;
            box-shadow: 5px 0 20px rgba(0,0,0,0.3);
            border-right: 1px solid rgba(255,255,255,0.08);
        }
        .eb-sidebar.open { left: 0; }
        
        .eb-sidebar-header {
            padding: 20px 18px 15px;
            border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        .eb-sidebar-brand {
            display: flex; align-items: center; gap: 10px;
            margin-bottom: 8px;
        }
        .eb-sidebar-logo {
            background: #10b981;
            width: 40px; height: 40px;
            border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            font-size: 20px;
        }
        .eb-sidebar-appname { font-size: 16px; font-weight: bold; }
        .eb-sidebar-agency {
            font-size: 12px; 
            color: #94a3b8;
            padding-left: 50px;
            word-break: break-word;
        }
        .eb-sidebar-version {
            font-size: 10px;
            color: #64748b;
            padding-left: 50px;
        }

        .eb-menu-section-title {
            font-size: 10px;
            letter-spacing: 1.5px;
            color: #64748b;
            padding: 14px 18px 6px;
            font-weight: bold;
            display: flex;
            align-items: center;
            justify-content: space-between;
        }
        .eb-sec-ur {
            font-size: 10.5px;
            letter-spacing: 0;
            color: #94a3b8;
            font-weight: normal;
        }
        .eb-menu-item {
            display: flex;
            align-items: center;
            gap: 11px;
            padding: 8px 14px;
            color: #cbd5e1;
            text-decoration: none;
            font-size: 13.5px;
            cursor: pointer;
            transition: all 0.15s;
            border-left: 3px solid transparent;
            min-height: 40px;
        }
        .eb-menu-item:hover { background: rgba(255,255,255,0.08); color: #fff; }
        .eb-menu-item.active {
            background: linear-gradient(90deg, rgba(16, 185, 129, 0.28) 0%, rgba(16, 185, 129, 0.09) 100%) !important;
            border-left: 4px solid #10b981 !important;
            color: #ffffff !important;
            font-weight: 800;
            box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.28);
        }
        .eb-menu-item > i:first-child {
            width: 18px;
            text-align: center;
            font-size: 14px;
            flex-shrink: 0;
            color: #94a3b8;
            transition: color 0.15s;
        }
        .eb-menu-item:hover > i:first-child,
        .eb-menu-item.active > i:first-child {
            color: #34d399 !important;
        }
        .eb-menu-item.locked > i:first-child {
            color: #ef4444;
        }

        .eb-item-content {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
        }
        .eb-item-topline {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            width: 100%;
        }
        .eb-item-en {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            font-size: 13px;
            font-weight: 500;
            color: #cbd5e1;
            line-height: 1.25;
            flex: 1;
            min-width: 0;
        }
        .eb-menu-item:hover .eb-item-en,
        .eb-menu-item.active .eb-item-en {
            color: #ffffff;
        }
        .eb-menu-item.active .eb-item-en {
            font-weight: 700;
        }
        .eb-item-ur {
            font-size: 11px;
            color: #94a3b8;
            line-height: 1.25;
            margin-top: 1.5px;
            direction: rtl;
            text-align: left;
            font-family: 'Segoe UI', system-ui, Tahoma, sans-serif;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .eb-menu-item:hover .eb-item-ur {
            color: #cbd5e1;
        }
        .eb-menu-item.active .eb-item-ur {
            color: #6ee7b7;
        }

        /* Language visibility controls */
        html[data-lang="en"] .eb-item-ur,
        html:not([data-lang="en-ur"]) .eb-item-ur,
        html[data-lang="en"] .eb-sec-ur,
        html:not([data-lang="en-ur"]) .eb-sec-ur {
            display: none !important;
        }
        html[data-lang="en-ur"] .eb-item-ur {
            display: block !important;
        }
        html[data-lang="en-ur"] .eb-sec-ur {
            display: inline-block !important;
        }

        .eb-phase-tag {
            margin-left: auto;
            flex-shrink: 0;
            font-size: 9px;
            background: #f59e0b;
            color: #fff;
            padding: 1.5px 5.5px;
            border-radius: 4px;
            font-weight: bold;
            white-space: nowrap;
            line-height: 1.2;
        }
        .eb-menu-item.locked {
            opacity: 0.95;
            cursor: pointer;
            border-left-color: rgba(239, 68, 68, 0.4);
        }
        .eb-menu-item.locked:hover {
            background: rgba(239, 68, 68, 0.08);
            color: #fff;
        }
        .eb-lock-pill {
            margin-left: auto;
            flex-shrink: 0;
            white-space: nowrap;
            font-size: 9px;
            background: rgba(239, 68, 68, 0.18);
            border: 1px solid rgba(239, 68, 68, 0.6);
            padding: 2px 5px;
            border-radius: 4px;
            height: 18px;
            display: inline-flex;
            align-items: center;
            gap: 3.5px;
            box-shadow: 0 1px 2px rgba(0,0,0,0.2);
            line-height: 1;
        }
        .eb-lock-pill .eb-red-lock {
            color: #ef4444 !important;
            font-size: 8.5px !important;
            width: auto !important;
            line-height: 1 !important;
        }
        .eb-lock-pill .eb-lock-txt {
            color: #ffffff !important;
            font-size: 9px !important;
            font-weight: 800 !important;
            letter-spacing: 0.3px;
            line-height: 1 !important;
            text-transform: uppercase;
        }

        /* Theme Dropup inside sidebar (Opens upwards) */
        .eb-theme-dropup-container {
            position: relative;
            width: 100%;
        }
        .eb-theme-toggle-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 9px 18px;
            border-top: 1px solid rgba(255,255,255,0.08);
            margin-top: 6px;
            font-size: 13px;
            color: #cbd5e1;
            position: relative;
        }
        .eb-theme-dropup-menu {
            display: none;
            position: absolute;
            bottom: calc(100% + 4px);
            left: 10px;
            right: 10px;
            background: #0f172a;
            border: 1px solid #334155;
            border-radius: 12px;
            padding: 6px;
            box-shadow: 0 -10px 25px rgba(0,0,0,0.6);
            z-index: 10005;
            max-height: 360px;
            overflow-y: auto;
        }
        .eb-theme-dropup-menu.show {
            display: block;
            animation: ebDropupAnim 0.16s ease-out;
        }
        @keyframes ebDropupAnim {
            from { opacity: 0; transform: translateY(6px); }
            to { opacity: 1; transform: translateY(0); }
        }
        .eb-theme-option {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 7px 10px;
            border-radius: 8px;
            font-size: 12px;
            color: #f1f5f9;
            cursor: pointer;
            transition: all 0.15s;
            user-select: none;
            margin-bottom: 2px;
        }
        .eb-theme-option:hover {
            background: rgba(255,255,255,0.1);
        }
        .eb-theme-option.active {
            background: rgba(56, 189, 248, 0.18);
            color: #38bdf8;
            font-weight: 800;
        }
        .eb-theme-soon-badge {
            font-size: 9px;
            font-weight: 800;
            padding: 2px 6px;
            border-radius: 6px;
            background: rgba(245, 158, 11, 0.2);
            color: #fbbf24;
            border: 1px solid rgba(245, 158, 11, 0.4);
            letter-spacing: 0.3px;
            white-space: nowrap;
        }
        .eb-user-guide-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            padding-right: 18px;
        }
        .eb-user-guide-row .eb-menu-item.eb-user-guide-link {
            flex: 1;
            min-width: 0;
            padding-right: 6px;
        }
        .eb-aibot-toggle-btn {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 5px 8px;
            border-radius: 6px;
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
            flex-shrink: 0;
            transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
            border: 1px solid rgba(148, 163, 184, 0.28);
            background: rgba(255, 255, 255, 0.08);
            color: #cbd5e1;
            font-family: inherit;
        }
        .eb-aibot-toggle-btn:hover {
            background: rgba(255, 255, 255, 0.15);
            color: #ffffff;
        }
        .eb-aibot-toggle-btn.on {
            background: rgba(16, 185, 129, 0.18);
            border-color: rgba(16, 185, 129, 0.55);
            color: #ecfdf5;
        }
        .eb-aibot-toggle-btn .eb-aibot-state {
            font-size: 9.5px;
            font-weight: 800;
            padding: 1px 5px;
            border-radius: 4px;
            background: rgba(148, 163, 184, 0.25);
            color: #cbd5e1;
            letter-spacing: 0.3px;
        }
        .eb-aibot-toggle-btn.on .eb-aibot-state {
            background: #10b981;
            color: #052e16;
        }
        .eb-lang-toggle-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 18px;
            font-size: 13px;
            color: #cbd5e1;
        }
        .eb-theme-btn {
            background: rgba(255,255,255,0.1);
            border: 1px solid rgba(255,255,255,0.18);
            color: #fff;
            padding: 5px 10px;
            border-radius: 6px;
            cursor: pointer;
            font-size: 12px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: background 0.2s;
        }
        .eb-theme-btn:hover {
            background: rgba(255,255,255,0.22);
        }
        .eb-lang-btn {
            background: rgba(255,255,255,0.1);
            border: 1px solid rgba(255,255,255,0.15);
            color: #fff;
            padding: 4px 10px;
            border-radius: 6px;
            cursor: pointer;
            font-size: 11px;
            font-weight: 700;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            transition: all 0.2s;
        }
        .eb-lang-btn:hover {
            background: #0284c7;
            border-color: #38bdf8;
        }


        /* Profile section (sidebar neeche) */
        .eb-sidebar-profile {
            padding: 15px 18px;
            border-top: 1px solid rgba(255,255,255,0.1);
            margin-top: 5px;
        }
        .eb-profile-link {
            display: flex; align-items: center; gap: 12px;
            color: #cbd5e1; text-decoration: none;
            font-size: 14px;
            padding: 8px 10px;
            border-radius: 8px;
            border-left: 3px solid transparent;
            transition: all 0.15s;
        }
        .eb-profile-link:hover { background: rgba(255,255,255,0.08); color: #fff; }
        .eb-profile-link.active {
            background: linear-gradient(90deg, rgba(16, 185, 129, 0.28) 0%, rgba(16, 185, 129, 0.09) 100%) !important;
            border-left: 4px solid #10b981 !important;
            color: #ffffff !important;
            font-weight: 800;
            box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.28);
        }
        .eb-profile-link.active i,
        .eb-profile-link.active .eb-item-en {
            color: #ffffff !important;
        }
        .eb-profile-link.active > i:first-child {
            color: #34d399 !important;
        }

        /* ========== OVERLAY (mobile) ========== */
        .eb-sidebar-overlay {
            position: fixed;
            top:0; left:0; width:100%; height:100%;
            background: rgba(0,0,0,0.6);
            z-index: 99997;
            display: none;
        }
        .eb-sidebar-overlay.show { display: block; }

        /* ========== 🔝 UNIVERSAL SOLID STICKY TOPBAR (Dark Navy Sleek) ========== */
        html, body {
            max-width: 100vw;
            overflow-x: clip;
        }
        select {
            max-width: 100% !important;
            min-width: 0 !important;
            box-sizing: border-box !important;
            text-overflow: ellipsis !important;
        }
        input, select, textarea, .form-group {
            scroll-margin-top: 135px !important;
        }
        .eb-universal-topbar {
            position: sticky;
            top: 0; left: 0; right: 0;
            width: 100vw;
            max-width: 100vw;
            margin-left: calc(50% - 50vw);
            margin-right: calc(50% - 50vw);
            margin-top: 0 !important;
            border-radius: 0 !important;
            height: 54px;
            background: #1e293b;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            z-index: 99990;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 12px;
            box-sizing: border-box;
            box-shadow: 0 2px 10px rgba(0,0,0,0.12);
        }
        .eb-topbar-left {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
            flex: 1;
            margin-right: 6px;
        }
        .eb-topbar-brand {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
            flex: 1;
        }
        .eb-topbar-icon {
            width: 36px; height: 36px;
            border-radius: 10px;
            display: flex; align-items: center; justify-content: center;
            font-size: 18px;
            color: #fff;
            flex-shrink: 0;
            box-shadow: 0 2px 8px rgba(0,0,0,0.25);
        }
        .eb-topbar-title-group {
            display: flex;
            flex-direction: column;
            justify-content: center;
            min-width: 0;
            flex: 1;
            line-height: 1.2;
            overflow: hidden;
        }
        .eb-topbar-title {
            font-size: 15px;
            font-weight: 800;
            color: #ffffff;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            letter-spacing: -0.2px;
        }
        .eb-topbar-sub {
            font-size: 11px;
            color: #94a3b8;
            font-weight: 500;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            margin-top: 1px;
        }
        .eb-topbar-btn {
            width: 36px; height: 36px;
            border-radius: 9px;
            background: rgba(255, 255, 255, 0.12);
            border: 1px solid rgba(255, 255, 255, 0.2);
            display: flex; align-items: center; justify-content: center;
            color: #fff;
            font-size: 15px;
            cursor: pointer;
            text-decoration: none;
            transition: all 0.2s;
            flex-shrink: 0;
        }
        .eb-topbar-btn:hover {
            transform: scale(1.04);
            background: rgba(255, 255, 255, 0.22);
            color: #fff;
        }
        .eb-topbar-right {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-shrink: 0;
        }
        .eb-topbar-sync {
            display: none !important;
        }
        .eb-sync-badge {
            position: absolute;
            top: 4px; right: 4px;
            width: 9px; height: 9px;
            background: #10b981;
            border-radius: 50%;
            border: 2px solid #1e293b;
            transition: background 0.3s;
        }
        .eb-topbar-bell {
            position: relative;
            border-radius: 50% !important;
        }
        .eb-bell-badge {
            position: absolute;
            top: -3px; right: -3px;
            background: #ef4444;
            color: #fff;
            font-size: 10px;
            font-weight: 800;
            padding: 2px 5px;
            border-radius: 10px;
            min-width: 17px;
            text-align: center;
            border: 2px solid #1e293b;
            line-height: 1;
        }
        .eb-avatar-btn {
            border-radius: 50% !important;
            background: #10b981 !important;
            color: #ffffff !important;
            font-size: 14px !important;
            border: 1px solid rgba(255, 255, 255, 0.3) !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
        }
        .eb-avatar-btn:hover {
            background: #059669 !important;
            color: #ffffff !important;
            transform: scale(1.05);
        }
        .eb-install-btn {
            background: linear-gradient(135deg, #10b981, #059669) !important;
            color: #ffffff !important;
            font-weight: 800 !important;
            font-size: 11.5px !important;
            border: 1px solid #34d399 !important;
            border-radius: 8px !important;
            padding: 0 10px !important;
            height: 32px !important;
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
            animation: pulseInstall 2.2s infinite ease-in-out;
            cursor: pointer;
            box-shadow: 0 2px 10px rgba(16, 185, 129, 0.45);
            white-space: nowrap !important;
            transition: all 0.25s ease;
        }
        .eb-install-btn:hover {
            transform: translateY(-1px) scale(1.03);
            box-shadow: 0 4px 14px rgba(16, 185, 129, 0.6);
        }
        .eb-install-btn.is-installed {
            background: #064e3b !important;
            color: #34d399 !important;
            border: 1.5px solid #059669 !important;
            animation: none !important;
            box-shadow: 0 2px 8px rgba(5, 150, 105, 0.3) !important;
        }
        @keyframes pulseInstall {
            0%, 100% { transform: scale(1); box-shadow: 0 2px 8px rgba(16, 185, 129, 0.4); }
            50% { transform: scale(1.04); box-shadow: 0 4px 14px rgba(16, 185, 129, 0.7); }
        }
        .eb-offline-badge {
            background: #ef4444;
            color: #fff;
            font-size: 10px;
            font-weight: 800;
            padding: 2px 6px;
            border-radius: 5px;
            display: none;
            align-items: center;
            gap: 3px;
            border: 1px solid #fca5a5;
        }
        .eb-pkg-pill {
            display: none !important;
        }
        .eb-pkg-free { background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; }
        .eb-pkg-paid { background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; }
        .eb-pkg-expired { background: #fee2e2; color: #b91c1c; border: 1px solid #fecaca; }


        /* 🚫 Eliminate duplicate headers and excessive gaps on all pages */
        .panel-topbar, #topBar, .top-bar, .top-nav-bar, header.panel-topbar, div.top-bar {
            display: none !important;
        }
        body {
            padding-top: 0 !important;
            margin-top: 0 !important;
        }
        .eb-page-content {
            padding-top: 0 !important;
        }
        .panel-container, .dashboard-container, .vyapar-container {
            margin-top: 8px !important;
        }

        /* ========== PC: PERMANENT SIDEBAR ========== */
        @media (min-width: 992px) {
            .eb-sidebar { left: 0; }
            .eb-sidebar-overlay { display: none !important; }
            .eb-page-content {
                margin-left: 270px !important;
                padding-top: 0 !important;
            }
            .eb-universal-topbar {
                margin-left: calc(270px + 50% - 50vw);
                margin-right: calc(50% - 50vw);
                width: calc(100vw - 270px);
                max-width: calc(100vw - 270px);
            }
            .eb-universal-topbar #ebHamburgerBtn {
                display: none !important;
            }
        }
    `;
    document.head.appendChild(style);

    // 3️⃣ PROFILE DATA FETCH & PACKAGE STATUS
    const cachedAgencyId = localStorage.getItem('eb_active_agencyId') || '';
    let myProfile = { name: 'User', role: 'owner', agencyName: '', agencyId: cachedAgencyId };
    let myAgencyData = null;
    let agencyPackageState = {
        tier: 'free',       // 'free', 'starter_single', 'wholesale_dist', 'multi_pro', 'enterprise_multi'
        isPaid: false,
        isExpired: false,
        daysLeft: 0,
        statusText: 'Free Starter'
    };

    function evaluatePackageStatus(agency) {
        if (!agency) {
            // Check local cache
            try {
                const cachedPkg = JSON.parse(localStorage.getItem(`eb_pkg_state_${cachedAgencyId}`) || 'null');
                if (cachedPkg) return cachedPkg;
            } catch (e) {}
            return agencyPackageState;
        }

        const pkgId = agency.packageId || 'free';
        const isPaid = pkgId !== 'free';
        const expiry = agency.subscriptionExpiry || agency.expiryDate;
        const todayStr = new Date().toISOString().slice(0, 10);
        let isExpired = false;
        let daysLeft = 0;

        if (isPaid && expiry) {
            isExpired = expiry < todayStr;
            const diffTime = new Date(expiry).getTime() - new Date().getTime();
            daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        }

        const state = {
            tier: pkgId,
            isPaid,
            isExpired,
            daysLeft: Math.max(0, daysLeft),
            statusText: !isPaid 
                ? 'Free' 
                : (isExpired ? 'Paid (Expired ⚠️ Shifted to Free)' : `Paid Pro (${daysLeft}d left)`)
        };

        if (agency.id || cachedAgencyId) {
            localStorage.setItem(`eb_pkg_state_${agency.id || cachedAgencyId}`, JSON.stringify(state));
        }

        return state;
    }
    
    // ⚡ INSTANT SIDEBAR RENDER (0ms latency from session cache)
    try {
        const cachedProfileStr = sessionStorage.getItem('eb_user_profile');
        const cachedAgencyStr = sessionStorage.getItem('eb_agency_data');
        if (cachedProfileStr) {
            myProfile = JSON.parse(cachedProfileStr);
            if (cachedAgencyStr) {
                myAgencyData = JSON.parse(cachedAgencyStr);
                if (window.BusinessCategories && typeof window.BusinessCategories.applyActiveCategoryProfile === 'function') {
                    window.BusinessCategories.applyActiveCategoryProfile(myAgencyData);
                    if (myAgencyData.name) myProfile.agencyName = myAgencyData.name;
                    myProfile.city = myAgencyData.city || '';
                }
                agencyPackageState = evaluatePackageStatus(myAgencyData);
            }
            window.__myAgencyData = myAgencyData;
            window.__myProfile = myProfile;
            renderSidebar();
            updateAvatar();
            updatePackageBadgeInTopBar();
        }
    } catch (_) {}

    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
        const auth = firebase.auth();
        const db = firebase.firestore();

        // Enable Firestore IndexedDB Persistence for ultra-fast local reads
        try {
            db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
        } catch (_) {}
        
        auth.onAuthStateChanged(async (user) => {
            if (!user) return;
            try {
                const doc = await db.collection('users').doc(user.uid).get();
                if (doc.exists) {
                    myProfile = doc.data();
                    if (myProfile.agencyId) {
                        localStorage.setItem('eb_active_agencyId', myProfile.agencyId);
                    }
                    if (myProfile.role) {
                        localStorage.setItem('eb_user_role', String(myProfile.role).trim().toLowerCase());
                    }
                } else {
                    myProfile.name = user.email.split('@')[0];
                }

                // Cache user profile for 0ms instant load on subsequent navigations
                try {
                    sessionStorage.setItem('eb_user_profile', JSON.stringify(myProfile));
                } catch (_) {}

                // Fetch Agency Package & Subscription Expiry
                const activeAgId = myProfile.agencyId || localStorage.getItem('eb_active_agencyId');
                if (activeAgId && activeAgId !== 'super-admin-hq') {
                    try {
                        const agDoc = await db.collection('agencies').doc(activeAgId).get();
                        if (agDoc.exists) {
                            myAgencyData = agDoc.data();
                            myAgencyData.id = agDoc.id;
                            if (window.BusinessCategories && typeof window.BusinessCategories.applyActiveCategoryProfile === 'function') {
                                window.BusinessCategories.applyActiveCategoryProfile(myAgencyData);
                            }
                            if (myAgencyData.name) myProfile.agencyName = myAgencyData.name;
                            myProfile.city = myAgencyData.city || '';
                            agencyPackageState = evaluatePackageStatus(myAgencyData);

                            try {
                                sessionStorage.setItem('eb_agency_data', JSON.stringify(myAgencyData));
                                sessionStorage.setItem('eb_user_profile', JSON.stringify(myProfile));
                            } catch (_) {}

                            // ⛔ Check if agency is suspended / frozen by Super Admin
                            if (myProfile.role !== 'super-admin' && (myAgencyData.status === 'suspended' || myAgencyData.isSuspended === true)) {
                                document.body.innerHTML = `
                                <div style="position:fixed; top:0; left:0; width:100vw; height:100vh; background:#0f172a; color:#fff; display:flex; align-items:center; justify-content:center; z-index:9999999; padding:20px; text-align:center; font-family:'Segoe UI',sans-serif;">
                                    <div style="background:#1e293b; border:2px solid #ef4444; border-radius:18px; padding:35px 25px; max-width:500px; box-shadow:0 25px 50px rgba(0,0,0,0.5);">
                                        <div style="font-size:55px; margin-bottom:12px;">⏸️</div>
                                        <h2 style="color:#ef4444; margin:0 0 10px 0; font-size:22px; font-weight:900;">ACCOUNT TEMPORARILY SUSPENDED</h2>
                                        <h4 style="color:#f8fafc; margin:0 0 14px 0; font-size:15px;">اکاؤنٹ عارضی طور پر سسپنڈ ہے</h4>
                                        <p style="color:#94a3b8; font-size:13px; line-height:1.6; margin:0 0 20px 0;">
                                            آپ کا سافٹ ویئر اکاؤنٹ ایڈمنسٹریٹر کی طرف سے عارضی طور پر سسپنڈ کر دیا گیا ہے۔ برائے مہربانی ماہانہ فیس کی ادائیگی یا سروس بحالی کے لیے سپر ایڈمن سے رابطہ کریں۔
                                        </p>
                                        <div style="background:#0f172a; border:1px solid #334155; border-radius:10px; padding:12px; font-size:12px; color:#cbd5e1; margin-bottom:18px;">
                                            Agency: <b>${myAgencyData.name || 'Your Agency'}</b> &nbsp;|&nbsp; Status: <b style="color:#ef4444;">FROZEN</b>
                                        </div>
                                        <button onclick="location.href='auth.html'" style="background:#ef4444; color:#fff; border:none; padding:10px 20px; border-radius:8px; font-weight:bold; cursor:pointer;">
                                            🚪 Logout &amp; Go Back
                                        </button>
                                    </div>
                                </div>`;
                                return;
                            }
                        }
                    } catch (eAg) {
                        console.warn('Agency fetch in sidebar:', eAg);
                        agencyPackageState = evaluatePackageStatus(null);
                    }
                }

                if (window.SaaSModules && typeof window.SaaSModules.syncPackagesFromCloud === 'function') {
                    await window.SaaSModules.syncPackagesFromCloud(db);
                }

                // Sync Agency Session Timeout configuration & publish to parent/localStorage
                syncSessionTimeoutConfig(myAgencyData, myProfile);

                window.__myAgencyData = myAgencyData;
                window.__myProfile = myProfile;

                // Fetch all owned Sub-Agencies / Branches for Sidebar Branch Switcher
                if (myProfile.role === 'owner' || myProfile.role === 'super-admin') {
                    try {
                        const bMap = new Map();
                        const [qUid, qEmail] = await Promise.all([
                            db.collection('agencies').where('ownerUid', '==', user.uid).get().catch(() => ({ forEach: () => {} })),
                            db.collection('agencies').where('ownerEmail', '==', (user.email || '').toLowerCase()).get().catch(() => ({ forEach: () => {} }))
                        ]);
                        qUid.forEach(d => { const dt = d.data(); if (dt && dt.status !== 'deleted') bMap.set(d.id, { id: d.id, name: dt.name || 'Branch', city: dt.city || '', businessCategory: dt.businessCategory || dt.businessType || '' }); });
                        qEmail.forEach(d => { const dt = d.data(); if (dt && dt.status !== 'deleted') bMap.set(d.id, { id: d.id, name: dt.name || 'Branch', city: dt.city || '', businessCategory: dt.businessCategory || dt.businessType || '' }); });
                        if (myAgencyData && myAgencyData.id && !bMap.has(myAgencyData.id)) {
                            bMap.set(myAgencyData.id, { id: myAgencyData.id, name: myAgencyData.name || 'Main Branch', city: myAgencyData.city || '', businessCategory: myAgencyData.businessCategory || myAgencyData.businessType || '' });
                        }
                        const branchList = Array.from(bMap.values());
                        if (branchList.length > 0) {
                            localStorage.setItem('eb_sidebar_branches', JSON.stringify(branchList));
                        }
                    } catch (_) {}
                }

                renderSidebar();
                updateAvatar();
                updatePackageBadgeInTopBar();

                // ⚡ Auto-check Cloud Sync & Quota Protection
                if (window.CloudSync && activeAgId) {
                    window.CloudSync.checkAndAutoSync(activeAgId, db);
                    window.CloudSync.updateTopBarIndicator(activeAgId);
                }
            } catch (e) {
                console.warn('Sidebar profile fetch:', e);
                agencyPackageState = evaluatePackageStatus(null);
                window.__myAgencyData = myAgencyData;
                window.__myProfile = myProfile;
                renderSidebar();
            }
        });
    } else {
        agencyPackageState = evaluatePackageStatus(null);
        window.__myAgencyData = myAgencyData;
        window.__myProfile = myProfile;
        renderSidebar();
    }

    // 🎯 SIDEBAR ACTIVE URL MATCHING ENGINE (Supports full paths, clean URLs, query params & hashes)
    function normalizeSidebarFile(pathname) {
        let seg = String(pathname || '').split('?')[0].split('#')[0].split('/').filter(Boolean).pop() || 'dashboard';
        seg = seg.toLowerCase();
        if (seg.endsWith('.html')) seg = seg.slice(0, -5);
        if (!seg || seg === 'index' || seg === 'nhsm') return 'dashboard';
        return seg;
    }

    function parseSidebarHref(rawUrl) {
        try {
            const u = new URL(String(rawUrl || ''), 'https://local.nhpos/');
            return {
                raw: String(rawUrl || ''),
                file: normalizeSidebarFile(u.pathname),
                params: u.searchParams,
                hasParams: Array.from(u.searchParams.keys()).length > 0,
                hash: (u.hash || '').toLowerCase()
            };
        } catch (_) {
            const noHash = String(rawUrl || '').split('#');
            const noQuery = noHash[0].split('?');
            return {
                raw: String(rawUrl || ''),
                file: normalizeSidebarFile(noQuery[0]),
                params: new URLSearchParams(noQuery[1] || ''),
                hasParams: Boolean(noQuery[1]),
                hash: noHash[1] ? ('#' + noHash[1].toLowerCase()) : ''
            };
        }
    }

    function scoreSidebarCandidate(candidateUrl, currentHrefOrOverride, preferredExactUrl) {
        if (!candidateUrl || candidateUrl === '#install-pwa' || candidateUrl.startsWith('javascript:')) return -1;
        const cand = parseSidebarHref(candidateUrl);
        const cur = parseSidebarHref(currentHrefOrOverride || (window.location.pathname + window.location.search + window.location.hash));
        if (cand.file !== cur.file) return -1;

        let score = 10;

        // Check query params on candidate
        if (cand.hasParams) {
            for (const [k, v] of cand.params.entries()) {
                if ((cur.params.get(k) || '') !== v) {
                    return -1; // Query parameter mismatch -> must not highlight
                }
                score += 100;
            }
        }

        // Check hash on candidate
        if (cand.hash) {
            if (cur.hash !== cand.hash) {
                return -1; // Hash mismatch
            }
            score += 100;
        } else {
            // Candidate has NO hash; if current has no hash or is #tabOverview (overview tab), keep eligible
            if (!cur.hash) score += 20;
        }

        // Exact preferred URL tie-breaker (e.g. admin.html vs admin.html#tabOverview)
        if (preferredExactUrl && candidateUrl === preferredExactUrl) {
            score += 30;
        }

        return score;
    }

    function resolveBestActiveUrl(candidateUrls, currentHrefOrOverride, preferredExactUrl) {
        let bestUrl = null;
        let bestScore = -1;
        candidateUrls.forEach(u => {
            const s = scoreSidebarCandidate(u, currentHrefOrOverride, preferredExactUrl);
            if (s > bestScore) {
                bestScore = s;
                bestUrl = u;
            }
        });
        return bestUrl;
    }

    function refreshActiveSidebarItem(explicitTargetUrl) {
        const sidebarEl = document.getElementById('ebSidebar');
        if (!sidebarEl) return null;

        const links = Array.from(sidebarEl.querySelectorAll('a.eb-menu-item[data-url], a.eb-profile-link[data-url]'));
        const unlockedLinks = links.filter(l => !l.classList.contains('locked'));
        const candidateUrls = unlockedLinks.map(l => l.getAttribute('data-url')).filter(Boolean);

        let preferredExact = explicitTargetUrl || '';
        try {
            if (!preferredExact) preferredExact = sessionStorage.getItem('eb_sidebar_last_active') || '';
        } catch (_) {}

        const targetHref = explicitTargetUrl || (window.location.pathname + window.location.search + window.location.hash);
        const matchedUrl = resolveBestActiveUrl(candidateUrls, targetHref, preferredExact);

        links.forEach(l => {
            const url = l.getAttribute('data-url');
            const isMatch = Boolean(matchedUrl && url === matchedUrl && !l.classList.contains('locked'));
            l.classList.toggle('active', isMatch);
            if (isMatch) l.setAttribute('aria-current', 'page');
            else l.removeAttribute('aria-current');
        });

        if (matchedUrl) {
            try { sessionStorage.setItem('eb_sidebar_last_active', matchedUrl); } catch (_) {}
            const activeNode = unlockedLinks.find(l => l.getAttribute('data-url') === matchedUrl);
            if (activeNode && typeof activeNode.scrollIntoView === 'function') {
                setTimeout(() => {
                    try { activeNode.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {}
                }, 40);
            }
        }
        return matchedUrl;
    }

    function resolveSidebarActiveCategory(agObj) {
        if (window.BusinessCategories && typeof window.BusinessCategories.resolveActiveCategory === 'function') {
            return window.BusinessCategories.resolveActiveCategory(agObj, 'general');
        }
        const raw = (agObj && (agObj.activeBusinessCategory || agObj.businessCategory || agObj.businessType))
            || localStorage.getItem('eb_active_business_category')
            || localStorage.getItem('eb_active_category')
            || 'general';
        const s = String(raw || 'general').toLowerCase().trim();
        if (s === 'book_depot' || s === 'stationery' || s === 'book_points' || s === 'books') return 'books';
        if (s === 'mobile_shop' || s === 'mobile_repair' || s === 'mobile') return 'mobile';
        if (s === 'pharmacy' || s === 'medical_store' || s === 'chemist' || s === 'pharma' || s === 'medical') return 'medical';
        if (s === 'wholesale' || s === 'mandi' || s === 'wholesaler') return 'wholesaler';
        if (s === 'fmcg_distributor' || s === 'distribution_agency' || s === 'agency' || s === 'distributor') return 'distributor';
        if (s === 'fast_food' || s === 'cafe' || s === 'hotel' || s === 'burger_pizza' || s === 'kitchen' || s === 'restaurant') return 'restaurant';
        return s || 'general';
    }

    // 4️⃣ SIDEBAR RENDER
    function renderSidebar() {
        const existingSidebar = document.getElementById('ebSidebar');
        if (existingSidebar) {
            existingSidebar.remove();
        }
        const existingOverlay = document.getElementById('ebSidebarOverlay');
        if (existingOverlay) {
            existingOverlay.remove();
        }

        const currentUserEmail = (myProfile && myProfile.email) || (window.firebase && firebase.auth().currentUser && firebase.auth().currentUser.email) || '';
        const isSuperAdmin = myProfile.role === 'super-admin' || currentUserEmail === 'aliimtiaz1126@gmail.com';
        const role = isSuperAdmin ? 'super-admin' : (myProfile.role || 'owner');
        if (role === 'customer' && !window.location.pathname.includes('customer-portal.html')) {
            const targetShop = myProfile.agencyId ? ('?shop=' + encodeURIComponent(myProfile.agencyId)) : '';
            window.location.href = 'customer-portal.html' + targetShop;
            return;
        }
        const currentPath = window.location.pathname.split('/').pop() || 'dashboard.html';
        const currentFullHref = window.location.pathname + window.location.search + window.location.hash;

        let agObj = window.__myAgencyData || myAgencyData || null;
        if (!agObj) {
            try {
                const cachedAg = sessionStorage.getItem('eb_agency_data');
                if (cachedAg) agObj = JSON.parse(cachedAg);
            } catch (_) {}
        }
        const activeCat = resolveSidebarActiveCategory(agObj);

        const sidebar = document.createElement('div');
        sidebar.className = 'eb-sidebar';
        sidebar.id = 'ebSidebar';

        const agencyTitleText = isSuperAdmin
            ? '👑 SaaS Master Platform'
            : `🏢 ${myProfile.agencyName || myProfile.name || 'My Business'}`;

        let sidebarBranches = [];
        try {
            sidebarBranches = JSON.parse(localStorage.getItem('eb_sidebar_branches') || '[]');
        } catch (_) {}
        const curActiveAgId = (myProfile && myProfile.agencyId) || localStorage.getItem('eb_active_agencyId') || (myAgencyData && myAgencyData.id) || '';
        const showSidebarBranchBar = (role === 'owner' || isSuperAdmin);
        const branchOptsHtml = sidebarBranches.length > 0
            ? sidebarBranches.map((b, idx) => `<option value="${b.id}" ${b.id === curActiveAgId ? 'selected' : ''}>#${idx + 1} ${b.name}${b.city ? ' (' + b.city + ')' : ''}</option>`).join('')
            : `<option value="${curActiveAgId}">#1 ${myProfile.agencyName || 'Main Branch'}</option>`;

        const sidebarBranchBoxHtml = showSidebarBranchBar ? `
        <div id="ebSidebarBranchBox" style="margin: 12px 12px 4px; padding: 10px; background: rgba(15, 23, 42, 0.65); border: 1px solid rgba(56, 189, 248, 0.22); border-radius: 10px;">
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; gap:6px;">
                <span style="font-size:10px; font-weight:800; color:#38bdf8; text-transform:uppercase; letter-spacing:0.4px;">🏢 Sub-Agency / Branch (${sidebarBranches.length || 1})</span>
                <a href="multi-agency.html" style="font-size:10.5px; font-weight:800; color:#10b981; text-decoration:none; background:rgba(16,185,129,0.16); border:1px solid rgba(16,185,129,0.45); padding:2px 8px; border-radius:6px; white-space:nowrap;">📊 + Add / Audit</a>
            </div>
            <select id="ebSidebarBranchSelect" style="width:100%; background:#0f172a; color:#f8fafc; border:1px solid rgba(255,255,255,0.18); border-radius:7px; padding:5px 8px; font-size:11.5px; font-weight:700; outline:none; cursor:pointer;" title="Switch Active Sub-Agency / Branch">
                ${branchOptsHtml}
            </select>
        </div>` : '';

        let menuHtml = `<div class="eb-sidebar-header" style="padding: 16px 14px 12px; border-bottom: 1px solid rgba(255,255,255,0.08);">
            <div class="eb-sidebar-brand" style="display:flex; align-items:center; gap:12px; margin-bottom:4px;">
                <img src="icon-192.png" alt="NH POS Logo" class="eb-sidebar-logo" style="width:42px; height:42px; border-radius:10px; object-fit:cover; border:1px solid rgba(255,255,255,0.2); box-shadow:0 3px 10px rgba(0,0,0,0.3); background:#F9F5E4; flex-shrink:0;">
                <div style="min-width:0;">
                    <div class="eb-sidebar-appname" style="font-size:15px; font-weight:800; color:#fff; display:flex; align-items:center; gap:5px; line-height:1.2;">
                        <span>${isSuperAdmin ? 'NH POS Super Admin' : 'NH POS'}</span>
                        ${isSuperAdmin ? '<span style="font-size:12px;">👑</span>' : ''}
                    </div>
                    <div class="eb-sidebar-agency" style="padding-left:0; font-size:11px; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${agencyTitleText}</div>
                    <div class="eb-sidebar-version" data-app-version style="padding-left:0; font-size:10px; color:#4ade80; font-weight:700;">${window.EASYBILL_VERSION ? 'Version ' + window.EASYBILL_VERSION : 'Version ...'}</div>
                </div>
            </div>
        </div>`;

        const activeMenuList = isSuperAdmin ? SUPER_ADMIN_MENU : MENU;
        let branchBoxRendered = false;

        activeMenuList.forEach(section => {
            const allowedItems = section.items.filter(it => {
                if (isSuperAdmin) return it.roles.includes('super-admin');
                // Roles check: admin only pages stay hidden from non-super-admins
                if (!it.roles.includes(role)) return false;

                // Category isolation check: category-specific options ONLY show in their own active category
                if (Array.isArray(it.categories) && it.categories.length > 0 && !it.categories.includes(activeCat)) {
                    return false;
                }

                // Booker specific permissions set by their employer owner
                if (role === 'booker' && myProfile && myProfile.permissions) {
                    if (it.url.includes('customers.html') && myProfile.permissions.customers === false) return false;
                    if (it.url.includes('stock.html') && !myProfile.permissions.stock) return false;
                }

                // 🔒 IMPORTANT USER REQUIREMENT:
                // For owner: DO NOT HIDE ANY MODULE! ("wo modules ghaib na hoon balkay un per lock 🔒 ban jayeen")
                // All premium, pro, or expired modules stay visible, but display a lock pill!
                return true;
            });
            if (allowedItems.length === 0) return;

            const secParsed = splitEnUrText(section.title);
            // Place Sub-Agency Switcher & + Add / Audit box right above SETTINGS section (not at sidebar top)
            if (!branchBoxRendered && sidebarBranchBoxHtml && String(secParsed.en || section.title).toUpperCase().includes('SETTINGS')) {
                menuHtml += sidebarBranchBoxHtml;
                branchBoxRendered = true;
            }

            menuHtml += `<div class="eb-menu-section-title">
                <span>${secParsed.en || section.title}</span>
                ${secParsed.ur ? `<span class="eb-sec-ur ur-sub">${secParsed.ur}</span>` : ''}
            </div>`;
            
            allowedItems.forEach(item => {
                const modId = getModuleIdFromUrl(item.url);

                // 🛡️ Evaluate SaaS Lock Status (Multi-Agency Hub is always unlocked for Owners)
                let isLocked = false;
                let lockBadge = '';
                if (modId && modId !== 'multi_agency' && window.SaaSModules) {
                    const access = window.SaaSModules.checkModuleAccess(
                        modId,
                        myAgencyData,
                        role,
                        myAgencyData ? myAgencyData.permissions : null
                    );
                    if (access.locked) {
                        isLocked = true;
                        // Single RED lock icon, pure WHITE "PRO" text, compact single-line badge
                        lockBadge = `<span class="eb-lock-pill"><i class="fas fa-lock eb-red-lock"></i><span class="eb-lock-txt">PRO</span></span>`;
                    }
                }

                let phaseTag = item.phase ? `<span class="eb-phase-tag">${item.phase}</span>` : '';
                let itemText = item.text;
                let itemIcon = item.icon;
                if (activeCat === 'restaurant') {
                    if (item.url === 'bills.html') {
                        itemText = role === 'booker'
                            ? 'Table / Counter Order <span class="ur-sub">(ٹیبل و کاؤنٹر آرڈر)</span>'
                            : 'Fast Food POS & KOT <span class="ur-sub">(فاسٹ فوڈ بل و کچن ٹوکن)</span>';
                        itemIcon = 'fa-utensils';
                    } else if (item.url === 'booker-orders.html') {
                        itemText = role === 'booker'
                            ? 'My Table & Rider Orders <span class="ur-sub">(میرے ٹیبل و رائیڈر آرڈرز)</span>'
                            : 'Kitchen Queue & Orders <span class="ur-sub">(کچن آرڈرز و ڈسپیچ)</span>';
                        itemIcon = 'fa-bell-concierge';
                    } else if (item.url === 'delivery-returns.html') {
                        itemText = 'Home Delivery & Returns <span class="ur-sub">(ہوم ڈلیوری و پارسل واپسی)</span>';
                        itemIcon = 'fa-motorcycle';
                    } else if (item.url.includes('claims')) {
                        itemText = 'Kitchen Wastage & Claims <span class="ur-sub">(کچن ضیاع و سپلائر کلیمز)</span>';
                        itemIcon = 'fa-fire-burner';
                    } else if (item.url === 'stock.html') {
                        itemText = 'Menu, Deals & Pantry <span class="ur-sub">(مینو، ڈیلز و کچن اسٹاک)</span>';
                        itemIcon = 'fa-burger';
                    } else if (item.url === 'owner.html') {
                        itemText = 'Waiters, Riders & Staff <span class="ur-sub">(ویٹرز، رائیڈرز و اسٹاف)</span>';
                        itemIcon = 'fa-user-tie';
                    }
                } else {
                    if (item.url === 'owner.html') {
                        if (activeCat === 'medical') {
                            itemText = 'Pharmacists & Staff <span class="ur-sub">(فارماسسٹ و میڈیکل اسٹاف)</span>';
                            itemIcon = 'fa-user-md';
                        } else if (activeCat === 'mobile') {
                            itemText = 'Sales & Repair Lab Team <span class="ur-sub">(سیلز و ریپیئرنگ لیب اسٹاف)</span>';
                            itemIcon = 'fa-user-gear';
                        } else if (activeCat === 'books') {
                            itemText = 'Salesmen & School Team <span class="ur-sub">(سیلزمین و اسکول سپلائی ٹیم)</span>';
                            itemIcon = 'fa-users';
                        } else if (activeCat === 'wholesaler') {
                            itemText = 'Munshis, Bookers & Team <span class="ur-sub">(منشی، بکر و گودام اسٹاف)</span>';
                            itemIcon = 'fa-users';
                        }
                    }
                    if (role === 'booker' && item.url === 'bills.html') {
                        itemText = 'Book Order <span class="ur-sub">(آرڈر بک کریں)</span>';
                        itemIcon = 'fa-clipboard-check';
                    }
                    if (role === 'booker' && item.url === 'booker-orders.html') {
                        itemText = 'My Field Orders <span class="ur-sub">(میرے فیلڈ آرڈرز)</span>';
                        itemIcon = 'fa-clipboard-list';
                    }
                    if (role === 'booker' && item.url.includes('claims')) {
                        itemText = 'Market Claims & Damages <span class="ur-sub">(مارکیٹ کلیمز)</span>';
                        itemIcon = 'fa-triangle-exclamation';
                    }
                }
                
                const parsed = splitEnUrText(itemText);
                const enLabel = parsed.en || itemText;
                const urLabel = parsed.ur || '';
                const tagOrLock = isLocked ? lockBadge : phaseTag;

                if (isLocked) {
                    menuHtml += `
                    <a class="eb-menu-item locked" data-locked="true" data-mod-id="${modId}" data-url="${item.url}" title="Locked Feature: Click to view packages & unlock" onclick="event.preventDefault(); window.SaaSModules && window.SaaSModules.showUpgradeModal('${modId}', window.__myAgencyData, window.__myProfile);">
                        <i class="fas ${itemIcon}"></i>
                        <div class="eb-item-content">
                            <div class="eb-item-topline">
                                <span class="eb-item-en">${enLabel}</span>
                                ${tagOrLock}
                            </div>
                            ${urLabel ? `<span class="eb-item-ur ur-sub">${urLabel}</span>` : ''}
                        </div>
                    </a>`;
                } else if (item.url === 'user-guide.html') {
                    const aiBotOn = localStorage.getItem('eb_smart_bot_enabled') !== 'false';
                    menuHtml += `
                    <div class="eb-user-guide-row">
                        <a class="eb-menu-item eb-user-guide-link" data-url="${item.url}" href="${item.url}">
                            <i class="fas ${itemIcon}"></i>
                            <div class="eb-item-content">
                                <div class="eb-item-topline">
                                    <span class="eb-item-en">${enLabel}</span>
                                </div>
                                ${urLabel ? `<span class="eb-item-ur ur-sub">${urLabel}</span>` : ''}
                            </div>
                        </a>
                        <button type="button" class="eb-aibot-toggle-btn ${aiBotOn ? 'on' : 'off'}" id="ebSidebarAiBotToggle" title="Toggle AI Assistant Bot ON / OFF" aria-pressed="${aiBotOn ? 'true' : 'false'}">
                            <i class="fas fa-robot"></i>
                            <span>AI Assistant</span>
                            <span class="eb-aibot-state" id="ebSidebarAiBotState">${aiBotOn ? 'ON' : 'OFF'}</span>
                        </button>
                    </div>`;
                } else {
                    menuHtml += `
                    <a class="eb-menu-item" data-url="${item.url}" href="${item.url === '#install-pwa' ? 'javascript:void(0)' : item.url}" ${item.url === '#install-pwa' ? 'onclick="(window.installNHPOSApp || window.installEasyBillPWA) && (window.installNHPOSApp || window.installEasyBillPWA)(); return false;"' : ''}>
                        <i class="fas ${itemIcon}"></i>
                        <div class="eb-item-content">
                            <div class="eb-item-topline">
                                <span class="eb-item-en">${enLabel}</span>
                                ${tagOrLock}
                            </div>
                            ${urLabel ? `<span class="eb-item-ur ur-sub">${urLabel}</span>` : ''}
                        </div>
                    </a>`;
                }
            });
        });

        if (!branchBoxRendered && sidebarBranchBoxHtml) {
            menuHtml += sidebarBranchBoxHtml;
            branchBoxRendered = true;
        }

        // 🛡️ If the user navigated directly to a locked page URL, trigger paywall
        const activeModId = getModuleIdFromUrl(currentPath);
        if (activeModId && role !== 'super-admin' && window.SaaSModules) {
            const pageAccess = window.SaaSModules.checkModuleAccess(
                activeModId,
                myAgencyData,
                role,
                myAgencyData ? myAgencyData.permissions : null
            );
            if (pageAccess && pageAccess.locked) {
                setTimeout(() => {
                    window.SaaSModules.enforcePagePaywall(activeModId, null, myAgencyData, role, myProfile);
                }, 150);
            }
        }


        // Theme toggle dropup row + Profile + Logout
        const rawThemeNow = localStorage.getItem('eb_theme_mode') || 'light';
        const currentThemeNow = rawThemeNow === 'night' ? 'dark' : rawThemeNow;
        const SIDEBAR_THEMES = [
            { val: 'light', icon: '☀️', btnIcon: 'fas fa-sun', label: 'Light Mode', ur: '(لائٹ موڈ)', btnLabel: 'Light Mode' },
            { val: 'dark', icon: '🌙', btnIcon: 'fas fa-moon', label: 'Dark / Night Mode', ur: '(ڈارک موڈ)', btnLabel: 'Dark / Night' },
            { val: 'theme-green', icon: '🟢', btnIcon: 'fas fa-leaf', label: 'Emerald Green', ur: '(سبز تھیم)', btnLabel: 'Emerald Green' },
            { val: 'theme-red', icon: '🔴', btnIcon: 'fas fa-fire', label: 'Ruby Red', ur: '(سرخ تھیم)', btnLabel: 'Ruby Red' },
            { val: 'theme-blue', icon: '🔵', btnIcon: 'fas fa-gem', label: 'Royal Blue', ur: '(نیلا تھیم)', btnLabel: 'Royal Blue' },
            { val: 'theme-purple', icon: '🟣', btnIcon: 'fas fa-crown', label: 'Amethyst Purple', ur: '(جامنی تھیم)', btnLabel: 'Amethyst Purple' },
            { val: 'theme-yellow', icon: '🟡', btnIcon: 'fas fa-coins', label: 'Amber Gold', ur: '(سنہری پیلا)', btnLabel: 'Amber Gold' },
            { val: 'theme-orange', icon: '🟠', btnIcon: 'fas fa-sun', label: 'Sunset Orange', ur: '(نارنجی تھیم)', btnLabel: 'Sunset Orange' }
        ];
        const activeThemeObj = SIDEBAR_THEMES.find(t => t.val === currentThemeNow) || SIDEBAR_THEMES[0];
        const currentLangNow = localStorage.getItem('eb_app_language') || 'en';
        const isUrduMix = currentLangNow === 'en-ur';

        const themeOptionsHtml = SIDEBAR_THEMES.map(t => {
            const isOptActive = t.val === activeThemeObj.val;
            return `
                <div class="eb-theme-option ${isOptActive ? 'active' : ''}" data-theme-val="${t.val}" data-theme-name="${t.label}" data-btn-icon="${t.btnIcon}" data-btn-label="${t.btnLabel}">
                    <span>${t.icon} ${t.label} <span class="ur-sub">${t.ur}</span></span>
                    ${isOptActive
                        ? '<i class="fas fa-check" style="color:#38bdf8;"></i>'
                        : '<span class="eb-theme-dot" style="font-size:10px; color:#94a3b8; font-weight:700;">Select</span>'}
                </div>`;
        }).join('');

        menuHtml += `
        <div class="eb-lang-toggle-row">
            <span><span>🌐 Language <span class="ur-sub">(زبان)</span></span></span>
            <button class="eb-lang-btn" id="ebSidebarLangToggle" title="Toggle English / Urdu Mix">
                <span id="ebSidebarLangText">${isUrduMix ? 'English + اردو' : 'English Only'}</span>
            </button>
        </div>
        <div class="eb-theme-dropup-container">
            <!-- 🎨 Dropup Menu (Opens Upwards) -->
            <div class="eb-theme-dropup-menu" id="ebThemeDropupMenu">
                <div style="font-size:10px; font-weight:800; color:#94a3b8; text-transform:uppercase; padding:4px 8px 6px; letter-spacing:0.5px;">
                    Select Theme <span class="ur-sub">(تھیم منتخب کریں)</span>
                </div>
                ${themeOptionsHtml}
            </div>

            <div class="eb-theme-toggle-row">
                <span><span>🎨 Theme <span class="ur-sub">(تھیم)</span></span></span>
                <button class="eb-theme-btn" id="ebSidebarThemeToggle" type="button" title="Select Theme / تھیم منتخب کریں">
                    <i class="${activeThemeObj.btnIcon}"></i>
                    <span id="ebSidebarThemeText">${activeThemeObj.btnLabel}</span>
                    <i class="fas fa-chevron-up" style="font-size:9px; margin-left:3px; opacity:0.8;"></i>
                </button>
            </div>
        </div>
        <div class="eb-sidebar-profile">
            <a class="eb-profile-link" data-url="profile.html" href="profile.html">
                <i class="fas fa-user-circle" style="font-size:20px;"></i>
                <div class="eb-item-content">
                    <div class="eb-item-topline">
                        <span class="eb-item-en">My Profile</span>
                    </div>
                    <span class="eb-item-ur ur-sub">(پروفائل)</span>
                </div>
            </a>
            <a class="eb-profile-link" href="#" id="ebSidebarLogout">
                <i class="fas fa-sign-out-alt" style="font-size:20px; color:#ef4444;"></i>
                <div class="eb-item-content">
                    <div class="eb-item-topline">
                        <span class="eb-item-en" style="color:#ef4444;">Logout</span>
                    </div>
                    <span class="eb-item-ur ur-sub" style="color:#f87171;">(لاگ آؤٹ)</span>
                </div>
            </a>
        </div>`;


        sidebar.innerHTML = menuHtml;
        document.body.appendChild(sidebar);

        // 🤖 Handle AI Assistant ON/OFF Toggle right next to User Guide in Sidebar
        const syncSidebarAiBotBtn = () => {
            const btn = sidebar.querySelector('#ebSidebarAiBotToggle');
            const stEl = sidebar.querySelector('#ebSidebarAiBotState');
            if (!btn) return;
            const isOn = (window.EBSmartBot && typeof window.EBSmartBot.isEnabled === 'function')
                ? window.EBSmartBot.isEnabled()
                : localStorage.getItem('eb_smart_bot_enabled') !== 'false';
            btn.classList.toggle('on', isOn);
            btn.classList.toggle('off', !isOn);
            btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
            if (stEl) stEl.textContent = isOn ? 'ON' : 'OFF';
        };
        const aiBotSidebarBtn = sidebar.querySelector('#ebSidebarAiBotToggle');
        if (aiBotSidebarBtn) {
            aiBotSidebarBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const currentOn = (window.EBSmartBot && typeof window.EBSmartBot.isEnabled === 'function')
                    ? window.EBSmartBot.isEnabled()
                    : localStorage.getItem('eb_smart_bot_enabled') !== 'false';
                const nextOn = !currentOn;
                if (window.EBSmartBot && typeof window.EBSmartBot.setEnabled === 'function') {
                    window.EBSmartBot.setEnabled(nextOn);
                } else {
                    try { localStorage.setItem('eb_smart_bot_enabled', nextOn ? 'true' : 'false'); } catch (_) {}
                    try { window.dispatchEvent(new CustomEvent('eb-smart-bot-toggled', { detail: { enabled: nextOn } })); } catch (_) {}
                }
                syncSidebarAiBotBtn();
            });
            window.addEventListener('eb-smart-bot-toggled', syncSidebarAiBotBtn);
            syncSidebarAiBotBtn();
        }

        // 🏢 Handle Quick Sub-Agency / Branch Switcher inside Sidebar Header
        const sidebarBranchSel = sidebar.querySelector('#ebSidebarBranchSelect');
        if (sidebarBranchSel) {
            sidebarBranchSel.addEventListener('change', async () => {
                const targetAgId = sidebarBranchSel.value;
                if (!targetAgId) return;
                localStorage.setItem('eb_active_agencyId', targetAgId);
                try {
                    sessionStorage.removeItem('eb_agency_data');
                    if (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) {
                        await firebase.firestore().collection('users').doc(firebase.auth().currentUser.uid).update({
                            agencyId: targetAgId,
                            lastSwitchedAt: new Date().toISOString()
                        });
                    }
                } catch (_) {}
                window.location.reload();
            });
        }

        // 🎯 Immediately mark whichever sidebar item matches the active route/query/hash/profile
        refreshActiveSidebarItem();

        // 🌟 Trigger Branded NH POS Loader & Instant Active Highlight on Any Module Selection
        try {
            sidebar.querySelectorAll('a.eb-menu-item:not(.locked), a.eb-profile-link[data-url]').forEach(itemLink => {
                itemLink.addEventListener('click', (e) => {
                    const href = itemLink.getAttribute('href');
                    const dataUrl = itemLink.getAttribute('data-url') || href;
                    if (!href || href === '#install-pwa' || href.startsWith('javascript:')) return;

                    // Instantly highlight clicked sidebar option & remember choice
                    if (dataUrl) {
                        try { sessionStorage.setItem('eb_sidebar_last_active', dataUrl); } catch (_) {}
                        sidebar.querySelectorAll('a.eb-menu-item, a.eb-profile-link').forEach(el => {
                            el.classList.remove('active');
                            el.removeAttribute('aria-current');
                        });
                        itemLink.classList.add('active');
                        itemLink.setAttribute('aria-current', 'page');
                    }

                    const curParsed = parseSidebarHref(window.location.href);
                    const tgtParsed = parseSidebarHref(href);

                    // Same page + hash change (e.g. admin.html#tabPackages -> admin.html#tabRequests)
                    if (curParsed.file === tgtParsed.file && tgtParsed.hash) {
                        e.preventDefault();
                        const tabId = href.split('#')[1];
                        if (window.location.hash !== '#' + tabId) {
                            history.replaceState(null, null, '#' + tabId);
                        }
                        if (typeof window.switchAdminTab === 'function' && tabId) {
                            window.switchAdminTab(tabId);
                        }
                        refreshActiveSidebarItem(dataUrl);
                        closeSidebar();
                        return;
                    }

                    // Exact same page without query/hash difference -> just close drawer & keep active
                    if (href === 'admin.html' && curParsed.file === 'admin' && typeof window.switchAdminTab === 'function') {
                        e.preventDefault();
                        history.replaceState(null, null, 'admin.html');
                        window.switchAdminTab('tabOverview');
                        refreshActiveSidebarItem('admin.html');
                        closeSidebar();
                        return;
                    }

                    if (tgtParsed.file === curParsed.file && !tgtParsed.hasParams && !curParsed.hasParams && !tgtParsed.hash) {
                        closeSidebar();
                        return;
                    }

                    const nameEl = itemLink.querySelector('.eb-item-en');
                    const modTitle = nameEl ? nameEl.innerText.trim() : 'Module';
                    if (window.showNHLoader) {
                        window.showNHLoader('Loading ' + modTitle + '...', 'براہِ کرم انتظار فرمائیں (Please wait)');
                    }
                });
            });

            // Global navigation listener for buttons and cards across the system
            document.addEventListener('click', (e) => {
                const link = e.target.closest('a[href$=".html"]');
                if (!link) return;
                const href = link.getAttribute('href');
                if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
                const currentClean = (window.location.pathname.split('/').pop() || 'dashboard.html').split('?')[0];
                const targetClean = href.split('?')[0];
                if (targetClean === currentClean) return;
                if (link.closest('#ebSidebar') || link.getAttribute('data-locked') === 'true') return;
                if (window.showNHLoader) {
                    window.showNHLoader('Loading ' + (link.innerText ? link.innerText.trim().slice(0, 24) : 'Module') + '...', 'براہِ کرم انتظار فرمائیں (Please wait)');
                }
            }, true);
        } catch (_) {}

        // 🔄 Auto-sync sidebar version directly from sw.js (Single Source of Truth)
        const updateSidebarVersionText = (ver) => {
            if (!ver) return;
            const cleanVer = String(ver).replace(/^v/i, '').trim();
            if (!cleanVer) return;
            window.EASYBILL_VERSION = cleanVer;
            const vEl = sidebar.querySelector('.eb-sidebar-version');
            if (vEl) vEl.textContent = `Version ${cleanVer}`;
        };
        if (window.EASYBILL_VERSION) updateSidebarVersionText(window.EASYBILL_VERSION);
        window.addEventListener('eb-version-synced', (e) => {
            if (e && e.detail && e.detail.version) {
                updateSidebarVersionText(e.detail.version);
            }
        });
        if (typeof window.ebSyncAppVersion === 'function') {
            window.ebSyncAppVersion();
        } else if (typeof window !== 'undefined' && window.fetch) {
            const swPath = window.location.pathname.startsWith('/nhsm/') ? '/nhsm/sw.js' : 'sw.js';
            fetch(swPath + '?vcheck=' + Date.now(), { cache: 'no-store' })
                .then(r => (r.ok ? r.text() : ''))
                .then(txt => {
                    if (!txt) return;
                    const m = txt.match(/SW_VERSION\s*=\s*['"]([^'"]+)['"]/) || txt.match(/nhpos-pwa-v([0-9]+(?:\.[0-9]+)*)/);
                    if (m && m[1]) {
                        try { localStorage.setItem('eb_sw_version', m[1]); } catch (_) {}
                        updateSidebarVersionText(m[1]);
                    }
                }).catch(() => {});
        }

        // Overlay
        const overlay = document.createElement('div');
        overlay.className = 'eb-sidebar-overlay';
        overlay.id = 'ebSidebarOverlay';
        document.body.appendChild(overlay);

        overlay.addEventListener('click', toggleSidebar);

        // 🔝 INJECT SOLID STICKY UNIVERSAL TOPBAR ON ALL PAGES (Dark Navy Sleek)
        const PAGE_CONFIG = {
            'dashboard.html': { title: role === 'booker' ? 'Order Booker Portal <span class="ur-sub">(بکر پورٹل)</span>' : 'Business Dashboard <span class="ur-sub">(ڈیش بورڈ)</span>', icon: '⚡', color: '#10b981' },
            'bills.html': { title: role === 'booker' ? 'Book Order <span class="ur-sub">(آرڈر بکنگ)</span>' : 'Create New Bill <span class="ur-sub">(نیا بل)</span>', icon: '🧾', color: '#0284c7' },
            'booker-orders.html': { title: role === 'booker' ? 'Booker Orders & Dispatch <span class="ur-sub">(بکر آرڈرز)</span>' : 'Booker Orders & Dispatch Hub <span class="ur-sub">(بکر آرڈرز ہب)</span>', icon: '📋', color: '#0284c7' },
            'customers.html': { title: 'Customers & Khata Ledger <span class="ur-sub">(گاہک و کھاتہ)</span>', icon: '👥', color: '#0284c7' },
            'customer-portal-admin.html': { title: 'Customer Online Portal <span class="ur-sub">(کسٹمر آن لائن پورٹل)</span>', icon: '🛒', color: '#059669' },
            'stock.html': { title: 'Stock & Inventory Manager <span class="ur-sub">(اسٹاک و گودام)</span>', icon: '📦', color: '#f59e0b' },
            'expenses.html': { title: 'Business Expenses Manager <span class="ur-sub">(کاروباری اخراجات)</span>', icon: '💸', color: '#ef4444' },
            'alerts.html': { title: 'Low Stock Alerts & Reorder <span class="ur-sub">(کم اسٹاک الرٹس)</span>', icon: '🔔', color: '#ef4444' },
            'delivery-returns.html': { title: 'Van Dispatch & Returns Hub <span class="ur-sub">(وین ڈسپیچ و ترسیل)</span>', icon: '🚚', color: '#8b5cf6' },
            'multi-agency.html': { title: 'Multi-Agency Control Hub <span class="ur-sub">(ملٹی برانچ کنٹرول)</span>', icon: '🌐', color: '#10b981' },
            'owner.html': { title: 'Staff & Bookers <span class="ur-sub">(اسٹاف و سیلز ٹیم)</span>', icon: '👥', color: '#0284c7' },
            'admin.html': { title: '👑 SaaS Platform Administration <span class="ur-sub">(سپر ایڈمن کنٹرول روم)</span>', icon: '👑', color: '#8b5cf6' },
            'reports.html': { title: 'Reports & Analytics <span class="ur-sub">(کاروباری رپورٹس)</span>', icon: '📈', color: '#059669' },
            'backup.html': { title: 'Backup & Restore <span class="ur-sub">(بیک اپ و ڈیٹا بحالی)</span>', icon: '💾', color: '#0284c7' },
            'settings.html': { title: role === 'booker' ? 'Cloud Sync & Shifts <span class="ur-sub">(کلاؤڈ سنک و شفٹس)</span>' : 'Agency Settings <span class="ur-sub">(ایجنسی سیٹنگز)</span>', icon: role === 'booker' ? '☁️' : '⚙️', color: '#0284c7' },
            'profile.html': { title: 'My Account Profile <span class="ur-sub">(اکاؤنٹ پروفائل)</span>', icon: '👤', color: '#10b981' },
            'user-guide.html': { title: 'A-to-Z User Guide <span class="ur-sub">(مکمل یوزر گائیڈ)</span>', icon: '📖', color: '#10b981' }
        };

        const activeFile = window.location.pathname.split('/').pop() || 'index.html';
        const pageConf = PAGE_CONFIG[activeFile] || { title: (document.title ? document.title.replace('Easy Bill Generator — ', '').replace('NH POS — ', '') : 'NH POS'), icon: '⚡', color: '#10b981' };
        const helpModId = getModuleIdFromUrl(activeFile) || (activeFile === 'profile.html' ? 'profile' : (activeFile === 'admin.html' ? 'super_admin_hub' : 'start_here'));
        const quickHelpHref = activeFile === 'user-guide.html' ? 'user-guide.html' : `user-guide.html?module=${encodeURIComponent(helpModId)}`;

        const agencyTitle = isSuperAdmin ? 'SaaS Master Platform' : (myProfile.agencyName || (myProfile.name ? myProfile.name : 'NH POS Enterprise'));
        const agencyCity = isSuperAdmin ? 'Master Platform HQ' : (myProfile.city || myProfile.depot || '');
        const agencySubtitle = agencyCity ? `${agencyTitle} • ${agencyCity}` : agencyTitle;
        const userInitial = (myProfile.name || 'User').charAt(0).toUpperCase();

        let topBar = document.getElementById('ebUniversalTopBar');
        if (!topBar) {
            topBar = document.createElement('header');
            topBar.className = 'eb-universal-topbar';
            topBar.id = 'ebUniversalTopBar';
            topBar.innerHTML = `
                <div class="eb-topbar-left">
                    <button type="button" class="eb-topbar-btn" id="ebHamburgerBtn" title="Menu" aria-label="Toggle Menu">
                        <i class="fas fa-bars"></i>
                    </button>
                    <div class="eb-topbar-brand">
                        <img src="icon-192.png" alt="NH POS Logo" class="eb-topbar-logo" style="width:34px; height:34px; border-radius:9px; object-fit:cover; border:1px solid rgba(255,255,255,0.2); box-shadow:0 2px 8px rgba(0,0,0,0.25); background:#F9F5E4; flex-shrink:0;">
                        <div class="eb-topbar-title-group">
                            <div class="eb-topbar-title" id="ebTopPageTitle">${pageConf.title}</div>
                            <div class="eb-topbar-sub" id="ebTopSubtitle">${agencySubtitle}</div>
                        </div>
                    </div>
                </div>
                <div class="eb-topbar-right">
                    <!-- 📴 Offline Indicator Badge -->
                    <div class="eb-offline-badge" id="ebTopOfflineBadge" title="Working offline with cached data">
                        <span>⚡</span>
                        <span>OFFLINE</span>
                    </div>

                    <a class="eb-topbar-btn eb-topbar-bell" id="ebTopBellBtn" href="alerts.html" title="Low Stock Alerts" style="display:none;">
                        <i class="fas fa-bell"></i>
                        <span class="eb-bell-badge" id="ebSidebarBellBadge" style="display:none;">0</span>
                    </a>
                    <a class="eb-topbar-btn eb-avatar-btn" href="profile.html" title="My Profile" id="ebTopAvatarBtn">
                        <i class="fas fa-user"></i>
                    </a>
                </div>


            `;
            document.body.prepend(topBar);
        } else {
            const titleEl = document.getElementById('ebTopPageTitle');
            if (titleEl) titleEl.innerHTML = pageConf.title;
            const subEl = document.getElementById('ebTopSubtitle');
            if (subEl) subEl.innerText = agencySubtitle;
            const iconEl = document.getElementById('ebTopIcon');
            if (iconEl) {
                iconEl.innerText = pageConf.icon;
                iconEl.style.background = pageConf.color;
            }
        }

        const hamburgerBtn = document.getElementById('ebHamburgerBtn');
        if (hamburgerBtn) hamburgerBtn.addEventListener('click', toggleSidebar);
        const topbarMenuBtns = document.querySelectorAll('.topbar-menu-btn, #dashMenuBtn');
        topbarMenuBtns.forEach(btn => btn.addEventListener('click', toggleSidebar));

        // ⚡ Cloud Sync trigger from topbar: Direct Navigation to Cloud Sync & Shift Schedule in Settings
        const topSyncBtn = document.getElementById('ebTopSyncBtn');
        if (topSyncBtn) {
            topSyncBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const currentFile = (window.location.pathname.split('/').pop() || '').split('?')[0];
                if (currentFile === 'settings.html') {
                    const syncTabBtn = document.querySelector('[data-target="secSyncSchedule"]');
                    if (syncTabBtn) {
                        syncTabBtn.click();
                        const sec = document.getElementById('secSyncSchedule');
                        if (sec) sec.scrollIntoView({ behavior: 'smooth' });
                    }
                } else {
                    window.location.href = 'settings.html?tab=secSyncSchedule';
                }
            });
        }
        const activeAgId = myProfile.agencyId || localStorage.getItem('eb_active_agencyId');
        if (window.CloudSync && activeAgId) {
            window.CloudSync.updateTopBarIndicator(activeAgId);
        }

        // Package Pill click: Open package matrix & developer WhatsApp modal
        const topPkgPill = document.getElementById('ebTopPkgPill');
        if (topPkgPill) {
            topPkgPill.style.cursor = 'pointer';
            topPkgPill.addEventListener('click', () => {
                if (window.SaaSModules) {
                    window.SaaSModules.showUpgradeModal('dashboard', window.__myAgencyData, window.__myProfile);
                }
            });
        }

        // Sync badge count
        syncLowStockBadge();

        // Language Toggle Click Handlers (English Default vs Urdu Mix)
        const toggleLanguageMode = () => {
            const currentLang = localStorage.getItem('eb_app_language') || 'en';
            const nextLang = currentLang === 'en-ur' ? 'en' : 'en-ur';
            localStorage.setItem('eb_app_language', nextLang);
            document.documentElement.setAttribute('data-lang', nextLang);
            if (document.body) document.body.setAttribute('data-lang', nextLang);

            // Update UI buttons
            const isNowUrdu = nextLang === 'en-ur';
            const topText = document.getElementById('ebTopLangText');
            if (topText) topText.innerText = isNowUrdu ? 'اردو' : 'EN';
            const sideText = document.getElementById('ebSidebarLangText');
            if (sideText) sideText.innerText = isNowUrdu ? 'English + اردو' : 'English Only';
            const pageLangLabel = document.getElementById('currentLangLabel');
            if (pageLangLabel) pageLangLabel.innerText = isNowUrdu ? 'Language: Urdu Mix (مکس)' : 'Language: English';

            // Sync dynamic bilingual attributes & notify all page modules immediately
            if (window.ebLang && typeof window.ebLang.applyBilingualDom === 'function') {
                window.ebLang.applyBilingualDom(document);
            }
            try {
                window.dispatchEvent(new CustomEvent('eb-lang-changed', { detail: { lang: nextLang } }));
            } catch (_) {}

            // Broadcast to other components or frames
            if (window.parent && window.parent !== window) {
                window.parent.postMessage({ type: 'LANG_CHANGED', lang: nextLang }, '*');
            }

            if (typeof Swal !== 'undefined') {
                Swal.fire({
                    toast: true,
                    position: 'top-end',
                    showConfirmButton: false,
                    timer: 1600,
                    icon: 'success',
                    title: isNowUrdu ? '🌐 English + Urdu Mix Activated' : '🌐 English Only (Default) Activated'
                });
            }
            return nextLang;
        };

        window.toggleLanguageMode = toggleLanguageMode;


        const topLangBtn = document.getElementById('ebTopLangBtn');
        if (topLangBtn) topLangBtn.addEventListener('click', toggleLanguageMode);

        const sidebarLangBtn = document.getElementById('ebSidebarLangToggle');
        if (sidebarLangBtn) sidebarLangBtn.addEventListener('click', toggleLanguageMode);

        // 🎨 Theme Dropup Toggle & Selection Handlers (Opens Upwards)
        const themeBtn = document.getElementById('ebSidebarThemeToggle');
        const themeDropup = document.getElementById('ebThemeDropupMenu');

        if (themeBtn && themeDropup) {
            themeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                themeDropup.classList.toggle('show');
            });

            // Handle clicking any of the 8 live themes
            themeDropup.querySelectorAll('.eb-theme-option').forEach(option => {
                option.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const themeVal = option.dataset.themeVal || 'light';
                    const btnLabel = option.dataset.btnLabel || option.dataset.themeName || 'Light Mode';
                    const btnIconClass = option.dataset.btnIcon || 'fas fa-sun';

                    // Apply active theme cleanly
                    localStorage.setItem('eb_theme_mode', themeVal);
                    if (window.ebTheme && typeof window.ebTheme.setTheme === 'function') {
                        window.ebTheme.setTheme(themeVal);
                    } else {
                        const ALL_THEME_CLASSES = ['dark', 'dark-theme', 'theme-green', 'theme-red', 'theme-blue', 'theme-purple', 'theme-yellow', 'theme-orange'];
                        document.documentElement.classList.remove(...ALL_THEME_CLASSES);
                        if (document.body) document.body.classList.remove(...ALL_THEME_CLASSES);

                        if (themeVal === 'dark' || themeVal === 'night') {
                            document.documentElement.classList.add('dark', 'dark-theme');
                            document.documentElement.setAttribute('data-theme', 'dark');
                            if (document.body) {
                                document.body.classList.add('dark', 'dark-theme');
                                document.body.setAttribute('data-theme', 'dark');
                            }
                        } else if (themeVal === 'light') {
                            document.documentElement.setAttribute('data-theme', 'light');
                            if (document.body) document.body.setAttribute('data-theme', 'light');
                        } else {
                            document.documentElement.classList.add(themeVal);
                            document.documentElement.setAttribute('data-theme', themeVal);
                            if (document.body) {
                                document.body.classList.add(themeVal);
                                document.body.setAttribute('data-theme', themeVal);
                            }
                        }
                    }

                    // Update sidebar theme button UI
                    const btnText = document.getElementById('ebSidebarThemeText');
                    const btnIcon = themeBtn.querySelector('i:first-child');
                    if (btnText) btnText.innerText = btnLabel;
                    if (btnIcon) btnIcon.className = btnIconClass;

                    // Update active checkmarks & Select indicators in dropup
                    themeDropup.querySelectorAll('.eb-theme-option').forEach(opt => {
                        const isMatch = opt.dataset.themeVal === themeVal;
                        opt.classList.toggle('active', isMatch);
                        const lastChild = opt.lastElementChild;
                        if (lastChild) {
                            lastChild.outerHTML = isMatch
                                ? '<i class="fas fa-check" style="color:#38bdf8;"></i>'
                                : '<span class="eb-theme-dot" style="font-size:10px; color:#94a3b8; font-weight:700;">Select</span>';
                        }
                    });

                    themeDropup.classList.remove('show');

                    // Post message to top frame if embedded
                    if (window.parent && window.parent !== window) {
                        window.parent.postMessage({ type: 'THEME_CHANGED', theme: themeVal }, '*');
                    }
                });
            });

            // Close dropup when clicking outside
            document.addEventListener('click', (e) => {
                if (!themeDropup.contains(e.target) && e.target !== themeBtn && !themeBtn.contains(e.target)) {
                    themeDropup.classList.remove('show');
                }
            });
        }

        // Logout event (front-layer popup with Yes & Cancel)
        const logoutLink = document.getElementById('ebSidebarLogout');
        if (logoutLink) {
            logoutLink.addEventListener('click', async (e) => {
                e.preventDefault();
                closeSidebar();
                const result = await Swal.fire({
                    title: 'Logout?',
                    text: 'Are you sure you want to logout? (کیا آپ لاگ آؤٹ کرنا چاہتے ہیں؟)',
                    icon: 'question',
                    showCancelButton: true,
                    confirmButtonColor: '#ef4444',
                    cancelButtonColor: '#64748b',
                    confirmButtonText: 'Yes',
                    cancelButtonText: 'Cancel',
                    focusCancel: true
                });
                if (result.isConfirmed) {
                    try {
                        if (typeof firebase !== 'undefined' && firebase.auth) {
                            await firebase.auth().signOut();
                        }
                    } catch (_) {}
                    try {
                        if (typeof auth !== 'undefined' && auth.signOut) {
                            await auth.signOut();
                        }
                    } catch (_) {}
                    try {
                        sessionStorage.clear();
                        localStorage.removeItem('eb_user_profile');
                        localStorage.removeItem('eb_user_role');
                        localStorage.removeItem('eb_active_session');
                    } catch (_) {}
                    window.location.href = 'auth.html';
                }
            });
        }

        // Content shifting for main containers
        document.querySelectorAll('.panel-container, .dashboard-container, .vyapar-container, .panel-topbar').forEach(el => {
            el.classList.add('eb-page-content');
        });
    }

    // 5️⃣ AVATAR UPDATE
    function updateAvatar() {
        const avatar = document.querySelector('.eb-profile-avatar');
        if (avatar && myProfile.name) {
            avatar.innerText = myProfile.name.charAt(0).toUpperCase();
        }
    }

    // 6️⃣ 🔔 LOW STOCK BADGE & BELL SYNC (Strictly Per Active Category — Entire Bell Hidden when 0 Low Stock)
    function syncLowStockBadge() {
        const bellBtn = document.getElementById('ebTopBellBtn');
        const badges = [
            document.getElementById('ebSidebarBellBadge'),
            document.getElementById('dashBellBadge')
        ].filter(Boolean);
        if (badges.length === 0 && !bellBtn) return;

        function applyLowStockUi(count) {
            const safeCount = Number.isFinite(Number(count)) ? Math.max(0, Math.floor(Number(count))) : 0;
            if (safeCount > 0) {
                if (bellBtn) bellBtn.style.display = 'flex';
                badges.forEach(b => {
                    b.innerText = String(safeCount);
                    b.style.display = 'block';
                });
            } else {
                if (bellBtn) bellBtn.style.display = 'none';
                badges.forEach(b => {
                    b.innerText = '0';
                    b.style.display = 'none';
                });
            }
        }

        // Always hide entire bell + badge by default until active category low stock > 0 is confirmed
        applyLowStockUi(0);

        const agencyId = myProfile.agencyId || localStorage.getItem('eb_active_agencyId');
        if (!agencyId) return;

        let agObj = window.__myAgencyData || myAgencyData || null;
        if (!agObj) {
            try {
                const cachedAg = sessionStorage.getItem('eb_agency_data');
                if (cachedAg) agObj = JSON.parse(cachedAg);
            } catch (_) {}
        }

        const activeCat = (window.BusinessCategories && typeof window.BusinessCategories.resolveActiveCategory === 'function')
            ? window.BusinessCategories.resolveActiveCategory(agObj, 'general')
            : ((agObj && (agObj.businessCategory || agObj.businessType))
                || localStorage.getItem('eb_active_business_category')
                || localStorage.getItem('eb_active_category')
                || 'general');

        const catCountKey = `eb_low_stock_count_${agencyId}_${activeCat}`;
        const catCacheKey = `eb_stock_cache_${agencyId}_${activeCat}`;

        // 1. Check category-specific stock cache first for exact real-time count
        try {
            const rawCatCache = localStorage.getItem(catCacheKey);
            if (rawCatCache) {
                const parsed = JSON.parse(rawCatCache);
                if (Array.isArray(parsed.items)) {
                    let c = 0;
                    parsed.items.forEach(it => {
                        if (window.BusinessCategories && typeof window.BusinessCategories.matchesActiveCategoryRecord === 'function') {
                            if (!window.BusinessCategories.matchesActiveCategoryRecord(it, activeCat, agObj)) return;
                        }
                        const q = Number(it.qty || 0);
                        const lim = it.lowStockLimit !== undefined ? Number(it.lowStockLimit) : 10;
                        if (q <= lim) c++;
                    });
                    localStorage.setItem(catCountKey, String(c));
                    applyLowStockUi(c);
                    return;
                }
            }
        } catch (e) {}

        // 2. Fallback to category-specific cached count (if already computed by Dashboard / Alerts / Stock)
        const cachedCatCount = localStorage.getItem(catCountKey);
        if (cachedCatCount !== null) {
            applyLowStockUi(Number(cachedCatCount));
            return;
        }

        // 3. Last resort: inspect general stock cache ONLY if filtered strictly by matchesActiveCategoryRecord
        try {
            const raw = localStorage.getItem(`eb_stock_cache_${agencyId}`);
            if (raw && window.BusinessCategories && typeof window.BusinessCategories.matchesActiveCategoryRecord === 'function') {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed.items)) {
                    let c = 0;
                    parsed.items.forEach(it => {
                        if (!window.BusinessCategories.matchesActiveCategoryRecord(it, activeCat, agObj)) return;
                        const q = Number(it.qty || 0);
                        const lim = it.lowStockLimit !== undefined ? Number(it.lowStockLimit) : 10;
                        if (q <= lim) c++;
                    });
                    localStorage.setItem(catCountKey, String(c));
                    applyLowStockUi(c);
                }
            }
        } catch (e) {}
    }

    // 7️⃣ ⏱️ CONFIGURABLE SESSION TIMEOUT & ACTIVITY BRIDGE (Works inside App.tsx iframe & standalone PWA)
    let __ebIdleTimer = null;
    let __ebSessionExpiredShown = false;
    let __ebLastActivityPing = 0;

    function getEffectiveSessionTimeoutConfig(agencyObj, profileObj) {
        const lsMins = localStorage.getItem('eb_session_timeout_mins');
        const lsEnabled = localStorage.getItem('eb_session_autolock');
        const rawMins = (agencyObj && agencyObj.sessionTimeoutMinutes !== undefined)
            ? Number(agencyObj.sessionTimeoutMinutes)
            : (lsMins !== null ? Number(lsMins) : 30);
        const safeMins = Number.isFinite(rawMins) && rawMins >= 0 ? Math.min(480, Math.round(rawMins)) : 30;
        let enabled = (agencyObj && agencyObj.sessionAutoLockEnabled !== undefined)
            ? agencyObj.sessionAutoLockEnabled !== false
            : (lsEnabled !== 'false');

        // Check Super Admin package/permission lock for custom session control
        if (window.SaaSModules && agencyObj && profileObj && profileObj.role !== 'super-admin') {
            const secAcc = window.SaaSModules.checkModuleAccess('session_security', agencyObj, profileObj.role, agencyObj.permissions);
            if (secAcc && secAcc.locked) {
                // Locked by package/admin: enforce safe 30-min default
                return { timeoutMinutes: 30, enabled: true, lockedByAdmin: true };
            }
        }
        if (safeMins === 0) enabled = false;
        return { timeoutMinutes: safeMins || 30, enabled, lockedByAdmin: false };
    }

    function syncSessionTimeoutConfig(agencyObj, profileObj) {
        const cfg = getEffectiveSessionTimeoutConfig(agencyObj, profileObj);
        try {
            localStorage.setItem('eb_session_timeout_mins', String(cfg.timeoutMinutes));
            localStorage.setItem('eb_session_autolock', cfg.enabled ? 'true' : 'false');
        } catch (_) {}

        if (window.parent && window.parent !== window) {
            try {
                window.parent.postMessage({
                    type: 'SESSION_CONFIG',
                    timeoutMinutes: cfg.timeoutMinutes,
                    enabled: cfg.enabled,
                    lockedByAdmin: cfg.lockedByAdmin
                }, '*');
            } catch (_) {}
        } else {
            restartStandaloneIdleTimer(cfg);
        }
        return cfg;
    }

    function restartStandaloneIdleTimer(cfgOverride) {
        if (window.parent && window.parent !== window) return; // Handled centrally by App.tsx
        if (__ebIdleTimer) clearTimeout(__ebIdleTimer);
        const cfg = cfgOverride || getEffectiveSessionTimeoutConfig(window.__myAgencyData, window.__myProfile);
        if (!cfg.enabled || cfg.timeoutMinutes <= 0 || __ebSessionExpiredShown) return;

        const ms = cfg.timeoutMinutes * 60 * 1000;
        __ebIdleTimer = setTimeout(async () => {
            __ebSessionExpiredShown = true;
            if (typeof Swal !== 'undefined') {
                const res = await Swal.fire({
                    icon: 'warning',
                    title: '⏱️ Session Expired (Inactivity Timeout)',
                    html: `Aap pichle <b>${cfg.timeoutMinutes} minutes</b> se inactive thay. Security ke liye dubara login / re-authenticate karein.<br><small style="color:#64748b;">(Agency Admin Settings se is timer ko kam ya zyada kiya ja sakta hai)</small>`,
                    confirmButtonText: '🔐 Re-Authenticate (Login)',
                    confirmButtonColor: '#10b981',
                    allowOutsideClick: false,
                    allowEscapeKey: false
                });
                if (res.isConfirmed) {
                    try {
                        if (typeof firebase !== 'undefined' && firebase.auth) await firebase.auth().signOut();
                    } catch (_) {}
                    window.location.href = 'auth.html';
                }
            } else {
                window.location.href = 'auth.html';
            }
        }, ms);
    }

    function recordUserActivityBridge() {
        const now = Date.now();
        if (now - __ebLastActivityPing < 5000) return; // Throttle to once per 5s
        __ebLastActivityPing = now;
        if (window.parent && window.parent !== window) {
            try {
                window.parent.postMessage({ type: 'USER_ACTIVITY', timestamp: now }, '*');
            } catch (_) {}
        } else {
            restartStandaloneIdleTimer();
        }
    }

    ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(evtName => {
        window.addEventListener(evtName, recordUserActivityBridge, { passive: true });
    });

    function notifyGlobalToast(level, message, title) {
        if (window.parent && window.parent !== window) {
            try {
                window.parent.postMessage({ type: 'TOAST', level, title: title || '', message: String(message || '') }, '*');
                return true;
            } catch (_) {}
        }
        return false;
    }

    // Sync active sidebar option when URL hash or browser history changes
    window.addEventListener('hashchange', () => refreshActiveSidebarItem());
    window.addEventListener('popstate', () => refreshActiveSidebarItem());

    // 🎯 Universal Required-Field Validation Scroll Fix (All Pages & All 27 Categories):
    // Ensures that when any required input is empty ("Please fill in this field"),
    // it smoothly scrolls to the center of the viewport instead of hiding behind the sticky topbar/search bar.
    document.addEventListener('invalid', (e) => {
        const target = e && e.target;
        if (!target || typeof target.scrollIntoView !== 'function') return;
        if (window.__ebInvalidFieldScrollLock) return;
        window.__ebInvalidFieldScrollLock = true;
        setTimeout(() => { window.__ebInvalidFieldScrollLock = false; }, 350);

        const group = (typeof target.closest === 'function' && target.closest('.form-group')) || target;
        setTimeout(() => {
            try {
                group.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } catch (_) {
                try { target.scrollIntoView(); } catch (__) {}
            }
        }, 20);
    }, true);

    window.ebSidebar = {
        toggle: toggleSidebar,
        refresh: renderSidebar,
        setActive: (targetUrl) => refreshActiveSidebarItem(targetUrl),
        matchUrl: (itemUrl, currentHref, preferredExact) => scoreSidebarCandidate(itemUrl, currentHref, preferredExact),
        resolveBestActiveUrl: resolveBestActiveUrl,
        syncBadge: syncLowStockBadge,
        syncSessionConfig: syncSessionTimeoutConfig,
        notifyToast: notifyGlobalToast,
        getVerifiedSession: () => {
            const verifiedRole = myProfile && myProfile.role ? String(myProfile.role).trim().toLowerCase() : '';
            const verifiedAgencyId = (myAgencyData && myAgencyData.id) || (myProfile && myProfile.agencyId) || '';
            const verifiedCategory = (myAgencyData && myAgencyData.businessCategory)
                || localStorage.getItem('eb_active_business_category')
                || localStorage.getItem('eb_active_category')
                || '';
            return Object.freeze({
                verified: Boolean(verifiedRole && verifiedAgencyId),
                role: verifiedRole,
                agencyId: String(verifiedAgencyId || ''),
                categoryId: String(verifiedCategory || '').trim().toLowerCase(),
                agencyName: String((myAgencyData && myAgencyData.name) || (myProfile && myProfile.agencyName) || ''),
                agency: myAgencyData ? Object.freeze({
                    id: myAgencyData.id || '',
                    name: myAgencyData.name || '',
                    businessCategory: myAgencyData.businessCategory || ''
                }) : null
            });
        }
    };
})();
