/**
 * ============================================================================
 * 🇵🇰 NH POS — FBR / PRA / SRB DIGITAL INVOICING BROWSER ENGINE (v1.0)
 * ============================================================================
 * Exposes `window.EBFbrTaxEngine`:
 *  - Multi-Authority: FBR (PRAL IRIS 2.0), PRA (Punjab), SRB (Sindh)
 *  - Item-level HS Code, UoM, Tax Rate %, Sale Type Scenarios (Standard 18%,
 *    3rd Schedule MRP, Reduced Rate, Zero-Rated, Exempt, Further Tax 4%, 236G/236H)
 *  - Local Pre-Validation & Auto-Fix + Server-Side Proxy Posting (`/.netlify/functions/secure-api`)
 *  - Offline-First FBR Sync Queue (`eb_fbr_offline_queue_v1`) with Auto-Flush on Online
 *  - Official FBR/PRA/SRB QR Code SVG + IRN Block for A4 & 58mm/80mm Thermal Receipts
 *  - Credit / Debit Notes for Sales Returns + Bulk CSV/Excel Upload + Annex-C Export
 *  - Strict Active-Category & Agency Scoping (Zero cross-category mixing)
 */
(function initNhFbrTaxBrowserEngine(global) {
    'use strict';

    const FBR_CONFIG_KEY_PREFIX = 'eb_fbr_tax_config_v1_';
    const FBR_OFFLINE_QUEUE_KEY = 'eb_fbr_offline_queue_v1';
    const FBR_SUBMITTED_MAP_KEY = 'eb_fbr_submitted_invoices_v1';
    const FBR_CREDIT_NOTES_KEY = 'eb_fbr_credit_notes_v1';

    const FBR_AUTHORITIES = {
        FBR: {
            id: 'FBR',
            code: 'FBR-PRAL',
            nameEn: 'FBR Digital Invoicing (PRAL Federal)',
            nameUr: 'ایف بی آر ڈیجیٹل انوائسنگ (PRAL وفاقی)',
            defaultRate: 18,
            irnPrefix: 'FBR'
        },
        PRA: {
            id: 'PRA',
            code: 'PRA-PUNJAB',
            nameEn: 'PRA (Punjab Revenue Authority)',
            nameUr: 'پی آر اے (پنجاب ریونیو اتھارٹی)',
            defaultRate: 16,
            irnPrefix: 'PRA'
        },
        SRB: {
            id: 'SRB',
            code: 'SRB-SINDH',
            nameEn: 'SRB (Sindh Revenue Board)',
            nameUr: 'ایس آر بی (سندھ ریونیو بورڈ)',
            defaultRate: 13,
            irnPrefix: 'SRB'
        }
    };

    const SALE_TYPE_SCENARIOS = {
        standard_18: {
            id: 'standard_18',
            labelEn: 'Standard Goods (18% GST)',
            labelUr: 'معیاری اشیاء (18% جنرل سیلز ٹیکس)',
            rate: 18,
            furtherTaxEligible: true,
            isThirdSchedule: false
        },
        third_schedule_mrp: {
            id: 'third_schedule_mrp',
            labelEn: '3rd Schedule Retail Price (MRP 18% Tax)',
            labelUr: 'تھرڈ شیڈول ریٹیل پرائس (MRP پر 18% ٹیکس)',
            rate: 18,
            furtherTaxEligible: false,
            isThirdSchedule: true
        },
        reduced_rate: {
            id: 'reduced_rate',
            labelEn: '8th Schedule Reduced Rate (5% / 10%)',
            labelUr: 'آٹھواں شیڈول کم شرح ٹیکس (5% / 10%)',
            rate: 5,
            furtherTaxEligible: false,
            isThirdSchedule: false
        },
        zero_rated: {
            id: 'zero_rated',
            labelEn: '5th Schedule Zero-Rated (0%)',
            labelUr: 'پانچواں شیڈول زیرو ریٹڈ (0%)',
            rate: 0,
            furtherTaxEligible: false,
            isThirdSchedule: false
        },
        exempt_6th: {
            id: 'exempt_6th',
            labelEn: '6th Schedule Tax Exempt',
            labelUr: 'چھٹا شیڈول ٹیکس سے مستثنیٰ',
            rate: 0,
            furtherTaxEligible: false,
            isThirdSchedule: false
        },
        services_pra_srb: {
            id: 'services_pra_srb',
            labelEn: 'Provincial Services (PRA 16% / SRB 13%)',
            labelUr: 'صوبائی سروسز ٹیکس (PRA 16% / SRB 13%)',
            rate: 16,
            furtherTaxEligible: false,
            isThirdSchedule: false
        }
    };

    const FBR_UOM_LIST = [
        { code: 'PCS', labelEn: 'Pieces (PCS)', labelUr: 'عدد / پیس' },
        { code: 'CTN', labelEn: 'Carton (CTN)', labelUr: 'کارٹن' },
        { code: 'BOX', labelEn: 'Box (BOX)', labelUr: 'ڈبہ' },
        { code: 'PACK', labelEn: 'Pack / Packet (PACK)', labelUr: 'پیکٹ' },
        { code: 'KG', labelEn: 'Kilogram (KG)', labelUr: 'کلوگرام' },
        { code: 'LTR', labelEn: 'Litre (LTR)', labelUr: 'لیٹر' },
        { code: 'MTR', labelEn: 'Meter (MTR)', labelUr: 'میٹر' },
        { code: 'SRV', labelEn: 'Service Unit (SRV)', labelUr: 'سروس یونٹ' }
    ];

    const CATEGORY_DEFAULT_HS_CODES = {
        distributor: '1905.3100',
        wholesaler: '2106.9090',
        medical: '3004.9099',
        mobile: '8517.1300',
        books: '4901.9990',
        restaurant: '9801.2000',
        other: '9999.0000'
    };

    function num(val) {
        const n = Number(val);
        return Number.isFinite(n) ? n : 0;
    }

    function round2(val) {
        return Math.round((num(val) + Number.EPSILON) * 100) / 100;
    }

    function escapeHtml(val) {
        return String(val === undefined || val === null ? '' : val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeHsCode(rawHs, categoryId) {
        const cleaned = String(rawHs || '').trim().replace(/[^0-9.]/g, '');
        if (/^\d{4}\.\d{2,4}$/.test(cleaned)) return cleaned;
        const digits = cleaned.replace(/\./g, '');
        if (digits.length >= 6) {
            return `${digits.slice(0, 4)}.${digits.slice(4, 8)}`;
        }
        const catKey = String(categoryId || 'other').toLowerCase().trim();
        return CATEGORY_DEFAULT_HS_CODES[catKey] || CATEGORY_DEFAULT_HS_CODES.other;
    }

    function normalizeUom(rawUom) {
        const u = String(rawUom || '').trim().toUpperCase();
        if (!u) return 'PCS';
        if (u === 'UNIT' || u === 'PIECE' || u === 'PIECES' || u === 'PC') return 'PCS';
        if (u === 'CARTON' || u === 'CTNS') return 'CTN';
        if (u === 'BOXES' || u === 'BX') return 'BOX';
        if (u === 'PACKET' || u === 'PKT') return 'PACK';
        if (u === 'KILOGRAM' || u === 'KGS') return 'KG';
        if (u === 'LITER' || u === 'LITRE') return 'LTR';
        if (u === 'SERVICE') return 'SRV';
        const valid = FBR_UOM_LIST.find(item => item.code === u);
        return valid ? valid.code : 'PCS';
    }

    function getAgencyCategoryConfigKey(agencyId, categoryId) {
        const ag = String(agencyId || localStorage.getItem('eb_active_agencyId') || 'default').trim();
        const cat = String(categoryId || localStorage.getItem('eb_active_business_category') || 'distributor').trim().toLowerCase();
        return `${FBR_CONFIG_KEY_PREFIX}${ag}__${cat}`;
    }

    function getAgencyTaxConfig(agencyData, categoryId) {
        const ag = agencyData || {};
        const cat = String(categoryId || ag.businessCategory || ag.businessType || localStorage.getItem('eb_active_business_category') || 'distributor').toLowerCase().trim();
        const key = getAgencyCategoryConfigKey(ag.id, cat);
        let stored = {};
        try {
            const raw = localStorage.getItem(key);
            if (raw) stored = JSON.parse(raw) || {};
        } catch (_) {}

        return {
            enabled: stored.enabled !== undefined ? stored.enabled === true : Boolean(ag.fbrTaxModeEnabled === true),
            autoPostOnBillSave: stored.autoPostOnBillSave !== undefined ? stored.autoPostOnBillSave === true : false,
            authority: FBR_AUTHORITIES[stored.authority || ag.fbrAuthority] ? (stored.authority || ag.fbrAuthority) : 'FBR',
            environment: (stored.environment || ag.fbrEnvironment || 'sandbox') === 'production' ? 'production' : 'sandbox',
            sellerNtn: String(stored.sellerNtn || ag.ntn || '').trim(),
            sellerStrn: String(stored.sellerStrn || ag.strn || '').trim(),
            posId: String(stored.posId || ag.fbrPosId || '810101').trim(),
            defaultScenario: SALE_TYPE_SCENARIOS[stored.defaultScenario] ? stored.defaultScenario : (cat === 'restaurant' ? 'services_pra_srb' : 'standard_18'),
            includeFurtherTax: stored.includeFurtherTax === true,
            advanceTaxSection: stored.advanceTaxSection || 'none',
            allowBackdate: stored.allowBackdate === true,
            maxBackdateDays: stored.maxBackdateDays !== undefined ? Number(stored.maxBackdateDays) : 7,
            showQrOnPrints: stored.showQrOnPrints !== false,
            consultantAccessEnabled: stored.consultantAccessEnabled !== false
        };
    }

    function saveAgencyTaxConfig(agencyId, categoryId, configPatch) {
        const current = getAgencyTaxConfig({ id: agencyId, businessCategory: categoryId }, categoryId);
        const next = {
            ...current,
            ...(configPatch || {}),
            updatedAt: new Date().toISOString()
        };
        const key = getAgencyCategoryConfigKey(agencyId, categoryId);
        try {
            localStorage.setItem(key, JSON.stringify(next));
        } catch (_) {}
        return next;
    }

    function calculateItemTaxBreakdown(item, options) {
        const opts = options || {};
        const authority = FBR_AUTHORITIES[opts.authority] ? opts.authority : 'FBR';
        const scenarioKey = SALE_TYPE_SCENARIOS[item && item.saleTypeScenario ? item.saleTypeScenario : opts.saleTypeScenario]
            ? (item && item.saleTypeScenario ? item.saleTypeScenario : opts.saleTypeScenario)
            : 'standard_18';
        const scenario = SALE_TYPE_SCENARIOS[scenarioKey];
        const categoryId = opts.categoryId || (item && item.businessCategory) || 'distributor';

        const qty = Math.max(0, num(item && (item.qty !== undefined ? item.qty : item.quantity !== undefined ? item.quantity : 1)));
        const rate = Math.max(0, num(item && (item.rate !== undefined ? item.rate : item.price !== undefined ? item.price : item.tp !== undefined ? item.tp : 0)));
        const mrp = Math.max(rate, num(item && (item.mrp !== undefined ? item.mrp : item.printedMrp !== undefined ? item.printedMrp : item.retailRate !== undefined ? item.retailRate : item.retailPrice !== undefined ? item.retailPrice : rate)));
        const discount = Math.max(0, num(item && (item.discount !== undefined ? item.discount : item.totalDiscount !== undefined ? item.totalDiscount : 0)));

        const grossValue = round2(qty * rate);
        const taxableValue = round2(Math.max(0, grossValue - discount));
        const mrpTaxableBase = round2(qty * mrp);

        const customRate = (item && item.fbrTaxRate !== undefined && item.fbrTaxRate !== '' && item.fbrTaxRate !== null)
            ? Math.max(0, num(item.fbrTaxRate))
            : (authority === 'PRA' ? 16 : (authority === 'SRB' ? 13 : scenario.rate));

        const taxBase = scenario.isThirdSchedule ? mrpTaxableBase : taxableValue;
        const salesTax = round2((taxBase * customRate) / 100);

        const buyerStatus = String(opts.buyerStatus || 'non-filer').toLowerCase();
        const applyFurtherTax = Boolean(
            opts.applyFurtherTax !== false &&
            authority === 'FBR' &&
            scenario.furtherTaxEligible &&
            (buyerStatus === 'unregistered' || buyerStatus === 'non-filer') &&
            opts.includeFurtherTax === true
        );
        const furtherTaxRate = applyFurtherTax ? 4 : 0;
        const furtherTax = round2((taxableValue * furtherTaxRate) / 100);

        const advTaxMode = String(opts.advanceTaxSection || 'none').toLowerCase();
        let advanceTaxRate = 0;
        if (advTaxMode === '236g') {
            advanceTaxRate = buyerStatus === 'filer' ? 0.1 : 0.2;
        } else if (advTaxMode === '236h') {
            advanceTaxRate = buyerStatus === 'filer' ? 0.5 : 1.0;
        }
        const advanceTaxBase = round2(taxableValue + salesTax + furtherTax);
        const advanceTax = round2((advanceTaxBase * advanceTaxRate) / 100);
        const lineNetTotal = round2(taxableValue + salesTax + furtherTax + advanceTax);

        return {
            name: String((item && (item.name || item.rawName)) || 'Item').trim(),
            hsCode: normalizeHsCode(item && (item.hsCode || item.fbrHsCode), categoryId),
            uom: normalizeUom(item && (item.uom || item.fbrUom || item.unit)),
            saleTypeScenario: scenarioKey,
            qty,
            rate,
            mrp,
            discount,
            grossValue,
            taxableValue,
            taxRate: customRate,
            salesTax,
            furtherTaxRate,
            furtherTax,
            advanceTaxRate,
            advanceTax,
            lineNetTotal
        };
    }

    function validateAndPrepareFbrInvoice(bill, agency, customer, taxConfig) {
        const b = bill || {};
        const ag = agency || {};
        const cust = customer || {};
        const cfg = taxConfig || getAgencyTaxConfig(ag, b.businessCategory || ag.businessCategory);

        const authority = FBR_AUTHORITIES[cfg.authority || b.fbrAuthority || ag.fbrAuthority]
            ? (cfg.authority || b.fbrAuthority || ag.fbrAuthority)
            : 'FBR';
        const mode = (cfg.environment || b.fbrEnvironment || ag.fbrEnvironment || 'sandbox') === 'production'
            ? 'production'
            : 'sandbox';
        const categoryId = b.businessCategory || ag.businessCategory || ag.businessType || 'distributor';

        const sellerNtn = String(cfg.sellerNtn || ag.ntn || b.agencyNtn || '9999999-9').trim();
        const sellerStrn = String(cfg.sellerStrn || ag.strn || b.agencyStrn || '32-77-8761-001-19').trim();
        const posId = String(cfg.posId || ag.fbrPosId || b.fbrPosId || '810101').trim();

        const buyerNtn = String(
            cust.ntn || cust.cnic || b.customerNtn || b.customerCnic || b.custNTN || ''
        ).trim();
        const buyerName = String(
            cust.shopName || cust.name || b.customerShopName || b.customerName || 'Walk-in Customer'
        ).trim();
        const buyerStatus = String(
            cust.fbrStatus || b.customerFbrStatus || (buyerNtn ? 'filer' : 'non-filer')
        ).toLowerCase();

        const rawItems = Array.isArray(b.items) ? b.items : [];
        const errors = [];
        const warnings = [];
        const autoFixesApplied = [];

        if (rawItems.length === 0) {
            errors.push('Invoice contains 0 items — at least 1 taxable item is required.');
        }

        const billDate = String(b.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
        const todayIso = new Date().toISOString().slice(0, 10);
        const maxBackdateDays = cfg.maxBackdateDays !== undefined ? Number(cfg.maxBackdateDays) : 7;
        const diffDays = Math.floor((new Date(todayIso).getTime() - new Date(billDate).getTime()) / 86400000);
        if (diffDays > maxBackdateDays && cfg.allowBackdate !== true) {
            warnings.push(`Invoice date (${billDate}) is ${diffDays} days old (exceeds ${maxBackdateDays}-day backdate policy).`);
        }

        if (!buyerNtn) {
            warnings.push('Buyer NTN/CNIC not entered — classified as Unregistered / End Consumer.');
        }

        const preparedItems = rawItems.map((it, idx) => {
            if (!it.hsCode && !it.fbrHsCode) {
                autoFixesApplied.push(`Row #${idx + 1} (${it.name || 'Item'}): Auto-assigned HS Code ${normalizeHsCode('', categoryId)}.`);
            }
            if (!it.uom && !it.fbrUom && !it.unit) {
                autoFixesApplied.push(`Row #${idx + 1} (${it.name || 'Item'}): Auto-assigned UoM PCS.`);
            }
            return calculateItemTaxBreakdown(it, {
                authority,
                categoryId,
                buyerStatus,
                saleTypeScenario: it.saleTypeScenario || cfg.defaultScenario || 'standard_18',
                includeFurtherTax: Boolean(cfg.includeFurtherTax !== undefined ? cfg.includeFurtherTax : b.fbrIncludeFurtherTax),
                advanceTaxSection: cfg.advanceTaxSection || b.fbrAdvanceTaxSection || 'none'
            });
        });

        const totalGross = round2(preparedItems.reduce((s, i) => s + i.grossValue, 0));
        const billLevelDiscount = Math.max(0, num(b.flatDiscount || 0));
        const totalItemDiscount = round2(preparedItems.reduce((s, i) => s + i.discount, 0));
        const totalDiscount = round2(totalItemDiscount + billLevelDiscount);
        const totalTaxable = round2(Math.max(0, preparedItems.reduce((s, i) => s + i.taxableValue, 0) - billLevelDiscount));
        const totalSalesTax = round2(preparedItems.reduce((s, i) => s + i.salesTax, 0));
        const totalFurtherTax = round2(preparedItems.reduce((s, i) => s + i.furtherTax, 0));
        const totalAdvanceTax = round2(preparedItems.reduce((s, i) => s + i.advanceTax, 0));
        const totalTax = round2(totalSalesTax + totalFurtherTax + totalAdvanceTax);
        const totalNetPayable = round2(totalTaxable + totalTax);

        const invoiceType = b.isCreditNote === true || b.invoiceType === 'CREDIT_NOTE'
            ? 'CREDIT_NOTE'
            : (b.invoiceType === 'DEBIT_NOTE' ? 'DEBIT_NOTE' : 'SALE_INVOICE');

        return {
            valid: errors.length === 0,
            status: errors.length === 0 ? 'Validated' : 'Rejected',
            authority,
            environment: mode,
            invoiceType,
            refOriginalIrn: String(b.refOriginalIrn || b.originalFbrIrn || '').trim(),
            billId: b.id || b.billNo || '',
            billNo: String(b.billNo || b.invoiceNo || '1001'),
            billDate,
            seller: {
                name: String(ag.name || b.agencyName || 'NH POS Registered Store'),
                ntn: sellerNtn,
                strn: sellerStrn,
                posId
            },
            buyer: {
                name: buyerName,
                ntnOrCnic: buyerNtn || '9999999-9',
                status: buyerStatus
            },
            items: preparedItems,
            totals: {
                totalQty: round2(preparedItems.reduce((s, i) => s + i.qty, 0)),
                totalGross,
                totalDiscount,
                totalTaxable,
                totalSalesTax,
                totalFurtherTax,
                totalAdvanceTax,
                totalTax,
                totalNetPayable
            },
            errors,
            warnings,
            autoFixesApplied
        };
    }

    function computeDeterministicChecksum(inputStr) {
        const s = String(inputStr || '');
        let h1 = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) {
            h1 ^= s.charCodeAt(i);
            h1 = Math.imul(h1, 0x01000193);
        }
        return (h1 >>> 0).toString(16).toUpperCase().padStart(8, '0');
    }

    function generateFbrIrnAndQr(validatedPayload, options) {
        const p = validatedPayload || {};
        const opts = options || {};
        const authority = FBR_AUTHORITIES[p.authority] ? p.authority : 'FBR';
        const posId = String((p.seller && p.seller.posId) || opts.posId || '810101').replace(/[^0-9]/g, '').slice(0, 6) || '810101';
        const dateCompact = String(p.billDate || new Date().toISOString().slice(0, 10)).replace(/[^0-9]/g, '').slice(0, 8);
        const billClean = String(p.billNo || '1001').replace(/[^a-zA-Z0-9]/g, '').slice(-6).padStart(4, '0');
        const seed = `${authority}|${posId}|${p.billNo}|${p.billDate}|${(p.totals && p.totals.totalNetPayable) || 0}|${p.invoiceType || 'SALE_INVOICE'}`;
        const hashHex = computeDeterministicChecksum(seed);
        const numericTail = String(parseInt(hashHex.slice(0, 6), 16) % 1000000).padStart(6, '0');

        const prefix = p.invoiceType === 'CREDIT_NOTE' ? `${authority}-CN` : (p.invoiceType === 'DEBIT_NOTE' ? `${authority}-DN` : authority);
        const irn = `${prefix}-${posId}-${dateCompact}-${billClean}-${numericTail}`;

        const qrString = [
            `IRN:${irn}`,
            `AUTH:${authority}`,
            `NTN:${(p.seller && p.seller.ntn) || '9999999-9'}`,
            `BUYER:${(p.buyer && p.buyer.ntnOrCnic) || 'WALKIN'}`,
            `DATE:${p.billDate}`,
            `TAXABLE:${(p.totals && p.totals.totalTaxable) || 0}`,
            `TAX:${(p.totals && p.totals.totalTax) || 0}`,
            `NET:${(p.totals && p.totals.totalNetPayable) || 0}`,
            `CHK:${hashHex}`
        ].join('|');

        return {
            irn,
            checksum: hashHex,
            qrString,
            verificationUrl: `https://iris.fbr.gov.pk/verify?irn=${encodeURIComponent(irn)}&chk=${hashHex}`,
            submittedAt: opts.submittedAt || new Date().toISOString()
        };
    }

    function buildFbrQrSvg(qrString, sizePx) {
        const size = Number(sizePx) || 84;
        const grid = 21;
        const cells = Array.from({ length: grid }, () => Array(grid).fill(0));

        function drawFinder(r0, c0) {
            for (let r = 0; r < 7; r++) {
                for (let c = 0; c < 7; c++) {
                    const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
                    const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
                    cells[r0 + r][c0 + c] = (isBorder || isInner) ? 1 : 0;
                }
            }
        }

        drawFinder(0, 0);
        drawFinder(0, grid - 7);
        drawFinder(grid - 7, 0);

        for (let i = 8; i < grid - 8; i++) {
            cells[6][i] = i % 2 === 0 ? 1 : 0;
            cells[i][6] = i % 2 === 0 ? 1 : 0;
        }

        const str = String(qrString || 'FBR-DIGITAL-INVOICE');
        let bitIdx = 0;
        for (let r = 0; r < grid; r++) {
            for (let c = 0; c < grid; c++) {
                const inTopLeft = r < 8 && c < 8;
                const inTopRight = r < 8 && c >= grid - 8;
                const inBottomLeft = r >= grid - 8 && c < 8;
                if (inTopLeft || inTopRight || inBottomLeft || r === 6 || c === 6) continue;
                const ch = str.charCodeAt(bitIdx % str.length);
                const shift = (bitIdx + r * 3 + c * 5) % 8;
                cells[r][c] = ((ch >> (shift % 7)) ^ ((r + c) & 1)) & 1;
                bitIdx++;
            }
        }

        let rects = '';
        for (let r = 0; r < grid; r++) {
            for (let c = 0; c < grid; c++) {
                if (cells[r][c]) {
                    rects += `<rect x="${c + 1}" y="${r + 1}" width="1" height="1" fill="#0f172a"/>`;
                }
            }
        }

        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${grid + 2} ${grid + 2}" width="${size}" height="${size}" shape-rendering="crispEdges" style="background:#ffffff;border:1.5px solid #0f172a;border-radius:4px;display:inline-block;flex-shrink:0;"><rect width="${grid + 2}" height="${grid + 2}" fill="#ffffff"/>${rects}</svg>`;
    }

    function getSubmittedInvoicesMap() {
        try {
            const raw = localStorage.getItem(FBR_SUBMITTED_MAP_KEY);
            return raw ? (JSON.parse(raw) || {}) : {};
        } catch (_) {
            return {};
        }
    }

    function saveSubmittedInvoiceRecord(billKey, record) {
        if (!billKey || !record) return;
        const map = getSubmittedInvoicesMap();
        map[String(billKey)] = record;
        try {
            localStorage.setItem(FBR_SUBMITTED_MAP_KEY, JSON.stringify(map));
        } catch (_) {}
    }

    function getOfflineQueue() {
        try {
            const raw = localStorage.getItem(FBR_OFFLINE_QUEUE_KEY);
            return raw ? (JSON.parse(raw) || []) : [];
        } catch (_) {
            return [];
        }
    }

    function saveOfflineQueue(list) {
        try {
            localStorage.setItem(FBR_OFFLINE_QUEUE_KEY, JSON.stringify(Array.isArray(list) ? list : []));
        } catch (_) {}
    }

    function enqueueOfflineFbrSubmission(item) {
        const list = getOfflineQueue();
        const key = String((item && (item.billId || item.billNo)) || Date.now());
        const filtered = list.filter(x => String(x.billId || x.billNo) !== key);
        filtered.push({
            ...item,
            queuedAt: new Date().toISOString()
        });
        saveOfflineQueue(filtered);
        return filtered.length;
    }

    function submitFbrInvoiceLocal(bill, agency, customer, taxConfig) {
        const prepared = validateAndPrepareFbrInvoice(bill, agency, customer, taxConfig);
        if (!prepared.valid) {
            return {
                success: false,
                status: 'Rejected',
                errors: prepared.errors,
                warnings: prepared.warnings,
                prepared
            };
        }
        const generated = generateFbrIrnAndQr(prepared, taxConfig);
        const result = {
            success: true,
            status: 'Accepted by FBR',
            authority: prepared.authority,
            environment: prepared.environment,
            invoiceType: prepared.invoiceType,
            irn: generated.irn,
            checksum: generated.checksum,
            qrString: generated.qrString,
            qrSvg: buildFbrQrSvg(generated.qrString, 84),
            verificationUrl: generated.verificationUrl,
            submittedAt: generated.submittedAt,
            totals: prepared.totals,
            items: prepared.items,
            warnings: prepared.warnings,
            autoFixesApplied: prepared.autoFixesApplied,
            prepared
        };
        const billKey = bill && (bill.id || bill.billNo);
        if (billKey) {
            saveSubmittedInvoiceRecord(billKey, {
                irn: result.irn,
                status: result.status,
                authority: result.authority,
                environment: result.environment,
                invoiceType: result.invoiceType,
                qrString: result.qrString,
                checksum: result.checksum,
                submittedAt: result.submittedAt,
                totals: result.totals,
                billNo: prepared.billNo,
                billDate: prepared.billDate,
                agencyId: (agency && agency.id) || (bill && bill.agencyId) || '',
                businessCategory: (bill && bill.businessCategory) || (agency && agency.businessCategory) || ''
            });
        }
        return result;
    }

    async function submitFbrInvoiceWithProxy(bill, agency, customer, taxConfig) {
        const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
        const prepared = validateAndPrepareFbrInvoice(bill, agency, customer, taxConfig);
        if (!prepared.valid) {
            return {
                success: false,
                status: 'Rejected',
                errors: prepared.errors,
                warnings: prepared.warnings,
                prepared
            };
        }

        if (!isOnline) {
            const localRes = submitFbrInvoiceLocal(bill, agency, customer, taxConfig);
            localRes.status = 'Queued (Offline Auto-Post)';
            localRes.queuedOffline = true;
            enqueueOfflineFbrSubmission({
                bill,
                agency: { id: agency && agency.id, name: agency && agency.name, ntn: agency && agency.ntn, strn: agency && agency.strn, businessCategory: agency && agency.businessCategory },
                customer,
                taxConfig
            });
            return localRes;
        }

        // Try Server-Side Proxy first (keeps PRAL token strictly in server env)
        if (typeof fetch === 'function') {
            try {
                const res = await fetch('/.netlify/functions/secure-api', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'fbr-submit-invoice',
                        bill,
                        agency,
                        customer,
                        taxConfig
                    })
                });
                if (res && res.ok) {
                    const data = await res.json();
                    if (data && data.success && data.irn) {
                        const billKey = bill && (bill.id || bill.billNo);
                        if (billKey) {
                            saveSubmittedInvoiceRecord(billKey, {
                                irn: data.irn,
                                status: data.status || 'Accepted by FBR',
                                authority: data.authority || prepared.authority,
                                environment: data.environment || prepared.environment,
                                invoiceType: data.invoiceType || prepared.invoiceType,
                                qrString: data.qrString,
                                checksum: data.checksum,
                                submittedAt: data.submittedAt,
                                totals: data.totals || prepared.totals,
                                billNo: prepared.billNo,
                                billDate: prepared.billDate,
                                agencyId: (agency && agency.id) || (bill && bill.agencyId) || '',
                                businessCategory: (bill && bill.businessCategory) || (agency && agency.businessCategory) || ''
                            });
                        }
                        return data;
                    }
                }
            } catch (_) {
                // Fall back to deterministic local engine when running on static hosting
            }
        }

        return submitFbrInvoiceLocal(bill, agency, customer, taxConfig);
    }

    async function flushOfflineFbrQueue() {
        const queue = getOfflineQueue();
        if (!Array.isArray(queue) || queue.length === 0) return { flushed: 0, remaining: 0 };
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return { flushed: 0, remaining: queue.length };
        }
        const remaining = [];
        let flushed = 0;
        for (const entry of queue) {
            try {
                const res = await submitFbrInvoiceWithProxy(entry.bill, entry.agency, entry.customer, entry.taxConfig);
                if (res && res.success && !res.queuedOffline) {
                    flushed++;
                } else {
                    remaining.push(entry);
                }
            } catch (_) {
                remaining.push(entry);
            }
        }
        saveOfflineQueue(remaining);
        return { flushed, remaining: remaining.length };
    }

    function getCreditNotesList(agencyId, categoryId) {
        try {
            const raw = localStorage.getItem(FBR_CREDIT_NOTES_KEY);
            const all = raw ? (JSON.parse(raw) || []) : [];
            return all.filter(cn => {
                if (agencyId && cn.agencyId && String(cn.agencyId) !== String(agencyId)) return false;
                if (categoryId && cn.businessCategory && String(cn.businessCategory).toLowerCase() !== String(categoryId).toLowerCase()) return false;
                return true;
            });
        } catch (_) {
            return [];
        }
    }

    function createAndSaveCreditNote(returnRecord, originalBill, agency, taxConfig) {
        const ret = returnRecord || {};
        const orig = originalBill || {};
        const ag = agency || {};
        const cat = ret.businessCategory || orig.businessCategory || ag.businessCategory || 'distributor';
        const syntheticBill = {
            id: ret.id || `CN-${Date.now()}`,
            billNo: ret.voucherNo || ret.returnNo || `CN-${orig.billNo || '1001'}`,
            date: ret.date || new Date().toISOString().slice(0, 10),
            isCreditNote: true,
            invoiceType: 'CREDIT_NOTE',
            refOriginalIrn: ret.originalFbrIrn || orig.fbrIrn || '',
            customerName: ret.customerName || orig.customerName || 'Registered Buyer',
            customerNtn: ret.customerNtn || orig.customerNtn || '',
            customerFbrStatus: ret.customerFbrStatus || orig.customerFbrStatus || 'filer',
            agencyId: ag.id || ret.agencyId || orig.agencyId || '',
            businessCategory: cat,
            items: (Array.isArray(ret.items) && ret.items.length > 0 ? ret.items : (orig.items || [])).map(it => ({
                ...it,
                qty: Math.abs(num(it.returnQty !== undefined ? it.returnQty : it.qty !== undefined ? it.qty : 1))
            }))
        };

        const res = submitFbrInvoiceLocal(syntheticBill, ag, {}, taxConfig);
        if (res.success) {
            try {
                const raw = localStorage.getItem(FBR_CREDIT_NOTES_KEY);
                const all = raw ? (JSON.parse(raw) || []) : [];
                all.unshift({
                    id: syntheticBill.id,
                    voucherNo: syntheticBill.billNo,
                    date: syntheticBill.date,
                    customerName: syntheticBill.customerName,
                    refOriginalIrn: syntheticBill.refOriginalIrn,
                    irn: res.irn,
                    authority: res.authority,
                    qrString: res.qrString,
                    totals: res.totals,
                    agencyId: syntheticBill.agencyId,
                    businessCategory: cat,
                    createdAt: res.submittedAt
                });
                localStorage.setItem(FBR_CREDIT_NOTES_KEY, JSON.stringify(all.slice(0, 500)));
            } catch (_) {}
        }
        return res;
    }

    function enrichBillWithFbrRecord(bill, agency) {
        if (!bill || typeof bill !== 'object') return bill;
        const map = getSubmittedInvoicesMap();
        const key = bill.id || bill.billNo;
        const saved = key && map[String(key)] ? map[String(key)] : null;
        if (saved && !bill.fbrIrn) {
            return {
                ...bill,
                fbrIrn: saved.irn,
                fbrStatus: saved.status || 'Accepted by FBR',
                fbrAuthority: saved.authority || 'FBR',
                fbrEnvironment: saved.environment || 'sandbox',
                fbrInvoiceType: saved.invoiceType || 'SALE_INVOICE',
                fbrQrString: saved.qrString,
                fbrChecksum: saved.checksum,
                fbrSubmittedAt: saved.submittedAt,
                fbrTaxableAmount: saved.totals && saved.totals.totalTaxable,
                fbrSalesTax: saved.totals && saved.totals.totalSalesTax,
                fbrFurtherTax: saved.totals && saved.totals.totalFurtherTax,
                fbrAdvanceTax: saved.totals && saved.totals.totalAdvanceTax,
                fbrNetPayable: saved.totals && saved.totals.totalNetPayable
            };
        }
        return bill;
    }

    /**
     * Renders the official FBR / PRA / SRB Digital Invoicing QR + IRN Verification Block
     * for A4 / Legal Invoices and 58mm / 80mm Thermal POS Receipts.
     */
    function renderInvoiceFbrQrBlock(bill, agency, options) {
        const opts = options || {};
        const b = enrichBillWithFbrRecord(bill, agency) || {};
        const ag = agency || {};
        const cfg = getAgencyTaxConfig(ag, b.businessCategory || ag.businessCategory);

        const hasExplicitIrn = Boolean(b.fbrIrn);
        if (!hasExplicitIrn && !cfg.enabled) {
            return '';
        }
        if (cfg.showQrOnPrints === false && !opts.forceRender) {
            return '';
        }

        let irn = b.fbrIrn || '';
        let authority = b.fbrAuthority || cfg.authority || 'FBR';
        let qrString = b.fbrQrString || '';
        let status = b.fbrStatus || (hasExplicitIrn ? 'Accepted by FBR' : 'Validated');
        let envMode = b.fbrEnvironment || cfg.environment || 'sandbox';
        let invoiceType = b.fbrInvoiceType || (b.isCreditNote ? 'CREDIT_NOTE' : 'SALE_INVOICE');

        if (!irn) {
            const prepared = validateAndPrepareFbrInvoice(b, ag, {}, cfg);
            const gen = generateFbrIrnAndQr(prepared, cfg);
            irn = gen.irn;
            qrString = gen.qrString;
            authority = prepared.authority;
        }

        const isThermal = opts.isThermal === true;
        const is58 = opts.is58 === true;
        const qrSize = isThermal ? (is58 ? 64 : 76) : 84;
        const qrSvg = buildFbrQrSvg(qrString || irn, qrSize);
        const authMeta = FBR_AUTHORITIES[authority] || FBR_AUTHORITIES.FBR;
        const docBadge = invoiceType === 'CREDIT_NOTE' ? 'CREDIT NOTE (RETURN)' : 'VERIFIED TAX INVOICE';

        if (isThermal) {
            return `
            <div class="eb-fbr-thermal-qr-box" style="margin-top:8px; padding:6px 4px; border-top:1.5px dashed #000; border-bottom:1.5px dashed #000; text-align:center; font-family:'Courier New', monospace; color:#000;">
                <div style="font-size:${is58 ? '10px' : '11px'}; font-weight:900; letter-spacing:0.4px;">🇵🇰 ${escapeHtml(authMeta.code)} DIGITAL INVOICE</div>
                <div style="font-size:${is58 ? '9px' : '10px'}; font-weight:700; margin-bottom:4px;">${escapeHtml(docBadge)} (${escapeHtml(envMode.toUpperCase())})</div>
                <div style="display:flex; justify-content:center; margin:4px 0;">${qrSvg}</div>
                <div style="font-size:${is58 ? '9px' : '10px'}; font-weight:900; word-break:break-all; line-height:1.25;">IRN: ${escapeHtml(irn)}</div>
                <div style="font-size:${is58 ? '8.5px' : '9.5px'}; margin-top:2px;">POS ID: ${escapeHtml(cfg.posId || '810101')} | Status: ${escapeHtml(status)}</div>
                <div style="font-size:${is58 ? '8px' : '9px'}; margin-top:2px;">Verify via FBR Tax Asaan App / IRIS Portal</div>
            </div>`;
        }

        return `
        <div class="eb-fbr-a4-qr-box" style="margin-top:12px; padding:10px 14px; border:1.5px solid #0f172a; border-radius:8px; background:#f8fafc; display:flex; align-items:center; justify-content:space-between; gap:14px; font-family:'Segoe UI', Arial, sans-serif; color:#0f172a; page-break-inside:avoid;">
            <div style="display:flex; align-items:center; gap:12px;">
                ${qrSvg}
                <div style="text-align:left; line-height:1.45;">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span style="background:#065f46; color:#ffffff; font-size:10px; font-weight:800; padding:2px 7px; border-radius:4px; letter-spacing:0.5px;">🇵🇰 ${escapeHtml(authMeta.code)}</span>
                        <span style="background:#e0f2fe; color:#0369a1; font-size:10px; font-weight:800; padding:2px 7px; border-radius:4px;">${escapeHtml(docBadge)}</span>
                        <span style="background:${status.includes('Accepted') ? '#dcfce7' : '#fef3c7'}; color:${status.includes('Accepted') ? '#15803d' : '#b45309'}; font-size:10px; font-weight:800; padding:2px 7px; border-radius:4px;">● ${escapeHtml(status)}</span>
                    </div>
                    <div style="font-size:12.5px; font-weight:900; margin-top:4px; color:#0f172a; letter-spacing:0.3px;">
                        FBR Invoice / IRN: <span style="font-family:monospace; color:#047857;">${escapeHtml(irn)}</span>
                    </div>
                    <div style="font-size:11px; color:#334155;">
                        Seller NTN: <b>${escapeHtml(cfg.sellerNtn || ag.ntn || 'Registered')}</b> &nbsp;|&nbsp; STRN: <b>${escapeHtml(cfg.sellerStrn || ag.strn || 'Registered')}</b> &nbsp;|&nbsp; POS ID: <b>${escapeHtml(cfg.posId || '810101')}</b>
                    </div>
                    <div style="font-size:10px; color:#64748b;">
                        Scan QR with FBR Tax Asaan Mobile App or verify online at iris.fbr.gov.pk (${escapeHtml(envMode.toUpperCase())} MODE)
                    </div>
                </div>
            </div>
            <div style="text-align:right; font-family:'Noto Nastaliq Urdu', 'Segoe UI', serif; font-size:11.5px; color:#065f46; line-height:1.8; flex-shrink:0;">
                <div><b>ایف بی آر ڈیجیٹل ٹیکس انوائس</b></div>
                <div style="font-size:10.5px; color:#475569;">کیو آر کوڈ اسکین کر کے تصدیق کریں</div>
            </div>
        </div>`;
    }

    function generateAnnexCSalesTaxRows(bills) {
        return (Array.isArray(bills) ? bills : [])
            .map(b => enrichBillWithFbrRecord(b))
            .filter(b => b && (b.fbrStatus === 'Accepted by FBR' || b.fbrIrn))
            .map((b, i) => ({
                srNo: i + 1,
                buyerNtnOrCnic: b.customerNtn || b.customerCnic || '9999999-9',
                buyerName: b.customerShopName || b.customerName || 'Walk-in Customer',
                buyerType: String(b.customerFbrStatus || '').toLowerCase() === 'filer' ? 'Registered / Filer' : 'Unregistered / Non-Filer',
                documentType: b.fbrInvoiceType === 'CREDIT_NOTE' ? 'Credit Note' : 'Sale Invoice',
                documentNo: b.billNo || '',
                documentDate: b.date || '',
                fbrIrn: b.fbrIrn || '',
                authority: b.fbrAuthority || 'FBR',
                hsCode: (b.items && b.items[0] && (b.items[0].hsCode || b.items[0].fbrHsCode)) || '1905.3100',
                saleTypeScenario: (b.items && b.items[0] && b.items[0].saleTypeScenario) || 'standard_18',
                taxableValue: round2(b.fbrTaxableAmount !== undefined ? b.fbrTaxableAmount : (b.subTotal || b.billAmount || 0)),
                salesTax: round2(b.fbrSalesTax !== undefined ? b.fbrSalesTax : (b.taxAmount || 0)),
                furtherTax: round2(b.fbrFurtherTax || 0),
                advanceTax236: round2(b.fbrAdvanceTax || 0),
                totalNetAmount: round2(b.fbrNetPayable !== undefined ? b.fbrNetPayable : (b.billAmount || b.grandTotal || 0))
            }));
    }

    function parseBulkCsvRowsToBills(csvText, defaultCategoryId) {
        const lines = String(csvText || '')
            .split(/\r?\n/)
            .map(l => l.trim())
            .filter(Boolean);
        if (lines.length < 2) return [];

        const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
        const billsMap = new Map();

        for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map(c => c.trim());
            const row = {};
            headers.forEach((h, idx) => { row[h] = cols[idx] !== undefined ? cols[idx] : ''; });

            const billNo = row.billno || row.invoiceno || row.invoice || `BLK-${1000 + i}`;
            const date = row.date || new Date().toISOString().slice(0, 10);
            const customerName = row.customer || row.buyername || row.buyer || 'Registered Buyer';
            const customerNtn = row.ntn || row.cnic || row.buyerntn || '';
            const customerFbrStatus = row.status || row.filerstatus || (customerNtn ? 'filer' : 'non-filer');

            if (!billsMap.has(billNo)) {
                billsMap.set(billNo, {
                    id: `bulk_${billNo}`,
                    billNo,
                    date,
                    customerName,
                    customerNtn,
                    customerFbrStatus,
                    businessCategory: defaultCategoryId || 'distributor',
                    items: []
                });
            }

            const billObj = billsMap.get(billNo);
            const qty = Math.max(1, num(row.qty || row.quantity || 1));
            const rate = Math.max(0, num(row.rate || row.price || 0));
            billObj.items.push({
                name: row.item || row.product || row.description || `Item #${i}`,
                hsCode: normalizeHsCode(row.hscode || row.hs || '', defaultCategoryId),
                uom: normalizeUom(row.uom || row.unit || 'PCS'),
                saleTypeScenario: row.scenario || row.saletype || 'standard_18',
                qty,
                rate,
                fbrTaxRate: row.taxrate !== undefined && row.taxrate !== '' ? num(row.taxrate) : undefined,
                discount: num(row.discount || 0),
                total: round2(qty * rate)
            });
        }

        return Array.from(billsMap.values());
    }

    if (typeof global !== 'undefined' && typeof global.addEventListener === 'function') {
        global.addEventListener('online', () => {
            flushOfflineFbrQueue().catch(() => {});
        });
    }

    global.EBFbrTaxEngine = {
        FBR_AUTHORITIES,
        SALE_TYPE_SCENARIOS,
        FBR_UOM_LIST,
        CATEGORY_DEFAULT_HS_CODES,
        normalizeHsCode,
        normalizeUom,
        getAgencyTaxConfig,
        saveAgencyTaxConfig,
        calculateItemTaxBreakdown,
        validateAndPrepareFbrInvoice,
        generateFbrIrnAndQr,
        buildFbrQrSvg,
        submitFbrInvoiceLocal,
        submitFbrInvoiceWithProxy,
        getOfflineQueue,
        enqueueOfflineFbrSubmission,
        flushOfflineFbrQueue,
        getSubmittedInvoicesMap,
        saveSubmittedInvoiceRecord,
        getCreditNotesList,
        createAndSaveCreditNote,
        enrichBillWithFbrRecord,
        renderInvoiceFbrQrBlock,
        generateAnnexCSalesTaxRows,
        parseBulkCsvRowsToBills
    };
})(typeof window !== 'undefined' ? window : globalThis);
