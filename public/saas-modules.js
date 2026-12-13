// ==========================================================================
// 💎 EASY BILL GENERATOR — SAAS PACKAGES & MODULE PAYWALL REGISTRY (v1.0)
// 🎯 RULES IMPLEMENTED:
// 1. Premium & locked modules GHAIB NA HOON (Do NOT disappear)
// 2. Instead, display a LOCK 🔒 icon and lock pill
// 3. When package ends or fee unpaid, modules lock gracefully
// 4. Clicking locked module opens rich Upgrade / Fee Payment modal
// 5. Super Admin packages with prices & modules integrated
// ==========================================================================

(function initSaaSModules() {
    // 1️⃣ ALL SYSTEM MODULES SPECIFICATION
    const MODULES = {
        'dashboard': {
            id: 'dashboard',
            nameEn: 'Dashboard',
            nameUr: 'ڈیش بورڈ',
            icon: 'fa-chart-line',
            url: 'dashboard.html',
            isCore: true,
            minTier: 'free',
            description: 'Main business overview, sales summary and rapid actions.'
        },
        'bills': {
            id: 'bills',
            nameEn: 'Create New Bill',
            nameUr: 'نیا بل بنائیں',
            icon: 'fa-file-invoice-dollar',
            url: 'bills.html',
            isCore: true,
            minTier: 'free',
            description: 'Fast wholesale invoicing, receipt printing and order booking.'
        },
        'customers': {
            id: 'customers',
            nameEn: 'Customer Khata & Ledgers',
            nameUr: 'گاہک و کھاتہ لیجر',
            icon: 'fa-user-friends',
            url: 'customers.html',
            isCore: true,
            minTier: 'free',
            description: 'Customer credit books, recovery tracker, and PDF ledger share.'
        },
        'stock': {
            id: 'stock',
            nameEn: 'Stock & Inventory Manager',
            nameUr: 'اسٹاک و گودام مینیجر',
            icon: 'fa-boxes-stacked',
            url: 'stock.html',
            isCore: true,
            minTier: 'free',
            description: 'Warehouse items, purchase rates, barcodes, and trade schemes.'
        },
        'booker_orders': {
            id: 'booker_orders',
            nameEn: 'Booker Orders & Dispatch',
            nameUr: 'بکر آرڈرز و ترسیل',
            icon: 'fa-clipboard-check',
            url: 'booker-orders.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Field order bookers, live booking queue, and dispatch approval.'
        },
        'delivery_returns': {
            id: 'delivery_returns',
            nameEn: 'Delivery & Van Dispatch',
            nameUr: 'وین ڈسپیچ و ترسیل',
            icon: 'fa-truck-loading',
            url: 'delivery-returns.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Delivery vehicle dispatch, driver load sheet, and return inwards.'
        },
        'claims': {
            id: 'claims',
            nameEn: 'Damage, Expire & Claims',
            nameUr: 'کلیم و زائد المیعاد مال',
            icon: 'fa-triangle-exclamation',
            url: 'delivery-returns.html?tab=claims',
            isCore: false,
            minTier: 'starter_single',
            description: 'Product expiry claims, damaged stock logging and vendor adjustments.'
        },
        'expenses': {
            id: 'expenses',
            nameEn: 'Daily Expenses Register',
            nameUr: 'روزانہ کاروباری اخراجات',
            icon: 'fa-wallet',
            url: 'expenses.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Track rent, fuel, salaries, vehicle maintenance and petty cash.'
        },
        'alerts': {
            id: 'alerts',
            nameEn: 'Low Stock Alerts & Reorder',
            nameUr: 'کم اسٹاک الرٹس و ری آرڈر',
            icon: 'fa-bell',
            url: 'alerts.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Smart warehouse warnings, shortage notifications and purchase orders.'
        },
        'reports': {
            id: 'reports',
            nameEn: 'Sales & Business Reports',
            nameUr: 'کاروباری رپورٹس و سیلز',
            icon: 'fa-chart-column',
            url: 'reports.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Item-wise sales trends, dead stock, top sellers, and Excel export.'
        },
        'profit': {
            id: 'profit',
            nameEn: 'Profit Analytics & COGS',
            nameUr: 'منافع کا تفصیلی تجزیہ',
            icon: 'fa-sack-dollar',
            url: 'profit.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Gross & net profit analysis, margin percentages, and daily P&L calculations.'
        },
        'owner': {
            id: 'owner',
            nameEn: 'Staff & Bookers Management',
            nameUr: 'اسٹاف و سیلز ٹیم مینیجر',
            icon: 'fa-users',
            url: 'owner.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Field staff accounts, custom PINs, permissions and device controls.'
        },
        'backup': {
            id: 'backup',
            nameEn: 'Cloud Backup & JSON Restore',
            nameUr: 'بیک اپ و ڈیٹا بحالی',
            icon: 'fa-cloud-arrow-up',
            url: 'backup.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'One-click full business backup snapshots and disaster recovery.'
        },
        'session_security': {
            id: 'session_security',
            nameEn: 'Session Auto-Timeout & Lock',
            nameUr: 'سیشن ٹائم آؤٹ اور سیکیورٹی لاک',
            icon: 'fa-user-clock',
            url: 'settings.html?tab=secSecurity',
            isCore: false,
            minTier: 'starter_single',
            description: 'Editable inactivity auto-logout timer & agency security timeout controls.'
        },
        'multi_agency': {
            id: 'multi_agency',
            nameEn: 'Multi-Agency Control Hub',
            nameUr: 'ملٹی برانچ کنٹرول ہب',
            icon: 'fa-network-wired',
            url: 'multi-agency.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Connect multiple cities, central warehouse sync, and inter-branch transfers.'
        },
        'gps_tracking': {
            id: 'gps_tracking',
            nameEn: 'GPS Live Location & Check-In',
            nameUr: 'جی پی ایس لائیو لوکیشن ٹریکنگ',
            icon: 'fa-location-dot',
            url: 'settings.html?tab=secSecurity',
            isCore: false,
            minTier: 'wholesale_dist',
            defaultLocked: true,
            description: 'Optional live Google Maps tracking & shop GPS check-in for field Order Bookers (Paid Add-On controlled by Super Admin).'
        },
        'fbr_invoicing': {
            id: 'fbr_invoicing',
            nameEn: 'FBR / PRA / SRB Digital Invoicing',
            nameUr: 'ایف بی آر / پی آر اے ڈیجیٹل ٹیکس انوائسنگ',
            icon: 'fa-file-shield',
            url: 'fbr-invoicing.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Official PRAL / FBR (18% GST), PRA (16%), and SRB (13%) Digital Invoicing with IRN, QR Code, Credit Notes, Bulk CSV & Annex-C Portal.'
        },
        'customer_portal': {
            id: 'customer_portal',
            nameEn: 'Customer Online Store & Khata Portal',
            nameUr: 'کسٹمر آن لائن اسٹور اور کھاتہ پورٹل',
            icon: 'fa-store',
            url: 'customer-portal-admin.html',
            isCore: false,
            minTier: 'starter_single',
            description: 'Shop-specific online catalog link, dual Mobile/Email customer login, instant HD product photos, online orders inbox, 1-click billing, and live customer Khata statement.'
        },
        'settings': {
            id: 'settings',
            nameEn: 'Agency Settings & POS',
            nameUr: 'ایجنسی سیٹنگز و پرنٹر',
            icon: 'fa-gear',
            url: 'settings.html',
            isCore: true,
            minTier: 'free',
            description: 'Invoice templates, thermal printer settings, and business profile.'
        }
    };

    // 2️⃣ MASTER SAAS PACKAGES & DEFAULT PRICING
    const BASE_CORE_MODULES = {
        dashboard: true, bills: true, customers: true, stock: true, settings: true
    };
    let SAAS_PACKAGES = {
        'free': {
            id: 'free',
            nameEn: 'Free Starter',
            nameUr: 'مفت بنیادی پیکیج',
            fee: 0,
            badgeColor: '#0284c7',
            tierRank: 0,
            limits: { maxBranches: 1, maxItems: 50, monthlyBills: 150, maxBookers: 1 },
            allowedModules: {
                ...BASE_CORE_MODULES,
                booker_orders: false, delivery_returns: false, claims: false,
                expenses: false, alerts: false, reports: false, profit: false,
                owner: false, backup: false, session_security: false, multi_agency: false,
                gps_tracking: false, fbr_invoicing: false, customer_portal: false
            },
            features: [
                '1 Branch / Store',
                'Up to 50 Stock Items',
                'Up to 150 Monthly Bills',
                'Basic Customer Khata'
            ]
        },
        'starter_single': {
            id: 'starter_single',
            nameEn: 'Single Agency Pro',
            nameUr: 'سنگل ایجنسی پرو',
            fee: 2000,
            badgeColor: '#10b981',
            tierRank: 1,
            limits: { maxBranches: 25, maxItems: 500, monthlyBills: 99999, maxBookers: 3 },
            allowedModules: {
                ...BASE_CORE_MODULES,
                booker_orders: true, delivery_returns: true, claims: true,
                expenses: true, alerts: true, reports: true, profit: true,
                owner: true, backup: true, session_security: true, multi_agency: true,
                gps_tracking: false, fbr_invoicing: true, customer_portal: true
            },
            features: [
                'Unlimited Monthly Invoices',
                'Up to 500 Stock Items',
                '3 Field Order Bookers',
                'FBR / PRA / SRB Digital Invoicing & QR',
                'Profit & Loss Analytics',
                'Van Dispatch & Returns',
                'Daily Expenses & Reports',
                'Cloud Backup & Custom Timeout'
            ]
        },
        'wholesale_dist': {
            id: 'wholesale_dist',
            nameEn: 'Wholesale Distribution Pro',
            nameUr: 'ہول سیل ڈسٹری بیوشن پرو',
            fee: 3500,
            badgeColor: '#f59e0b',
            tierRank: 2,
            limits: { maxBranches: 25, maxItems: 1500, monthlyBills: 99999, maxBookers: 6 },
            allowedModules: {
                ...BASE_CORE_MODULES,
                booker_orders: true, delivery_returns: true, claims: true,
                expenses: true, alerts: true, reports: true, profit: true,
                owner: true, backup: true, session_security: true, multi_agency: true,
                gps_tracking: false, fbr_invoicing: true, customer_portal: true
            },
            features: [
                'All Single Agency Pro Features',
                'Up to 1,500 Stock Items',
                '6 Field Order Bookers',
                'FBR / PRA / SRB Digital Invoicing & Annex-C',
                'Wholesale Bulk Pricing & Trade Offers',
                'Damage & Vendor Claims Hub'
            ]
        },
        'multi_pro': {
            id: 'multi_pro',
            nameEn: 'Multi-Agency Pro',
            nameUr: 'ملٹی برانچ پرو',
            fee: 5000,
            badgeColor: '#8b5cf6',
            tierRank: 3,
            limits: { maxBranches: 3, maxItems: 3000, monthlyBills: 99999, maxBookers: 12 },
            allowedModules: {
                ...BASE_CORE_MODULES,
                booker_orders: true, delivery_returns: true, claims: true,
                expenses: true, alerts: true, reports: true, profit: true,
                owner: true, backup: true, session_security: true, multi_agency: true,
                gps_tracking: false, fbr_invoicing: true, customer_portal: true
            },
            features: [
                'Up to 3 Connected Branches / Depots',
                'Multi-Agency Comparison & Transfer',
                'Up to 3,000 Stock Items',
                '12 Field Order Bookers',
                'Central Stock Visibility'
            ]
        },
        'enterprise_multi': {
            id: 'enterprise_multi',
            nameEn: 'Enterprise Mega Multi',
            nameUr: 'انٹرپرائز لامحدود پیکیج',
            fee: 10000,
            badgeColor: '#db2777',
            tierRank: 4,
            limits: { maxBranches: 10, maxItems: 99999, monthlyBills: 99999, maxBookers: 50 },
            allowedModules: {
                ...BASE_CORE_MODULES,
                booker_orders: true, delivery_returns: true, claims: true,
                expenses: true, alerts: true, reports: true, profit: true,
                owner: true, backup: true, session_security: true, multi_agency: true,
                gps_tracking: false, fbr_invoicing: true, customer_portal: true
            },
            features: [
                'Up to 10 Branches / Megastores',
                'Unlimited Stock Items & Bills',
                '50 Field Order Bookers',
                'VIP Super Admin Priority Support',
                'Full Custom ERP Permissions'
            ]
        }
    };

    const LIVE_PACKAGES_CACHE_KEY = 'eb_live_packages_v1';
    const GLOBAL_FEATURE_FLAGS_CACHE_KEY = 'eb_global_feature_flags_v1';
    const PUBLIC_CATALOG_REST_URL = 'https://firestore.googleapis.com/v1/projects/multipos-ed91a/databases/ai-studio-easybillgenerato-0535e337-76c9-4074-94fd-1110aeb05cef/documents/packages/public_catalog';
    const PUBLIC_FEATURE_FLAGS_REST_URL = 'https://firestore.googleapis.com/v1/projects/multipos-ed91a/databases/ai-studio-easybillgenerato-0535e337-76c9-4074-94fd-1110aeb05cef/documents/packages/public_feature_flags';
    const DEFAULT_SAAS_PACKAGES_SNAPSHOT = JSON.parse(JSON.stringify(SAAS_PACKAGES));
    let hasCloudSyncedPackages = false;

    function escapeHtml(val) {
        return String(val === undefined || val === null ? '' : val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function isSystemPackageDoc(id, raw) {
        return (
            id === 'public_catalog' ||
            id === 'public_landing_media' ||
            id === 'public_feature_flags' ||
            Boolean(raw && raw._isSystemDoc === true)
        );
    }

    function parseShowOnWebsite(rawShow, fallbackVal) {
        if (rawShow !== undefined && rawShow !== null) {
            return rawShow !== false && rawShow !== 'false' && rawShow !== 0;
        }
        return fallbackVal !== false;
    }

    function parseDisplayOrder(rawOrder, fallbackOrder) {
        if (rawOrder !== undefined && rawOrder !== null) {
            const digits = String(rawOrder).replace(/[^0-9]/g, '');
            const parsed = digits ? parseInt(digits, 10) : NaN;
            if (Number.isInteger(parsed) && parsed >= 1) return parsed;
        }
        const fb = Number(fallbackOrder);
        return Number.isInteger(fb) && fb >= 1 ? fb : 999;
    }

    function normalizePackageRecord(id, raw) {
        const def = DEFAULT_SAAS_PACKAGES_SNAPSHOT[id] || {};
        const data = (raw && typeof raw === 'object') ? raw : {};
        const resolvedName = String(data.name || data.nameEn || def.nameEn || id).trim() || id;
        const renamedFromDefault = Boolean(data.name && def.nameEn && String(data.name).trim() !== String(def.nameEn).trim());
        const resolvedNameUr = data.nameUr !== undefined
            ? String(data.nameUr || '')
            : (renamedFromDefault ? '' : String(def.nameUr || ''));
        const limits = { ...(def.limits || {}), ...(data.limits || {}) };
        const allowedModules = { ...BASE_CORE_MODULES, ...(def.allowedModules || {}), ...(data.allowedModules || {}) };
        const showOnWebsite = parseShowOnWebsite(data.showOnWebsite, def.showOnWebsite);
        const displayOrder = parseDisplayOrder(data.displayOrder, def.displayOrder);
        const feeVal = Math.max(0, Number(data.fee !== undefined ? data.fee : (def.fee || 0)) || 0);

        return {
            ...def,
            ...data,
            id: data.id || id,
            name: resolvedName,
            nameEn: resolvedName,
            nameUr: resolvedNameUr,
            tagline: data.tagline !== undefined ? String(data.tagline || '') : String(def.tagline || ''),
            taglineUr: data.taglineUr !== undefined ? String(data.taglineUr || '') : String(def.taglineUr || ''),
            fee: feeVal,
            showOnWebsite: showOnWebsite,
            displayOrder: displayOrder,
            featured: data.featured !== undefined ? data.featured === true : def.featured === true,
            limits: limits,
            allowedModules: allowedModules
        };
    }

    function applyLivePackageMap(liveMap) {
        if (!liveMap || typeof liveMap !== 'object') return false;
        const normalizedEntries = [];
        for (const [id, raw] of Object.entries(liveMap)) {
            if (!id || !raw || typeof raw !== 'object') continue;
            if (isSystemPackageDoc(id, raw)) continue;
            normalizedEntries.push([id, normalizePackageRecord(id, raw)]);
        }
        if (normalizedEntries.length === 0) return false;

        // Replace stale hardcoded demo packages cleanly with Super Admin's live packages
        Object.keys(SAAS_PACKAGES).forEach(k => delete SAAS_PACKAGES[k]);
        normalizedEntries.forEach(([id, pkg]) => {
            SAAS_PACKAGES[id] = pkg;
        });

        try {
            window.dispatchEvent(new CustomEvent('eb-live-packages-updated', {
                detail: { count: normalizedEntries.length }
            }));
        } catch (_) {}
        return true;
    }

    function hydratePackagesFromCache() {
        try {
            const raw = localStorage.getItem(LIVE_PACKAGES_CACHE_KEY);
            if (!raw) return false;
            const parsed = JSON.parse(raw);
            if (parsed && parsed.packages && typeof parsed.packages === 'object') {
                return applyLivePackageMap(parsed.packages);
            }
        } catch (_) {}
        return false;
    }

    // Immediately hydrate from Super Admin / Landing live cache at 0ms
    hydratePackagesFromCache();

    function readGlobalFeatureFlagsCache() {
        try {
            const raw = localStorage.getItem(GLOBAL_FEATURE_FLAGS_CACHE_KEY);
            if (!raw) return { gpsGlobalEnabled: false, aiBotLiveApiEnabled: false, aiBotEngineMode: 'local' };
            const parsed = JSON.parse(raw) || {};
            const liveApi = Boolean(parsed.aiBotLiveApiEnabled === true || parsed.aiBotEngineMode === 'live_api');
            return {
                gpsGlobalEnabled: Boolean(parsed.gpsGlobalEnabled === true),
                aiBotLiveApiEnabled: liveApi,
                aiBotEngineMode: liveApi ? 'live_api' : 'local',
                updatedAt: parsed.updatedAt || ''
            };
        } catch (_) {
            return { gpsGlobalEnabled: false, aiBotLiveApiEnabled: false, aiBotEngineMode: 'local' };
        }
    }

    function isGlobalGpsEnabled() {
        return readGlobalFeatureFlagsCache().gpsGlobalEnabled === true;
    }

    function isGlobalAiBotLiveApiEnabled() {
        return readGlobalFeatureFlagsCache().aiBotLiveApiEnabled === true;
    }

    function getGlobalAiBotEngineMode() {
        return isGlobalAiBotLiveApiEnabled() ? 'live_api' : 'local';
    }

    function setGlobalGpsEnabledCache(enabled, updatedAt) {
        const nextVal = enabled === true;
        const cur = readGlobalFeatureFlagsCache();
        try {
            localStorage.setItem(GLOBAL_FEATURE_FLAGS_CACHE_KEY, JSON.stringify({
                gpsGlobalEnabled: nextVal,
                aiBotLiveApiEnabled: cur.aiBotLiveApiEnabled,
                aiBotEngineMode: cur.aiBotEngineMode,
                updatedAt: updatedAt || new Date().toISOString()
            }));
        } catch (_) {}
        try {
            window.dispatchEvent(new CustomEvent('eb-global-feature-flags-updated', {
                detail: {
                    gpsGlobalEnabled: nextVal,
                    aiBotLiveApiEnabled: cur.aiBotLiveApiEnabled,
                    aiBotEngineMode: cur.aiBotEngineMode
                }
            }));
        } catch (_) {}
        return nextVal;
    }

    function setGlobalAiBotModeCache(liveApiOrMode, updatedAt) {
        const nextLive = liveApiOrMode === true || String(liveApiOrMode || '').toLowerCase() === 'live_api';
        const nextMode = nextLive ? 'live_api' : 'local';
        const cur = readGlobalFeatureFlagsCache();
        try {
            localStorage.setItem(GLOBAL_FEATURE_FLAGS_CACHE_KEY, JSON.stringify({
                gpsGlobalEnabled: cur.gpsGlobalEnabled,
                aiBotLiveApiEnabled: nextLive,
                aiBotEngineMode: nextMode,
                updatedAt: updatedAt || new Date().toISOString()
            }));
        } catch (_) {}
        try {
            window.dispatchEvent(new CustomEvent('eb-global-feature-flags-updated', {
                detail: {
                    gpsGlobalEnabled: cur.gpsGlobalEnabled,
                    aiBotLiveApiEnabled: nextLive,
                    aiBotEngineMode: nextMode
                }
            }));
        } catch (_) {}
        return nextMode;
    }

    // Return ONLY packages marked live on website (showOnWebsite !== false), sorted by Super Admin displayOrder
    function getPublicWebsitePackages(options) {
        const opts = options || {};
        const excludeFree = opts.excludeFree === true;
        const list = [];

        for (const [id, raw] of Object.entries(SAAS_PACKAGES)) {
            if (!raw || typeof raw !== 'object') continue;
            if (isSystemPackageDoc(id, raw)) continue;
            const pkg = normalizePackageRecord(id, raw);
            if (!pkg.showOnWebsite) continue;
            if (excludeFree && pkg.id === 'free') continue;
            list.push(pkg);
        }

        list.sort((a, b) => {
            if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
            if (a.fee !== b.fee) return a.fee - b.fee;
            return String(a.name || a.id).localeCompare(String(b.name || b.id));
        });

        return list;
    }

    // Sync packages & global Super Admin feature flags from Firestore (with public_catalog REST fallback)
    async function syncPackagesFromCloud(db) {
        let firestoreDb = db;
        if (!firestoreDb && typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
            try { firestoreDb = firebase.firestore(); } catch (_) {}
        }

        let liveMap = {};
        let foundFeatureFlags = false;
        let cloudGpsVal = null;

        if (firestoreDb && typeof firestoreDb.collection === 'function') {
            try {
                const snap = await firestoreDb.collection('packages').get();
                if (snap && !snap.empty) {
                    snap.forEach(d => {
                        const raw = d.data() || {};
                        if (d.id === 'public_feature_flags') {
                            foundFeatureFlags = true;
                            cloudGpsVal = raw.gpsGlobalEnabled === true;
                            setGlobalGpsEnabledCache(cloudGpsVal, raw.updatedAt);
                            if ('aiBotLiveApiEnabled' in raw || 'aiBotEngineMode' in raw) {
                                setGlobalAiBotModeCache(
                                    raw.aiBotLiveApiEnabled === true || raw.aiBotEngineMode === 'live_api',
                                    raw.updatedAt
                                );
                            }
                            return;
                        }
                        if (isSystemPackageDoc(d.id, raw)) {
                            return;
                        }
                        liveMap[d.id] = { id: d.id, ...raw };
                    });
                }
            } catch (e) {
                console.warn('SaaS Packages cloud sync:', e.message);
            }
        }

        // Fallback to Super Admin's public_catalog REST mirror if Firestore collection was empty or unavailable
        if (Object.keys(liveMap).length === 0 && typeof fetch === 'function') {
            try {
                const pubRes = await fetch(PUBLIC_CATALOG_REST_URL, { cache: 'no-store' });
                if (pubRes && pubRes.ok) {
                    const pubDoc = await pubRes.json();
                    const rawJson = pubDoc && pubDoc.fields && pubDoc.fields.packagesJson && pubDoc.fields.packagesJson.stringValue;
                    if (!foundFeatureFlags && pubDoc && pubDoc.fields && pubDoc.fields.gpsGlobalEnabled && 'booleanValue' in pubDoc.fields.gpsGlobalEnabled) {
                        foundFeatureFlags = true;
                        cloudGpsVal = Boolean(pubDoc.fields.gpsGlobalEnabled.booleanValue);
                        setGlobalGpsEnabledCache(cloudGpsVal);
                        if (pubDoc.fields.aiBotLiveApiEnabled && 'booleanValue' in pubDoc.fields.aiBotLiveApiEnabled) {
                            setGlobalAiBotModeCache(Boolean(pubDoc.fields.aiBotLiveApiEnabled.booleanValue));
                        }
                    }
                    if (rawJson) {
                        const parsed = JSON.parse(rawJson);
                        if (parsed && typeof parsed === 'object') {
                            liveMap = parsed;
                        }
                    }
                }
            } catch (_) {}
        }

        // Ensure Global GPS & AI Bot feature flags stay synced from dedicated public_feature_flags doc when not found in default DB
        if (!foundFeatureFlags && typeof fetch === 'function') {
            try {
                const flagRes = await fetch(PUBLIC_FEATURE_FLAGS_REST_URL, { cache: 'no-store' });
                if (flagRes && flagRes.ok) {
                    const flagDoc = await flagRes.json();
                    if (flagDoc && flagDoc.fields && flagDoc.fields.gpsGlobalEnabled && 'booleanValue' in flagDoc.fields.gpsGlobalEnabled) {
                        foundFeatureFlags = true;
                        cloudGpsVal = Boolean(flagDoc.fields.gpsGlobalEnabled.booleanValue);
                        setGlobalGpsEnabledCache(cloudGpsVal);
                        if (flagDoc.fields.aiBotLiveApiEnabled && 'booleanValue' in flagDoc.fields.aiBotLiveApiEnabled) {
                            setGlobalAiBotModeCache(Boolean(flagDoc.fields.aiBotLiveApiEnabled.booleanValue));
                        }
                    }
                }
            } catch (_) {}
        }

        if (!foundFeatureFlags && firestoreDb) {
            setGlobalGpsEnabledCache(false);
        }

        if (Object.keys(liveMap).length > 0) {
            applyLivePackageMap(liveMap);
            hasCloudSyncedPackages = true;
            try {
                localStorage.setItem(LIVE_PACKAGES_CACHE_KEY, JSON.stringify({
                    updatedAt: new Date().toISOString(),
                    packages: liveMap
                }));
            } catch (_) {}
        }
    }

    // 3️⃣ EVALUATE AGENCY SUBSCRIPTION & PACKAGE STATE
    function evaluateAgency(agencyData) {
        if (!agencyData) {
            return {
                tier: 'free',
                isPaid: false,
                isExpired: false,
                isSuspended: false,
                daysLeft: 0,
                expiry: '2026-12-31',
                fee: 0,
                name: 'My Business'
            };
        }

        const pkgId = agencyData.packageId || 'free';
        const isPaid = pkgId !== 'free';
        const expiry = agencyData.subscriptionExpiry || agencyData.expiryDate || '2026-12-31';
        const todayStr = new Date().toISOString().slice(0, 10);
        const isSuspended = agencyData.status === 'suspended' || agencyData.isSuspended === true;

        let isExpired = false;
        let daysLeft = 0;

        if (isPaid && expiry) {
            isExpired = expiry < todayStr;
            const diffTime = new Date(expiry).getTime() - new Date(todayStr).getTime();
            daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        }

        return {
            tier: pkgId,
            isPaid,
            isExpired,
            isSuspended,
            daysLeft: Math.max(0, daysLeft),
            expiry,
            fee: Number(agencyData.monthlyFee !== undefined ? agencyData.monthlyFee : (SAAS_PACKAGES[pkgId] ? SAAS_PACKAGES[pkgId].fee : 0)),
            name: agencyData.name || 'My Business'
        };
    }

    // 4️⃣ MODULE ACCESS & LOCK CHECK LOGIC
    function checkModuleAccess(moduleId, agencyData, userRole, customPermissions) {
        // Super Admin always has full access
        if (userRole === 'super-admin') {
            return {
                allowed: true,
                locked: false,
                reason: 'super_admin',
                badgeText: '',
                module: MODULES[moduleId] || { id: moduleId, nameEn: moduleId, nameUr: moduleId }
            };
        }

        const mod = MODULES[moduleId] || {
            id: moduleId,
            nameEn: moduleId,
            nameUr: moduleId,
            isCore: false,
            minTier: 'starter_single'
        };

        // Global Super Admin Master Kill-Switch for GPS Tracking (Default OFF)
        // When OFF, GPS is completely hidden & disabled for all agencies and staff.
        if (moduleId === 'gps_tracking' && !isGlobalGpsEnabled()) {
            return {
                allowed: false,
                locked: true,
                globalDisabled: true,
                reason: 'global_disabled',
                badgeText: '',
                lockReasonUr: '',
                module: mod
            };
        }

        const state = evaluateAgency(agencyData);

        // A. If Account is Suspended
        if (state.isSuspended) {
            return {
                allowed: false,
                locked: true,
                reason: 'suspended',
                badgeText: 'SUSPENDED',
                lockReasonUr: 'آپ کا اکاؤنٹ عارضی طور پر سسپنڈ ہے',
                module: mod
            };
        }

        // A2. Check Explicit Permissions Toggle First (Super Admin per-agency Lock/Unlock overrides package defaults)
        const permKey = (moduleId === 'delivery_returns' || moduleId === 'claims') ? 'delivery_returns' : moduleId;
        if (moduleId === 'multi_agency') {
            return {
                allowed: true,
                locked: false,
                reason: 'owner_multi_agency_enabled',
                badgeText: '',
                module: mod
            };
        }
        const effectivePermissions = (customPermissions && typeof customPermissions === 'object')
            ? customPermissions
            : (agencyData && agencyData.permissions && typeof agencyData.permissions === 'object' ? agencyData.permissions : null);

        // A2-STRICT. Default-Locked Paid Add-Ons (e.g. GPS Live Tracking)
        // Remains LOCKED by default unless Super Admin explicitly unlocks it per Agency (`gps_tracking: true`) or Paid Package,
        // and NEVER accidentally unlocked by legacy `permissions.all: true`.
        if (mod.defaultLocked === true) {
            if (effectivePermissions && (effectivePermissions[permKey] === false || effectivePermissions[moduleId] === false)) {
                return {
                    allowed: false,
                    locked: true,
                    reason: 'admin_locked',
                    badgeText: 'LOCKED',
                    lockReasonUr: 'یہ ماڈیول سپر ایڈمن کی طرف سے لاک کیا گیا ہے',
                    module: mod
                };
            }
            if (state.isExpired) {
                return {
                    allowed: false,
                    locked: true,
                    reason: 'package_expired',
                    badgeText: 'LOCKED',
                    lockReasonUr: 'پیکیج کی مدت ختم ہو چکی ہے — GPS ان لاک رکھنے کے لیے فیس ادا کریں',
                    module: mod
                };
            }
            const explicitGpsOn = Boolean(
                effectivePermissions &&
                (effectivePermissions[permKey] === true || effectivePermissions[moduleId] === true)
            );
            const activePkgForAddon = SAAS_PACKAGES[state.tier];
            const pkgGpsOn = Boolean(
                state.isPaid &&
                activePkgForAddon &&
                activePkgForAddon.allowedModules &&
                activePkgForAddon.allowedModules[moduleId] === true
            );
            if (explicitGpsOn || pkgGpsOn) {
                return {
                    allowed: true,
                    locked: false,
                    reason: explicitGpsOn ? 'super_admin_unlocked' : 'paid_package_unlocked',
                    badgeText: '',
                    module: mod
                };
            }
            return {
                allowed: false,
                locked: true,
                reason: 'admin_locked',
                badgeText: 'LOCKED',
                lockReasonUr: 'جی پی ایس لائیو لوکیشن بائی ڈیفالٹ لاک ہے — پیڈ پیکیج پر سپر ایڈمن سے ان لاک کروائیں',
                requiredTier: mod.minTier,
                module: mod
            };
        }

        if (effectivePermissions && typeof effectivePermissions === 'object') {
            if (effectivePermissions[permKey] === false || effectivePermissions[moduleId] === false) {
                return {
                    allowed: false,
                    locked: true,
                    reason: 'admin_locked',
                    badgeText: 'LOCKED',
                    lockReasonUr: 'یہ ماڈیول سپر ایڈمن کی طرف سے لاک کیا گیا ہے',
                    module: mod
                };
            }
            // If explicitly unlocked in permissions, grant access immediately
            if (effectivePermissions[permKey] === true || effectivePermissions[moduleId] === true || effectivePermissions['all'] === true) {
                return {
                    allowed: true,
                    locked: false,
                    reason: 'permission_granted',
                    badgeText: '',
                    module: mod
                };
            }
        }

        // B. Master 1-Click Unlock for Agency
        if (agencyData && (agencyData.allModulesUnlocked === true || agencyData.unlockAll === true)) {
            return {
                allowed: true,
                locked: false,
                reason: 'master_unlocked',
                badgeText: '',
                module: mod
            };
        }

        // C. Check Expiry (Fee Unpaid / Package Ended)
        if (state.isExpired) {
            if (!mod.isCore) {
                return {
                    allowed: false,
                    locked: true,
                    reason: 'package_expired',
                    badgeText: 'PRO',
                    lockReasonUr: 'پیکیج کی مدت ختم ہو چکی ہے (فیس ادا کریں)',
                    module: mod
                };
            }
        }

        // D1. Check Super-Package Explicit Allowed Modules Configuration
        const activePkg = SAAS_PACKAGES[state.tier];
        if (!mod.isCore && activePkg && activePkg.allowedModules && typeof activePkg.allowedModules === 'object') {
            const pkgAllowedVal = activePkg.allowedModules[moduleId] !== undefined
                ? activePkg.allowedModules[moduleId]
                : activePkg.allowedModules[permKey];
            if (pkgAllowedVal === false) {
                return {
                    allowed: false,
                    locked: true,
                    reason: 'tier_required',
                    badgeText: 'PRO',
                    lockReasonUr: `موجودہ پیکیج (${activePkg.nameEn || state.tier}) میں یہ ماڈیول شامل نہیں ہے`,
                    requiredTier: mod.minTier,
                    module: mod
                };
            }
            if (pkgAllowedVal === true) {
                return {
                    allowed: true,
                    locked: false,
                    reason: 'package_allowed',
                    badgeText: '',
                    module: mod
                };
            }
        }

        // D2. Fallback Package Tier Rank Requirement
        const currentRank = (activePkg && activePkg.tierRank !== undefined)
            ? activePkg.tierRank
            : (state.tier === 'free' ? 0 : 1);

        const requiredRank = (SAAS_PACKAGES[mod.minTier] && SAAS_PACKAGES[mod.minTier].tierRank !== undefined)
            ? SAAS_PACKAGES[mod.minTier].tierRank
            : (mod.minTier === 'multi_pro' ? 3 : 1);

        if (!mod.isCore && currentRank < requiredRank) {
            return {
                allowed: false,
                locked: true,
                reason: 'tier_required',
                badgeText: 'PRO',
                lockReasonUr: requiredRank >= 3 ? 'اس کے لیے Multi-Agency Pro پیکیج درکار ہے' : 'اس کے لیے Pro پیکیج درکار ہے',
                requiredTier: mod.minTier,
                module: mod
            };
        }

        // Allowed!
        return {
            allowed: true,
            locked: false,
            reason: 'ok',
            badgeText: '',
            module: mod
        };
    }

    function getPackageAllowedModules(pkgId) {
        const pkg = SAAS_PACKAGES[pkgId];
        if (pkg && pkg.allowedModules && typeof pkg.allowedModules === 'object') {
            return { ...pkg.allowedModules };
        }
        return { ...BASE_CORE_MODULES };
    }

    // 5️⃣ RICH INTERACTIVE UPGRADE / FEE PAYMENT MODAL
    async function showUpgradeModal(moduleId, agencyData, userProfile) {
        // Always ensure we have Super Admin's latest live packages before rendering
        if (!hasCloudSyncedPackages) {
            try { await syncPackagesFromCloud(); } catch (_) {}
        } else {
            hydratePackagesFromCache();
        }

        const mod = MODULES[moduleId] || {
            id: moduleId,
            nameEn: 'Upgrade Package',
            nameUr: 'پیکیج اپ گریڈ کریں',
            icon: 'fa-crown',
            description: 'Choose from live available packages.'
        };

        const state = evaluateAgency(agencyData);
        const currentPkgObj = SAAS_PACKAGES[state.tier] || null;
        const currentPkgName = (currentPkgObj && (currentPkgObj.name || currentPkgObj.nameEn)) || state.tier.toUpperCase();
        const access = checkModuleAccess(moduleId, agencyData, userProfile ? userProfile.role : 'owner', agencyData ? agencyData.permissions : null);

        let headlineUr = '🔒 یہ فیچر لاک ہے — پیکیج ایکٹیویٹ کریں';
        let detailUr = 'اس ماڈیول کو استعمال کرنے کے لیے مطلوبہ پیکیج ایکٹیو کروائیں یا ماہانہ فیس ادا کریں۔';

        if (access.reason === 'package_expired') {
            headlineUr = '⚠️ پیکیج ختم ہو چکا ہے (فیس ادا کریں)';
            detailUr = `آپ کا <b>${escapeHtml(currentPkgName)}</b> پیکیج ختم ہو چکا ہے۔ ماہانہ فیس ادا کر کے سروس فوری طور پر بحال کروائیں تاکہ آپ کے تمام پریمیم فیچرز ان لاک ہو سکیں۔`;
        } else if (access.reason === 'tier_required') {
            headlineUr = '⭐ پریمیم فیچر (پیکیج اپ گریڈ کریں)';
            detailUr = `یہ فیچر موجودہ <b>${escapeHtml(currentPkgName)}</b> پیکیج میں شامل نہیں ہے۔ نیچے دیے گئے پیکیجز میں سے انتخاب کر کے اپ گریڈ کریں۔`;
        } else if (access.reason === 'admin_locked') {
            headlineUr = '🔒 سپر ایڈمن لاک';
            detailUr = 'یہ ماڈیول سپر ایڈمن کی طرف سے آف کیا گیا ہے۔ براہ کرم سپر ایڈمن سے رابطہ کر کے اس کو ان لاک کروائیں۔';
        }

        const globalGpsOn = isGlobalGpsEnabled();
        const liveWebsitePackages = getPublicWebsitePackages({ excludeFree: true });

        // Build Live Website Packages Grid HTML (100% synced with Super Admin's showOnWebsite plans)
        let pkgGridHtml = '';
        if (liveWebsitePackages.length === 0) {
            pkgGridHtml = `
            <div style="background:#f8fafc; border:1.5px dashed #cbd5e1; border-radius:12px; padding:16px; margin:14px 0; text-align:center; font-size:12.5px; color:#475569;">
                اس وقت کوئی عوامی پیکیج لسٹ موجود نہیں۔ کسٹم پیکیج کے لیے براہِ راست سپر ایڈمن سے واٹس ایپ پر رابطہ کریں۔
            </div>`;
        } else {
            pkgGridHtml = `<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(215px, 1fr)); gap:10px; margin:16px 0; text-align:left;">`;
            const featureDefs = [
                { key: 'fbr_invoicing', label: '🇵🇰 FBR / PRA / SRB Digital Tax Invoicing & QR' },
                { key: 'customer_portal', label: '🛒 Customer Online Store & Khata Portal' },
                { key: 'booker_orders', label: 'Order Bookers & Dispatch' },
                { key: 'delivery_returns', label: 'Van Delivery & Returns' },
                { key: 'claims', label: 'Damage, Expire & Claims' },
                { key: 'profit', label: 'Profit & Loss Analytics' },
                { key: 'reports', label: 'Sales & Business Reports' },
                { key: 'expenses', label: 'Daily Expenses Register' },
                { key: 'alerts', label: 'Low Stock Alerts' },
                { key: 'owner', label: 'Staff & Role Controls' },
                { key: 'backup', label: 'Cloud Backup & Restore' },
                { key: 'session_security', label: 'Session Auto-Timeout Lock' },
                { key: 'multi_agency', label: 'Multi-Agency Control Hub' }
            ];
            if (globalGpsOn) {
                featureDefs.push({ key: 'gps_tracking', label: 'GPS Live Location Tracking' });
            }

            for (const p of liveWebsitePackages) {
                const pId = p.id;
                const isCurrent = state.tier === pId && !state.isExpired;
                const lim = p.limits || {};
                const mods = p.allowedModules || {};
                const bookerEnabled = mods.booker_orders !== undefined
                    ? mods.booker_orders === true
                    : (Number(lim.maxBookers || 0) > 0);
                const multiEnabled = mods.multi_agency !== undefined
                    ? mods.multi_agency === true
                    : (p.type === 'multi' || Number(lim.maxBranches || 1) > 1);

                const billsText = (lim.monthlyBills && Number(lim.monthlyBills) >= 90000)
                    ? 'لامحدود (Unlimited)'
                    : `${Number(lim.monthlyBills || 150).toLocaleString()} Bills/mo`;
                const itemsText = (lim.maxItems && Number(lim.maxItems) >= 90000)
                    ? 'لامحدود (Unlimited)'
                    : `${Number(lim.maxItems || 50).toLocaleString()} Items`;
                const bookersText = bookerEnabled
                    ? `✅ ${Math.max(1, parseInt(lim.maxBookers, 10) || 1)} Order Booker${Math.max(1, parseInt(lim.maxBookers, 10) || 1) > 1 ? 's' : ''}`
                    : '';
                const branchesText = multiEnabled
                    ? `✅ ${Math.max(1, parseInt(lim.maxBranches, 10) || 1)} Branch${Math.max(1, parseInt(lim.maxBranches, 10) || 1) > 1 ? 'es' : ''}`
                    : '';

                const enabledBullets = [];
                if (mods.bills !== false) enabledBullets.push('Fast POS Billing & Offline PWA');
                if (mods.customers !== false) enabledBullets.push('Customer Khata & Credit Ledger');
                if (mods.stock !== false) enabledBullets.push('Stock & Inventory Manager');
                if (mods.ai_bot !== false) enabledBullets.push('Auto-Reply AI Bot (Training & Queries)');
                featureDefs.forEach(fd => {
                    if (mods[fd.key] === true) enabledBullets.push(fd.label);
                });
                if (Array.isArray(p.customFeatures)) {
                    p.customFeatures.forEach(cf => {
                        if (cf && String(cf).trim()) enabledBullets.push(String(cf).trim());
                    });
                }

                const displayTitle = escapeHtml(p.name || p.nameEn || pId);
                const displaySubtitle = p.tagline
                    ? escapeHtml(p.tagline)
                    : (p.nameUr ? escapeHtml(p.nameUr) : '');

                pkgGridHtml += `
                <div style="border:1.5px solid ${isCurrent ? '#10b981' : '#cbd5e1'}; border-radius:12px; padding:12px; background:${isCurrent ? '#f0fdf4' : '#fff'}; position:relative; box-shadow:0 2px 6px rgba(0,0,0,0.03);">
                    ${isCurrent ? '<span style="position:absolute; top:8px; right:8px; font-size:9.5px; background:#10b981; color:#fff; padding:2px 6px; border-radius:10px; font-weight:800;">ACTIVE</span>' : ''}
                    <div style="font-size:14.5px; font-weight:800; color:#0f172a; margin-bottom:2px;">${displayTitle}</div>
                    ${displaySubtitle ? `<div style="font-size:11px; color:#64748b; margin-bottom:6px; line-height:1.35;">${displaySubtitle}</div>` : '<div style="height:4px;"></div>'}
                    <div style="font-size:18px; font-weight:900; color:#0284c7; margin-bottom:8px;">
                        Rs ${Number(p.fee || 0).toLocaleString()} <span style="font-size:11px; font-weight:normal; color:#64748b;">/ mo</span>
                    </div>

                    <!-- Package Limits Grid (Synced with Super Admin & Website) -->
                    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:6px 8px; margin-bottom:8px; font-size:10.5px; color:#334155; line-height:1.55;">
                        <div>📄 <b>بلز لمٹ:</b> <span style="color:#0284c7; font-weight:700;">✅ ${billsText}</span></div>
                        <div>📦 <b>آئٹم لمٹ:</b> <span style="color:#059669; font-weight:700;">✅ ${itemsText}</span></div>
                        ${bookersText ? `<div>👥 <b>بکر لمٹ:</b> <span style="color:#d97706; font-weight:700;">${bookersText}</span></div>` : ''}
                        ${branchesText ? `<div>🏢 <b>برانچز:</b> <span style="color:#6366f1; font-weight:700;">${branchesText}</span></div>` : ''}
                    </div>

                    <ul style="font-size:11px; color:#15803d; font-weight:600; list-style:none; padding-left:2px; margin:0 0 6px 0; line-height:1.55;">
                        ${enabledBullets.map(f => `<li>✅ ${escapeHtml(f)}</li>`).join('')}
                    </ul>
                </div>
                `;
            }
            pkgGridHtml += '</div>';
        }

        const developerWhatsAppHtml = `
        <div style="background:#f0fdf4; border:1.5px solid #86efac; border-radius:12px; padding:12px 14px; margin:12px 0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; text-align:left;">
            <div style="display:flex; align-items:center; gap:10px;">
                <div style="width:42px; height:42px; border-radius:50%; background:#25D366; color:#fff; display:flex; align-items:center; justify-content:center; font-size:22px; flex-shrink:0; box-shadow:0 3px 8px rgba(37,211,102,0.3);">
                    <i class="fab fa-whatsapp"></i>
                </div>
                <div>
                    <div style="font-size:12px; font-weight:800; color:#14532d;">ڈویلپر واٹس ایپ رابطہ (Developer Contact):</div>
                    <div style="font-size:16px; font-weight:900; color:#16a34a; letter-spacing:0.5px;">+923346800959</div>
                    <div style="font-size:11px; color:#64748b;">پیکیج لمٹس کم/زیادہ کرنے، تجدید اور کسٹم فیچرز کے لیے فوری رابطہ کریں</div>
                </div>
            </div>
            <a href="https://wa.me/923346800959?text=${encodeURIComponent(`السلام علیکم ڈویلپر صاحب!\nمیری ایجنسی: *${state.name}*\nموجودہ پیکیج: *${currentPkgName}*\nمجھے پیکیج کی قیمت یا بلز/بکرز/آئٹم لمٹ کے بارے میں رابطہ کرنا ہے۔`)}" target="_blank" style="background:#25D366; color:#fff; font-size:13px; font-weight:800; padding:8px 16px; border-radius:8px; text-decoration:none; display:inline-flex; align-items:center; gap:6px; box-shadow:0 2px 6px rgba(37,211,102,0.35);">
                <i class="fab fa-whatsapp"></i> Chat WhatsApp
            </a>
        </div>
        `;

        const modalHtml = `
        <div style="text-align:center; font-family:'Segoe UI', Tahoma, sans-serif; padding:4px;">
            <div style="display:inline-flex; width:64px; height:64px; border-radius:50%; background:#fef3c7; color:#d97706; font-size:28px; align-items:center; justify-content:center; margin-bottom:12px; box-shadow:0 4px 12px rgba(217, 119, 6, 0.2);">
                <i class="fas ${mod.icon}"></i>
            </div>
            <h3 style="margin:0 0 4px 0; font-size:20px; font-weight:800; color:#0f172a;">
                ${escapeHtml(mod.nameEn)} <span style="font-size:16px; color:#64748b;">(${escapeHtml(mod.nameUr)})</span>
            </h3>
            <div style="display:inline-block; margin-bottom:12px; padding:3px 10px; background:#fee2e2; color:#b91c1c; border-radius:12px; font-size:12px; font-weight:800;">
                ${headlineUr}
            </div>
            <p style="font-size:13px; color:#475569; line-height:1.6; margin:0 0 8px 0;">
                ${detailUr}
            </p>

            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px; font-size:12px; color:#334155; margin-bottom:8px; text-align:left;">
                <div style="display:flex; justify-content:space-between; margin-bottom:4px; gap:8px;">
                    <span>🏢 Agency: <b>${escapeHtml(state.name)}</b></span>
                    <span>Status: <b style="color:${state.isExpired ? '#ef4444' : '#10b981'};">${state.isExpired ? 'EXPIRED' : escapeHtml(currentPkgName)}</b></span>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px;">
                    <span>📅 Valid Till: <b>${escapeHtml(state.expiry)}</b></span>
                    <span>💵 Current Fee: <b>Rs ${state.fee.toLocaleString()}</b></span>
                </div>
            </div>

            <!-- Developer WhatsApp Banner -->
            ${developerWhatsAppHtml}

            <div style="font-size:13px; font-weight:800; color:#0f172a; margin-top:10px; text-align:left;">
                💼 دستیاب پیکیجز، فیس اور لمٹس (Available Packages &amp; Limits):
            </div>
            ${pkgGridHtml}

            <div style="background:#e0f2fe; border:1px solid #bae6fd; border-radius:10px; padding:10px; font-size:12px; color:#0369a1; text-align:left; margin-top:6px;">
                💡 <b>نوٹ:</b> سپر ایڈمن کسی بھی پیکیج کے بلز، آرڈر بکر، اور آئٹم لمٹس اور فیس میں حسب ضرورت اضافہ یا کمی کر سکتا ہے۔
            </div>
        </div>
        `;

        if (typeof Swal === 'undefined') {
            alert(`${mod.nameEn} is locked. Contact Super Admin to upgrade.`);
            return;
        }

        const res = await Swal.fire({
            html: modalHtml,
            width: '680px',
            showCancelButton: true,
            showDenyButton: true,
            confirmButtonText: '<i class="fab fa-whatsapp"></i> واٹس ایپ ڈویلپر (+923346800959)',
            confirmButtonColor: '#25D366',
            denyButtonText: '<i class="fas fa-paper-plane"></i> اپ گریڈ درخواست بھیجیں',
            denyButtonColor: '#0284c7',
            cancelButtonText: 'بند کریں (Close)',
            cancelButtonColor: '#64748b'
        });

        // 🟢 ACTION 1: WHATSAPP DEVELOPER (+923346800959)
        if (res.isConfirmed) {
            const agencyName = state.name;
            const message = encodeURIComponent(
                `السلام علیکم ڈویلپر صاحب!\n\n` +
                `میری ایجنسی: *${agencyName}*\n` +
                `اکاؤنٹ اسٹیٹس: *${state.isExpired ? 'Expired' : currentPkgName}*\n` +
                `ماڈیول یا پیکیج لمٹ اپ گریڈ درکار ہے: *${mod.nameEn} (${mod.nameUr})*\n\n` +
                `براہ کرم فیس اور پیکیج ایکٹیویشن کی معلومات فراہم فرمائیں۔ شکریہ!`
            );
            const developerPhone = '923346800959';
            window.open(`https://wa.me/${developerPhone}?text=${message}`, '_blank');
        }

        // 🔵 ACTION 2: SEND IN-APP UPGRADE REQUEST
        if (res.isDenied) {
            await submitUpgradeRequest(mod, state, agencyData, userProfile);
        }
    }

    // 6️⃣ SUBMIT UPGRADE REQUEST TO FIRESTORE (Synced 100% with Super Admin's Live Website Packages)
    async function submitUpgradeRequest(mod, state, agencyData, userProfile) {
        if (!hasCloudSyncedPackages) {
            try { await syncPackagesFromCloud(); } catch (_) {}
        } else {
            hydratePackagesFromCache();
        }

        const liveWebsitePackages = getPublicWebsitePackages({ excludeFree: true });
        if (liveWebsitePackages.length === 0) {
            await Swal.fire({
                icon: 'info',
                title: 'پیکیجز دستیاب نہیں',
                html: 'اس وقت ویب سائٹ پر کوئی پیڈ پیکیج لائیو نہیں ہے۔ براہِ کرم کسٹم پیکیج کے لیے سپر ایڈمن سے واٹس ایپ <b>+923346800959</b> پر رابطہ کریں۔'
            });
            return;
        }

        const optionsHtml = liveWebsitePackages.map(p => {
            const label = escapeHtml(p.name || p.nameEn || p.id);
            const feeTxt = Number(p.fee || 0).toLocaleString();
            return `<option value="${escapeHtml(p.id)}">${label} (Rs. ${feeTxt} / mo)</option>`;
        }).join('');

        const { value: reqData } = await Swal.fire({
            title: '📩 فیس ادائیگی یا اپ گریڈ درخواست',
            html: `
                <div style="text-align:left; font-size:13px;">
                    <label><b>مطلوبہ پیکیج منتخب کریں (Select Target Package):</b></label>
                    <select id="reqPkgSelect" class="swal2-input" style="margin-top:4px; margin-bottom:12px;">
                        ${optionsHtml}
                    </select>

                    <label><b>ادائیگی کی رسید یا Trx ID (Payment Reference / Note):</b></label>
                    <input type="text" id="reqTrxId" class="swal2-input" placeholder="e.g. JazzCash / EasyPaisa Trx ID یا نوٹ" style="margin-top:4px;">
                </div>
            `,
            showCancelButton: true,
            confirmButtonText: '✅ درخواست بھیجیں (Submit)',
            confirmButtonColor: '#10b981',
            preConfirm: () => {
                const pkgId = document.getElementById('reqPkgSelect').value;
                const chosenPkg = SAAS_PACKAGES[pkgId] || null;
                return {
                    packageId: pkgId,
                    packageName: (chosenPkg && (chosenPkg.name || chosenPkg.nameEn)) || pkgId,
                    trxId: (document.getElementById('reqTrxId').value || '').trim()
                };
            }
        });

        if (reqData) {
            Swal.fire({ title: 'درخواست بھیجی جا رہی ہے...', didOpen: () => Swal.showLoading() });
            try {
                if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
                    const db = firebase.firestore();
                    const agencyId = (agencyData && agencyData.id) || localStorage.getItem('eb_active_agencyId') || 'unknown';

                    await db.collection('upgradeRequests').add({
                        agencyId: agencyId,
                        agencyName: state.name,
                        userEmail: (userProfile && userProfile.email) || 'unknown',
                        currentTier: state.tier,
                        requestedPackageId: reqData.packageId,
                        requestedPackageName: reqData.packageName,
                        paymentNote: reqData.trxId,
                        requestedModule: mod.id,
                        status: 'pending',
                        createdAt: new Date().toISOString()
                    });

                    Swal.fire({
                        icon: 'success',
                        title: '🎉 درخواست کامیابی سے بھیج دی گئی!',
                        html: `سپر ایڈمن کو آپ کی اپ گریڈ درخواست (<b>${escapeHtml(reqData.packageName)}</b>) موصول ہو گئی ہے۔ جیسے ہی فیس تصدیق ہو گی، آپ کا پیکیج فوری طور پر ایکٹیو ہو جائے گا۔`
                    });
                } else {
                    Swal.fire('درخواست محفوظ ہو گئی!', 'سپر ایڈمن جلد رابطہ کرے گا۔', 'success');
                }
            } catch (e) {
                console.error('Submit request error:', e);
                Swal.fire('Error', 'درخواست بھیجنے میں مسئلہ: ' + e.message, 'error');
            }
        }
    }

    // 7️⃣ PAGE-LEVEL PAYWALL OVERLAY FOR DIRECT NAVIGATION
    function enforcePagePaywall(moduleId, containerSelector, agencyData, userRole, profile) {
        const access = checkModuleAccess(moduleId, agencyData, userRole, agencyData ? agencyData.permissions : null);
        if (access.allowed) return false; // Not locked, proceed normally

        const targetContainer = document.querySelector(containerSelector || '.panel-container, .dashboard-container, .vyapar-container, main, body');
        if (!targetContainer) return true;

        const mod = access.module;
        const state = evaluateAgency(agencyData);

        const isDark = document.documentElement.classList.contains('dark-theme') ||
                       document.documentElement.classList.contains('dark') ||
                       (localStorage.getItem('eb_theme_mode') || 'light') === 'dark';

        const overlay = document.createElement('div');
        overlay.id = 'ebPageLockOverlay';
        overlay.style.cssText = isDark
            ? `background: #1e293b; border: 2px solid #f59e0b; border-radius: 16px; padding: 35px 25px; max-width: 680px; margin: 30px auto; text-align: center; box-shadow: 0 12px 35px rgba(0,0,0,0.45); font-family: 'Segoe UI', Tahoma, sans-serif; color: #f8fafc;`
            : `background: #fff; border: 2px solid #f59e0b; border-radius: 16px; padding: 35px 25px; max-width: 680px; margin: 30px auto; text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,0.08); font-family: 'Segoe UI', Tahoma, sans-serif; color: #0f172a;`;

        overlay.innerHTML = `
            <div style="font-size: 55px; margin-bottom: 12px;">🔒</div>
            <h2 style="color: ${isDark ? '#ffffff' : '#0f172a'}; margin: 0 0 6px 0; font-size: 24px; font-weight: 900;">
                ${mod.nameEn} Locked
            </h2>
            <h4 style="color: ${isDark ? '#fbbf24' : '#d97706'}; margin: 0 0 12px 0; font-size: 16px;">
                ${access.lockReasonUr || 'یہ ماڈیول لاک ہے'}
            </h4>
            <p style="color: ${isDark ? '#cbd5e1' : '#64748b'}; font-size: 13.5px; line-height: 1.6; max-width: 520px; margin: 0 auto 20px;">
                اس ماڈیول (<b>${mod.nameUr}</b>) کو استعمال کرنے کے لیے آپ کا پیکیج فعال ہونا ضروری ہے۔ 
                اگر آپ کا پیکیج ختم ہو چکا ہے تو ماہانہ فیس ادا کر کے یا سپر ایڈمن سے رابطہ کر کے فوری ان لاک کروائیں۔
            </p>

            <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap; margin-bottom: 20px;">
                <button type="button" id="ebOverlayUpgradeBtn" style="background: #10b981; color: #fff; border: none; padding: 12px 22px; border-radius: 10px; font-weight: bold; cursor: pointer; font-size: 14px; display:inline-flex; align-items:center; gap:8px;">
                    <i class="fas fa-unlock"></i> View Packages &amp; Unlock
                </button>
                <a href="https://wa.me/923346800959?text=${encodeURIComponent(`Assalam-o-Alaikum! Please unlock ${mod.nameEn} for agency: ${state.name}`)}" target="_blank" style="background: #25D366; color: #fff; border: none; padding: 12px 20px; border-radius: 10px; font-weight: bold; cursor: pointer; font-size: 14px; display:inline-flex; align-items:center; gap:8px; text-decoration:none;">
                    <i class="fab fa-whatsapp"></i> WhatsApp (+923346800959)
                </a>
                <button type="button" onclick="window.location.href='dashboard.html'" style="background: ${isDark ? '#334155' : '#0f172a'}; color: #fff; border: 1px solid ${isDark ? '#475569' : '#0f172a'}; padding: 12px 20px; border-radius: 10px; font-weight: bold; cursor: pointer; font-size: 14px; display:inline-flex; align-items:center; gap:8px;">
                    <i class="fas fa-home"></i> Dashboard
                </button>
            </div>

            <div class="eb-lock-footer-box" style="background: ${isDark ? '#0f172a' : '#f8fafc'}; border: 1px solid ${isDark ? '#334155' : '#e2e8f0'}; border-radius: 10px; padding: 12px; font-size: 12px; color: ${isDark ? '#cbd5e1' : '#64748b'}; max-width: 480px; margin: 0 auto;">
                Agency: <b style="color:${isDark ? '#ffffff' : '#0f172a'};">${state.name}</b> &nbsp;|&nbsp; Current Status: <b style="color:${state.isExpired ? '#ef4444' : '#38bdf8'};">${state.isExpired ? 'EXPIRED' : state.tier.toUpperCase()}</b>
                &nbsp;|&nbsp; Developer: <b style="color:#16a34a;">+923346800959</b>
            </div>
        `;

        targetContainer.innerHTML = '';
        targetContainer.appendChild(overlay);

        document.getElementById('ebOverlayUpgradeBtn').addEventListener('click', () => {
            showUpgradeModal(moduleId, agencyData, profile);
        });

        return true;
    }

    // 8️⃣ EXPOSE GLOBALLY
    window.SaaSModules = {
        MODULES,
        SAAS_PACKAGES,
        GLOBAL_FEATURE_FLAGS_CACHE_KEY,
        isGlobalGpsEnabled,
        setGlobalGpsEnabledCache,
        isGlobalAiBotLiveApiEnabled,
        getGlobalAiBotEngineMode,
        setGlobalAiBotModeCache,
        getPublicWebsitePackages,
        evaluateAgency,
        checkModuleAccess,
        getPackageAllowedModules,
        showUpgradeModal,
        submitUpgradeRequest,
        enforcePagePaywall,
        syncPackagesFromCloud
    };
})();
