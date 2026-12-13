/**
 * ============================================================================
 * 🛒 NH POS — DEDICATED CUSTOMER PORTAL ENGINE (BROWSER MIRROR v1.0)
 * ============================================================================
 * Exposes `window.EBCustomerPortalEngine` for standalone Customer Portal and
 * Shop Admin Customer Portal Control Panel pages.
 * Mirrors `src/core/customer-portal-engine.js` with identical pure logic.
 */
(function initCustomerPortalEngine(globalScope) {
  'use strict';

  const PORTAL_SYNTHETIC_DOMAIN = 'portal.nhpos.local';
  const ALLOWED_ORDER_STATUSES = Object.freeze(['pending', 'approved', 'delivered', 'cancelled']);
  const ALLOWED_LEDGER_PERIODS = Object.freeze(['all', 'this_month', 'last_90_days']);
  const ALLOWED_VIEW_MODES = Object.freeze(['grid', 'list', 'catalog']);
  const MAX_INLINE_IMAGE_DATA_URL_CHARS = 320000;

  function roundMoney(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function sanitizeText(value, maxLen) {
    const limit = typeof maxLen === 'number' ? maxLen : 240;
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, limit);
  }

  function normalizeEmail(rawEmail) {
    const cleaned = sanitizeText(rawEmail, 160).toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      return '';
    }
    return cleaned;
  }

  function normalizePhoneDigits(rawPhone) {
    const rawDigits = String(rawPhone || '').replace(/\D+/g, '');
    if (!rawDigits || rawDigits.length < 10 || rawDigits.length > 15) {
      return { rawDigits: rawDigits, canonical: '', tail10: '', isValid: false };
    }

    let canonical = rawDigits;
    if (canonical.startsWith('00')) {
      canonical = canonical.slice(2);
    }
    if (canonical.length === 11 && canonical.startsWith('03')) {
      canonical = '92' + canonical.slice(1);
    } else if (canonical.length === 10 && canonical.startsWith('3')) {
      canonical = '92' + canonical;
    }

    const tail10 = canonical.slice(-10);
    return {
      rawDigits: rawDigits,
      canonical: canonical,
      tail10: tail10,
      isValid: tail10.length === 10
    };
  }

  function sanitizeAgencySlug(agencyId) {
    const slug = String(agencyId || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 32);
    return slug || 'shop';
  }

  function isSyntheticPortalEmail(email) {
    const norm = normalizeEmail(email);
    return norm.endsWith('@' + PORTAL_SYNTHETIC_DOMAIN);
  }

  function resolvePortalAuthEmail(identifier, agencyId) {
    const raw = sanitizeText(identifier, 160);
    if (!raw) {
      return {
        valid: false,
        mode: null,
        authEmail: '',
        phoneCanonical: '',
        phoneTail10: '',
        error: 'Mobile number or email is required.'
      };
    }

    if (raw.includes('@')) {
      const normEmail = normalizeEmail(raw);
      if (!normEmail) {
        return {
          valid: false,
          mode: null,
          authEmail: '',
          phoneCanonical: '',
          phoneTail10: '',
          error: 'Please enter a valid email address.'
        };
      }
      return {
        valid: true,
        mode: 'email',
        authEmail: normEmail,
        phoneCanonical: '',
        phoneTail10: ''
      };
    }

    const phone = normalizePhoneDigits(raw);
    if (!phone.isValid) {
      return {
        valid: false,
        mode: null,
        authEmail: '',
        phoneCanonical: '',
        phoneTail10: '',
        error: 'Please enter a valid 10–15 digit mobile number or email address.'
      };
    }

    const agencySlug = sanitizeAgencySlug(agencyId || '');
    return {
      valid: true,
      mode: 'phone',
      authEmail: 'c.' + agencySlug + '.' + phone.tail10 + '@' + PORTAL_SYNTHETIC_DOMAIN,
      phoneCanonical: phone.canonical,
      phoneTail10: phone.tail10
    };
  }

  function normalizeViewMode(rawMode) {
    const mode = String(rawMode || '').trim().toLowerCase();
    return ALLOWED_VIEW_MODES.includes(mode) ? mode : 'grid';
  }

  function extractGoogleDriveFileId(rawUrl) {
    const str = String(rawUrl || '').trim();
    if (!str) return '';
    if (!/^https?:\/\//i.test(str)) return '';
    if (/[\s<>"]/.test(str)) return '';

    const patterns = [
      /^https?:\/\/(?:drive|docs)\.google\.com\/file\/d\/([A-Za-z0-9_-]{15,80})(?:[/?#]|$)/i,
      /^https?:\/\/(?:drive|docs)\.google\.com\/(?:open|uc|thumbnail|viewer)\?(?:[^#]*&)?id=([A-Za-z0-9_-]{15,80})(?:[&#]|$)/i,
      /^https?:\/\/lh\d\.googleusercontent\.com\/d\/([A-Za-z0-9_-]{15,80})(?:=[A-Za-z0-9_-]+|[/?#]|$)/i,
      /^https?:\/\/drive\.usercontent\.google\.com\/(?:download|uc)\?(?:[^#]*&)?id=([A-Za-z0-9_-]{15,80})(?:[&#]|$)/i
    ];

    for (var i = 0; i < patterns.length; i++) {
      var m = str.match(patterns[i]);
      if (m && m[1]) return m[1];
    }
    return '';
  }

  function normalizeExternalImageUrl(rawUrl, options) {
    const str = String(rawUrl || '').trim();
    if (!str) {
      return { url: '', fallbackUrl: '', isGoogleDrive: false, fileId: '' };
    }

    const rawWidth = Number(options && options.width);
    const width = Number.isFinite(rawWidth) ? Math.max(200, Math.min(2000, Math.round(rawWidth))) : 1000;

    const driveId = extractGoogleDriveFileId(str);
    if (driveId) {
      return {
        url: 'https://lh3.googleusercontent.com/d/' + driveId + '=w' + width,
        fallbackUrl: 'https://drive.google.com/thumbnail?id=' + driveId + '&sz=w' + width,
        isGoogleDrive: true,
        fileId: driveId
      };
    }

    if (/^https?:\/\/[^\s<>"]+$/i.test(str)) {
      return { url: str.slice(0, 600), fallbackUrl: '', isGoogleDrive: false, fileId: '' };
    }
    if (/^\/[a-zA-Z0-9/_\-.]+$/.test(str)) {
      return { url: str.slice(0, 260), fallbackUrl: '', isGoogleDrive: false, fileId: '' };
    }
    if (
      str.length <= MAX_INLINE_IMAGE_DATA_URL_CHARS &&
      /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/i.test(str)
    ) {
      return { url: str, fallbackUrl: '', isGoogleDrive: false, fileId: '' };
    }
    return { url: '', fallbackUrl: '', isGoogleDrive: false, fileId: '' };
  }

  function sanitizeSafeImageUrl(rawUrl) {
    return normalizeExternalImageUrl(rawUrl).url;
  }

  function toggleWishlistItem(currentWishlist, itemId) {
    const cleanId = sanitizeText(itemId, 120);
    const deduped = [];
    const seen = new Set();
    for (const id of Array.isArray(currentWishlist) ? currentWishlist : []) {
      const c = sanitizeText(id, 120);
      if (c && !seen.has(c)) {
        seen.add(c);
        deduped.push(c);
      }
    }
    if (!cleanId) {
      return { wishlist: deduped.slice(0, 200), added: false, count: deduped.length };
    }
    if (seen.has(cleanId)) {
      const next = deduped.filter(function (id) { return id !== cleanId; });
      return { wishlist: next, added: false, count: next.length };
    }
    const next = [cleanId].concat(deduped).slice(0, 200);
    return { wishlist: next, added: true, count: next.length };
  }

  function sanitizeCustomerProfileUpdate(patch) {
    const src = patch && typeof patch === 'object' ? patch : {};
    const out = {};
    if (src.name !== undefined) {
      const name = sanitizeText(src.name, 100);
      if (name) out.name = name;
    }
    if (src.phone !== undefined) {
      const phone = sanitizeText(src.phone, 30);
      if (phone) out.phone = phone;
    }
    if (src.email !== undefined) {
      out.email = normalizeEmail(src.email);
    }
    if (src.address !== undefined) {
      out.address = sanitizeText(src.address, 260);
    }
    if (src.city !== undefined) {
      out.city = sanitizeText(src.city, 60);
    }
    if (src.deliveryInstructions !== undefined) {
      out.deliveryInstructions = sanitizeText(src.deliveryInstructions, 240);
    }
    if (src.preferredViewMode !== undefined) {
      out.preferredViewMode = normalizeViewMode(src.preferredViewMode);
    }
    if (src.avatarUrl !== undefined) {
      out.avatarUrl = sanitizeSafeImageUrl(src.avatarUrl);
    }
    return out;
  }

  const ALLOWED_BANNER_THEMES = Object.freeze(['emerald', 'amber', 'rose', 'indigo', 'slate']);

  const STORE_TEMPLATES = Object.freeze([
    Object.freeze({
      id: 'fresh_market_pro',
      code: 'TPL-01',
      name: 'Fresh Market Pro',
      nameUr: 'فریش مارکیٹ پرو (جدید اسٹور)',
      category: 'Grocery, Super Mart & Retail',
      accentColor: '#059669',
      description: 'Emerald hero banner, All Products & visual pastel category tiles, swipeable promo banners, hot deals strip, single-item cards, and multi-select bulk add to cart.',
      descriptionUr: 'ایمرلڈ ہیرو ہیڈر، آل پروڈکٹس اور کلرفل کیٹیگری ٹائلز، پرومو بینرز، آفرز و ڈیلز اور سنگل آئٹم کارڈز۔',
      features: Object.freeze([
        'Emerald Hero + Pill Search',
        'All Products & Visual Category Tiles',
        'Swipeable Promo Banners',
        'Hot Deals & Offers Strip',
        'Multi-Select / Bulk Add to Cart'
      ]),
      defaultHeroTitle: 'Find Your Daily Essentials'
    }),
    Object.freeze({
      id: 'classic_clean',
      code: 'TPL-02',
      name: 'Classic Clean',
      nameUr: 'کلاسک کلین (سادہ اور تیز)',
      category: 'Wholesale, Kiryana & Fast Reorder',
      accentColor: '#0f172a',
      description: 'Clean minimal white header, compact category chips, fast grid/list/showcase browsing, and zero-distraction quick checkout.',
      descriptionUr: 'سادہ سفید ہیڈر، تیز کیٹیگری بٹنز، گرڈ/لسٹ ویو اور فوری آرڈرنگ۔',
      features: Object.freeze([
        'Clean Minimal White Header',
        'Compact Category Chips',
        'Fast Grid, List & Showcase Modes',
        'Multi-Select / Bulk Add to Cart'
      ]),
      defaultHeroTitle: 'Shop Online & Order Direct'
    })
  ]);

  const ALLOWED_STORE_TEMPLATES = Object.freeze(STORE_TEMPLATES.map(function (t) { return t.id; }));

  function normalizeStoreTemplate(rawId, fallback) {
    const fb = fallback || 'fresh_market_pro';
    const clean = String(rawId || '').trim().toLowerCase();
    if (ALLOWED_STORE_TEMPLATES.includes(clean)) return clean;
    return ALLOWED_STORE_TEMPLATES.includes(fb) ? fb : 'fresh_market_pro';
  }

  function getStoreTemplateById(rawId) {
    const id = normalizeStoreTemplate(rawId);
    return STORE_TEMPLATES.find(function (t) { return t.id === id; }) || STORE_TEMPLATES[0];
  }

  function sanitizePromoBanners(rawBanners) {
    if (!Array.isArray(rawBanners)) return [];
    const out = [];
    for (var i = 0; i < rawBanners.length && out.length < 5; i++) {
      var b = rawBanners[i];
      if (!b || typeof b !== 'object') continue;
      var title = sanitizeText(b.title || '', 72);
      var subtitle = sanitizeText(b.subtitle || '', 120);
      var badgeText = sanitizeText(b.badgeText || b.badge || '', 28);
      var rawImg = sanitizeSafeImageUrl(b.imageUrl || '');
      var imageUrl = rawImg.startsWith('data:') && rawImg.length > 2048 ? '' : rawImg;
      if (!title && !imageUrl) continue;
      var rawTheme = String(b.themeColor || b.theme || 'emerald').trim().toLowerCase();
      var themeColor = ALLOWED_BANNER_THEMES.includes(rawTheme) ? rawTheme : 'emerald';
      out.push({
        id: sanitizeText(b.id || ('banner_' + (out.length + 1)), 48) || ('banner_' + (out.length + 1)),
        title: title || 'Special Offer',
        subtitle: subtitle,
        badgeText: badgeText,
        imageUrl: imageUrl,
        themeColor: themeColor,
        targetCategory: sanitizeText(b.targetCategory || '', 60),
        active: b.active !== false
      });
    }
    return out;
  }

  function buildPublicShopCatalog(agency, stockItems, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const agencyObj = agency && typeof agency === 'object' ? agency : {};
    const agencyId = sanitizeText(opts.agencyId || agencyObj.id || agencyObj.agencyId, 120);
    if (!agencyId) {
      throw new Error('agencyId is required to build a public shop catalog.');
    }

    const includeOutOfStock = opts.includeOutOfStock !== false;
    const nowIso = opts.nowIso || new Date().toISOString();
    const categorySet = new Set();
    const safeItems = [];

    for (const rawItem of Array.isArray(stockItems) ? stockItems : []) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      if (rawItem.isDeleted === true || rawItem.archived === true || rawItem.portalHidden === true) {
        continue;
      }

      const name = sanitizeText(rawItem.name || rawItem.itemName || rawItem.title, 120);
      if (!name) continue;

      const rawSalePrice =
        rawItem.portalPrice !== undefined && rawItem.portalPrice !== null ? rawItem.portalPrice :
        rawItem.retailPrice !== undefined && rawItem.retailPrice !== null ? rawItem.retailPrice :
        rawItem.salePrice !== undefined && rawItem.salePrice !== null ? rawItem.salePrice :
        rawItem.sellingPrice !== undefined && rawItem.sellingPrice !== null ? rawItem.sellingPrice :
        rawItem.price !== undefined && rawItem.price !== null ? rawItem.price :
        rawItem.rate !== undefined && rawItem.rate !== null ? rawItem.rate : 0;

      const salePrice = roundMoney(rawSalePrice);
      if (salePrice <= 0) continue;

      const rawQty = Number(
        rawItem.qty !== undefined ? rawItem.qty :
        rawItem.quantity !== undefined ? rawItem.quantity :
        rawItem.stock !== undefined ? rawItem.stock : 0
      );
      const qtyNum = Number.isFinite(rawQty) ? rawQty : 0;
      const inStock = qtyNum > 0;
      if (!inStock && !includeOutOfStock) continue;

      const category = sanitizeText(rawItem.category || rawItem.company || rawItem.group || 'General', 60) || 'General';
      const unit = sanitizeText(rawItem.unit || rawItem.uom || rawItem.packSize || 'Pcs', 24) || 'Pcs';
      const sku = sanitizeText(rawItem.sku || rawItem.barcode || rawItem.code || '', 48);
      const rawMrp = roundMoney(rawItem.mrp !== undefined ? rawItem.mrp : 0);
      const imageUrl = sanitizeSafeImageUrl(rawItem.imageUrl || rawItem.photoUrl || '');
      const imageMediaId = sanitizeText(rawItem.imageMediaId || '', 140);
      const description = sanitizeText(rawItem.portalDescription || rawItem.description || '', 200);
      const featured = rawItem.portalFeatured === true || rawItem.featured === true;

      let availableQtyLabel = 'Out of Stock';
      if (qtyNum > 10) availableQtyLabel = 'In Stock';
      else if (qtyNum > 0) availableQtyLabel = 'Limited Stock';

      categorySet.add(category);

      safeItems.push({
        id: sanitizeText(rawItem.id || rawItem.itemId || (name + '-' + (sku || safeItems.length)), 120),
        name: name,
        category: category,
        unit: unit,
        salePrice: salePrice,
        mrp: rawMrp > salePrice ? rawMrp : 0,
        inStock: inStock,
        availableQtyLabel: availableQtyLabel,
        imageUrl: imageUrl,
        imageMediaId: imageMediaId,
        featured: featured,
        description: description,
        sku: sku
      });
    }

    safeItems.sort(function (a, b) {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    const orderingEnabled =
      typeof opts.orderingEnabled === 'boolean'
        ? opts.orderingEnabled
        : agencyObj.portalOrderingEnabled !== false;

    const existingCfg =
      (opts.storefrontConfig && typeof opts.storefrontConfig === 'object' ? opts.storefrontConfig : null) ||
      (agencyObj.portalConfig && typeof agencyObj.portalConfig === 'object' ? agencyObj.portalConfig : {});

    const rawBanners = opts.promoBanners !== undefined ? opts.promoBanners : existingCfg.promoBanners;

    const storefrontConfig = {
      storeTemplate: normalizeStoreTemplate(
        opts.storeTemplate !== undefined ? opts.storeTemplate :
        (existingCfg.storeTemplate !== undefined ? existingCfg.storeTemplate : 'fresh_market_pro')
      ),
      defaultViewMode: normalizeViewMode(
        opts.defaultViewMode !== undefined ? opts.defaultViewMode :
        (existingCfg.defaultViewMode !== undefined ? existingCfg.defaultViewMode : 'grid')
      ),
      allowViewSwitch: (opts.allowViewSwitch !== undefined ? opts.allowViewSwitch : existingCfg.allowViewSwitch) !== false,
      announcement: sanitizeText(opts.announcement !== undefined ? opts.announcement : (existingCfg.announcement || ''), 160),
      heroTitle: sanitizeText(opts.heroTitle !== undefined ? opts.heroTitle : (existingCfg.heroTitle || ''), 80),
      heroSubtitle: sanitizeText(opts.heroSubtitle !== undefined ? opts.heroSubtitle : (existingCfg.heroSubtitle || ''), 140),
      promoBanners: sanitizePromoBanners(rawBanners),
      showCategoryTiles: (opts.showCategoryTiles !== undefined ? opts.showCategoryTiles : existingCfg.showCategoryTiles) !== false,
      showDealsSection: (opts.showDealsSection !== undefined ? opts.showDealsSection : existingCfg.showDealsSection) !== false,
      minOrderAmount: Math.max(0, roundMoney(opts.minOrderAmount !== undefined ? opts.minOrderAmount : (existingCfg.minOrderAmount || 0))),
      deliveryFee: Math.max(0, roundMoney(opts.deliveryFee !== undefined ? opts.deliveryFee : (existingCfg.deliveryFee || 0))),
      freeDeliveryAbove: Math.max(0, roundMoney(opts.freeDeliveryAbove !== undefined ? opts.freeDeliveryAbove : (existingCfg.freeDeliveryAbove || 0))),
      shopLogoUrl: sanitizeSafeImageUrl(
        opts.shopLogoUrl !== undefined ? opts.shopLogoUrl :
        (existingCfg.shopLogoUrl !== undefined ? existingCfg.shopLogoUrl : (agencyObj.logoUrl || ''))
      ),
      selfSignupEnabled: (opts.selfSignupEnabled !== undefined ? opts.selfSignupEnabled : existingCfg.selfSignupEnabled) !== false,
      wishlistEnabled: (opts.wishlistEnabled !== undefined ? opts.wishlistEnabled : existingCfg.wishlistEnabled) !== false,
      profileEditEnabled: (opts.profileEditEnabled !== undefined ? opts.profileEditEnabled : existingCfg.profileEditEnabled) !== false
    };

    return {
      agencyId: agencyId,
      shopName: sanitizeText(
        opts.shopName || agencyObj.name || agencyObj.businessName || agencyObj.shopName || 'NH POS Store',
        100
      ),
      city: sanitizeText(opts.city || agencyObj.city || '', 60),
      address: sanitizeText(opts.address || agencyObj.address || '', 200),
      phone: sanitizeText(opts.phone || agencyObj.phone || agencyObj.contact || '', 30),
      whatsapp: sanitizeText(opts.whatsapp || agencyObj.whatsapp || agencyObj.phone || '', 30),
      currency: sanitizeText(opts.currency || agencyObj.currency || 'Rs', 12) || 'Rs',
      orderingEnabled: orderingEnabled,
      storefrontConfig: storefrontConfig,
      itemCount: safeItems.length,
      categories: Array.from(categorySet).sort(function (a, b) { return a.localeCompare(b); }),
      items: safeItems,
      updatedAt: nowIso
    };
  }

  function matchExistingCustomer(customersList, input) {
    const inp = input && typeof input === 'object' ? input : {};
    const targetAgencyId = sanitizeText(inp.agencyId || '', 120);
    const inputPhone = normalizePhoneDigits(inp.phone || '');
    const inputEmail = normalizeEmail(inp.email || '');

    const scoped = (Array.isArray(customersList) ? customersList : []).filter(function (c) {
      if (!c || typeof c !== 'object') return false;
      if (targetAgencyId && c.agencyId && String(c.agencyId) !== targetAgencyId) return false;
      return true;
    });

    if (inputPhone.isValid) {
      for (const c of scoped) {
        const candidates = [c.phone, c.mobile, c.whatsapp, c.contact];
        for (const cand of candidates) {
          const parsed = normalizePhoneDigits(cand);
          if (parsed.isValid && parsed.tail10 === inputPhone.tail10) {
            return { matched: true, matchReason: 'phone', customer: c };
          }
        }
      }
    }

    if (inputEmail && !isSyntheticPortalEmail(inputEmail)) {
      for (const c of scoped) {
        const candidates = [c.email, c.portalEmail, c.portalLoginId];
        for (const cand of candidates) {
          const norm = normalizeEmail(cand);
          if (norm && norm === inputEmail) {
            return { matched: true, matchReason: 'email', customer: c };
          }
        }
      }
    }

    return { matched: false, matchReason: null, customer: null };
  }

  function buildCustomerOrderPayload(params) {
    const p = params && typeof params === 'object' ? params : {};
    const agencyId = sanitizeText(p.agencyId, 120);
    if (!agencyId) {
      return { valid: false, error: 'Shop ID (agencyId) is missing.' };
    }

    const customer = p.customer && typeof p.customer === 'object' ? p.customer : null;
    if (!customer || !sanitizeText(customer.id || customer.customerId, 120)) {
      return { valid: false, error: 'Customer profile is required to place an order.' };
    }

    const portalStatus = String(customer.portalStatus || customer.status || 'active').toLowerCase();
    if (portalStatus === 'blocked' || portalStatus === 'suspended' || portalStatus === 'disabled') {
      return {
        valid: false,
        error: 'Your customer ordering account is currently blocked. Please contact the shop owner.'
      };
    }

    const rawItems = Array.isArray(p.items) ? p.items : [];
    if (rawItems.length === 0) {
      return { valid: false, error: 'Please add at least one item to your order.' };
    }

    const catalogMap = p.catalogItemsMap && typeof p.catalogItemsMap === 'object' ? p.catalogItemsMap : null;
    const validatedItems = [];
    let totalAmount = 0;
    let totalQty = 0;

    for (const row of rawItems) {
      if (!row || typeof row !== 'object') continue;
      const itemId = sanitizeText(row.itemId || row.id, 120);
      const qty = Number(row.qty !== undefined ? row.qty : row.quantity);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 10000) {
        return { valid: false, error: 'Order item quantity must be between 1 and 10,000.' };
      }

      const catalogItem = catalogMap && itemId ? catalogMap[itemId] : null;
      if (catalogMap && !catalogItem) {
        return { valid: false, error: 'Selected item (' + sanitizeText(row.name || itemId, 60) + ') is no longer in the shop catalog.' };
      }

      const name = sanitizeText((catalogItem && catalogItem.name) || row.name || row.itemName, 120);
      if (!name) {
        return { valid: false, error: 'Every order item must have a valid name.' };
      }

      const unit = sanitizeText((catalogItem && catalogItem.unit) || row.unit || 'Pcs', 24) || 'Pcs';
      const unitPrice = roundMoney(
        catalogItem ? catalogItem.salePrice : (
          row.unitPrice !== undefined ? row.unitPrice :
          row.salePrice !== undefined ? row.salePrice :
          row.price !== undefined ? row.price :
          row.rate !== undefined ? row.rate : 0
        )
      );
      if (unitPrice <= 0) {
        return { valid: false, error: 'Invalid retail price for ' + name + '.' };
      }

      const lineTotal = roundMoney(qty * unitPrice);
      totalAmount = roundMoney(totalAmount + lineTotal);
      totalQty = roundMoney(totalQty + qty);

      validatedItems.push({
        itemId: itemId || ('item_' + (validatedItems.length + 1)),
        name: name,
        unit: unit,
        qty: roundMoney(qty),
        unitPrice: unitPrice,
        lineTotal: lineTotal
      });
    }

    if (validatedItems.length === 0 || totalAmount <= 0) {
      return { valid: false, error: 'Order must contain at least one valid priced item.' };
    }

    const nowIso = p.nowIso || new Date().toISOString();
    const dateCompact = nowIso.slice(0, 10).replace(/-/g, '');
    const suffix = sanitizeText(
      p.orderSuffix || Math.random().toString(36).slice(2, 6).toUpperCase(),
      10
    ).toUpperCase();

    return {
      valid: true,
      order: {
        orderNo: sanitizeText(p.orderNo || ('CO-' + dateCompact + '-' + suffix), 40),
        agencyId: agencyId,
        customerId: sanitizeText(customer.id || customer.customerId, 120),
        customerUid: sanitizeText(customer.portalUid || p.customerUid || '', 128),
        customerName: sanitizeText(customer.name || customer.customerName || 'Customer', 100),
        customerPhone: sanitizeText(p.phone || customer.phone || customer.mobile || '', 30),
        deliveryAddress: sanitizeText(p.deliveryAddress || customer.address || '', 260),
        deliveryNote: sanitizeText(p.deliveryNote || '', 300),
        items: validatedItems,
        itemCount: validatedItems.length,
        totalQty: totalQty,
        totalAmount: totalAmount,
        status: 'pending',
        source: 'customer_portal',
        linkedBillId: '',
        linkedBillNo: '',
        adminNote: '',
        createdAt: nowIso,
        updatedAt: nowIso
      }
    };
  }

  function parseFlexibleTimestampMs(rawDate) {
    if (!rawDate) return 0;
    if (typeof rawDate === 'number' && Number.isFinite(rawDate)) return rawDate;
    if (rawDate instanceof Date) return Number.isNaN(rawDate.getTime()) ? 0 : rawDate.getTime();
    if (typeof rawDate === 'object') {
      if (typeof rawDate.toDate === 'function') {
        const d = rawDate.toDate();
        return d && !Number.isNaN(d.getTime()) ? d.getTime() : 0;
      }
      if (typeof rawDate.seconds === 'number') return rawDate.seconds * 1000;
    }
    const parsed = Date.parse(String(rawDate));
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  function computeCustomerLedgerSummary(params) {
    const p = params && typeof params === 'object' ? params : {};
    const customer = p.customer && typeof p.customer === 'object' ? p.customer : {};
    const period = ALLOWED_LEDGER_PERIODS.includes(p.period) ? p.period : 'all';
    const nowMs = typeof p.nowMs === 'number' && Number.isFinite(p.nowMs) ? p.nowMs : Date.now();

    let periodStartMs = 0;
    if (period === 'this_month') {
      const d = new Date(nowMs);
      periodStartMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0);
    } else if (period === 'last_90_days') {
      periodStartMs = nowMs - 90 * 24 * 60 * 60 * 1000;
    }

    const allBills = Array.isArray(p.bills) ? p.bills : [];
    const allOrders = Array.isArray(p.onlineOrders) ? p.onlineOrders : [];

    let allTimePurchased = 0;
    let allTimePaid = 0;
    let totalPurchased = 0;
    let totalPaid = 0;
    let totalBillsCount = 0;

    const itemAggMap = new Map();
    const filteredBills = [];

    for (const bill of allBills) {
      if (!bill || typeof bill !== 'object') continue;
      const statusLower = String(bill.status || '').toLowerCase();
      if (statusLower === 'cancelled' || statusLower === 'void' || bill.isDeleted === true) continue;

      const billAmount = roundMoney(
        bill.grandTotal !== undefined ? bill.grandTotal :
        bill.netTotal !== undefined ? bill.netTotal :
        bill.totalAmount !== undefined ? bill.totalAmount :
        bill.total !== undefined ? bill.total : 0
      );
      const paidAmount = roundMoney(
        bill.paidAmount !== undefined ? bill.paidAmount :
        bill.receivedAmount !== undefined ? bill.receivedAmount :
        bill.paid !== undefined ? bill.paid : 0
      );

      allTimePurchased = roundMoney(allTimePurchased + billAmount);
      allTimePaid = roundMoney(allTimePaid + paidAmount);

      const tsMs = parseFlexibleTimestampMs(bill.createdAt || bill.date || bill.updatedAt);
      if (periodStartMs > 0 && tsMs > 0 && tsMs < periodStartMs) continue;

      totalBillsCount += 1;
      totalPurchased = roundMoney(totalPurchased + billAmount);
      totalPaid = roundMoney(totalPaid + paidAmount);
      filteredBills.push(bill);

      const billItems = Array.isArray(bill.items) ? bill.items : [];
      for (const it of billItems) {
        if (!it || typeof it !== 'object') continue;
        const itemName = sanitizeText(it.name || it.itemName || it.productName || 'Item', 120);
        const unit = sanitizeText(it.unit || it.uom || 'Pcs', 24) || 'Pcs';
        const qty = roundMoney(it.qty !== undefined ? it.qty : it.quantity);
        if (qty <= 0) continue;

        const unitPrice = roundMoney(
          it.unitPrice !== undefined ? it.unitPrice :
          it.salePrice !== undefined ? it.salePrice :
          it.rate !== undefined ? it.rate :
          it.price !== undefined ? it.price : 0
        );
        const lineTotal = roundMoney(
          it.lineTotal !== undefined ? it.lineTotal :
          it.total !== undefined ? it.total :
          it.subtotal !== undefined ? it.subtotal : (qty * unitPrice)
        );

        const key = itemName.toLowerCase() + '__' + unit.toLowerCase();
        const existing = itemAggMap.get(key) || {
          itemKey: key,
          name: itemName,
          unit: unit,
          totalQty: 0,
          orderCount: 0,
          totalSpent: 0,
          avgPrice: 0,
          lastPurchasedMs: 0,
          lastPurchasedAt: ''
        };

        existing.totalQty = roundMoney(existing.totalQty + qty);
        existing.orderCount += 1;
        existing.totalSpent = roundMoney(existing.totalSpent + lineTotal);
        existing.avgPrice = existing.totalQty > 0 ? roundMoney(existing.totalSpent / existing.totalQty) : unitPrice;

        if (tsMs >= existing.lastPurchasedMs) {
          existing.lastPurchasedMs = tsMs;
          existing.lastPurchasedAt = tsMs > 0 ? new Date(tsMs).toISOString() : '';
        }

        itemAggMap.set(key, existing);
      }
    }

    const hasExplicitBalance =
      customer.balance !== undefined && customer.balance !== null && customer.balance !== '';
    const pendingKhata = hasExplicitBalance
      ? roundMoney(customer.balance)
      : roundMoney(allTimePurchased - allTimePaid);

    let khataStatus = 'settled';
    if (pendingKhata > 0) khataStatus = 'udhaar';
    else if (pendingKhata < 0) khataStatus = 'advance';

    const orderCounts = { total: 0, pending: 0, approved: 0, delivered: 0, cancelled: 0 };
    for (const ord of allOrders) {
      if (!ord || typeof ord !== 'object') continue;
      const ordTs = parseFlexibleTimestampMs(ord.createdAt || ord.updatedAt);
      if (periodStartMs > 0 && ordTs > 0 && ordTs < periodStartMs) continue;
      orderCounts.total += 1;
      const st = String(ord.status || 'pending').toLowerCase();
      if (st === 'approved') orderCounts.approved += 1;
      else if (st === 'delivered') orderCounts.delivered += 1;
      else if (st === 'cancelled') orderCounts.cancelled += 1;
      else orderCounts.pending += 1;
    }

    const itemHistory = Array.from(itemAggMap.values())
      .sort(function (a, b) { return b.totalSpent - a.totalSpent || b.totalQty - a.totalQty; })
      .map(function (row) {
        const copy = Object.assign({}, row);
        delete copy.lastPurchasedMs;
        return copy;
      });

    return {
      period: period,
      totalPurchased: totalPurchased,
      totalPaid: totalPaid,
      pendingKhata: pendingKhata,
      khataStatus: khataStatus,
      allTimePurchased: allTimePurchased,
      allTimePaid: allTimePaid,
      totalBillsCount: totalBillsCount,
      onlineOrdersCount: orderCounts.total,
      pendingOrdersCount: orderCounts.pending,
      approvedOrdersCount: orderCounts.approved,
      deliveredOrdersCount: orderCounts.delivered,
      cancelledOrdersCount: orderCounts.cancelled,
      itemHistory: itemHistory,
      filteredBillsCount: filteredBills.length
    };
  }

  function buildBillFromCustomerOrder(params) {
    const p = params && typeof params === 'object' ? params : {};
    const order = p.order && typeof p.order === 'object' ? p.order : null;
    if (!order) return { valid: false, error: 'Order object is required.' };
    if (String(order.status || '').toLowerCase() === 'cancelled') {
      return { valid: false, error: 'Cancelled orders cannot be converted into a bill.' };
    }
    if (order.linkedBillId) {
      return { valid: false, error: 'This online order has already been converted into a bill.' };
    }

    const agencyId = sanitizeText(p.agencyId || order.agencyId, 120);
    if (!agencyId) return { valid: false, error: 'agencyId is required to create a bill.' };

    const items = Array.isArray(order.items) ? order.items : [];
    if (items.length === 0) return { valid: false, error: 'Order has no items to bill.' };

    const customer = p.customer && typeof p.customer === 'object' ? p.customer : {};
    const previousBalance = roundMoney(customer.balance !== undefined ? customer.balance : 0);
    const nowIso = p.nowIso || new Date().toISOString();
    const billNo = sanitizeText(
      p.billNo || ('INV-' + nowIso.slice(0, 10).replace(/-/g, '') + '-' + String(order.orderNo || 'WEB').slice(-4)),
      48
    );

    let subtotal = 0;
    const billItems = [];
    const stockAdjustments = [];

    for (const row of items) {
      const qty = roundMoney(row.qty !== undefined ? row.qty : 0);
      const rate = roundMoney(
        row.unitPrice !== undefined ? row.unitPrice :
        row.salePrice !== undefined ? row.salePrice :
        row.rate !== undefined ? row.rate : 0
      );
      if (qty <= 0 || rate <= 0) continue;
      const total = roundMoney(qty * rate);
      subtotal = roundMoney(subtotal + total);

      const itemId = sanitizeText(row.itemId || row.id || '', 120);
      billItems.push({
        id: itemId,
        itemId: itemId,
        name: sanitizeText(row.name || 'Item', 120),
        unit: sanitizeText(row.unit || 'Pcs', 24) || 'Pcs',
        qty: qty,
        rate: rate,
        salePrice: rate,
        total: total,
        lineTotal: total
      });

      if (itemId) {
        stockAdjustments.push({ itemId: itemId, qtyToDeduct: qty });
      }
    }

    if (billItems.length === 0 || subtotal <= 0) {
      return { valid: false, error: 'Order contains no billable items.' };
    }

    const deliveryFee = Math.max(0, roundMoney(p.deliveryFee !== undefined ? p.deliveryFee : (order.deliveryFee !== undefined ? order.deliveryFee : 0)));
    const paidAmount = Math.max(0, roundMoney(p.paidAmount !== undefined ? p.paidAmount : 0));
    const grandTotal = roundMoney(subtotal + deliveryFee);
    const remainingAmount = roundMoney(grandTotal - paidAmount);
    const newCustomerBalance = roundMoney(previousBalance + remainingAmount);
    const adminNote = sanitizeText(p.adminNote !== undefined ? p.adminNote : (order.adminNote || ''), 300);

    return {
      valid: true,
      bill: {
        billNo: billNo,
        agencyId: agencyId,
        customerId: sanitizeText(order.customerId || customer.id || '', 120),
        customerName: sanitizeText(order.customerName || customer.name || 'Customer', 100),
        customerPhone: sanitizeText(order.customerPhone || customer.phone || '', 30),
        deliveryAddress: sanitizeText(order.deliveryAddress || customer.address || '', 260),
        notes: sanitizeText(order.deliveryNote || '', 300),
        adminNote: adminNote,
        items: billItems,
        subtotal: subtotal,
        deliveryFee: deliveryFee,
        discount: 0,
        grandTotal: grandTotal,
        total: grandTotal,
        paidAmount: paidAmount,
        remainingAmount: remainingAmount,
        previousBalance: previousBalance,
        newBalance: newCustomerBalance,
        paymentMethod: paidAmount >= grandTotal ? 'cash' : 'credit',
        paymentStatus: paidAmount >= grandTotal ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid'),
        status: 'completed',
        source: 'customer_portal',
        customerOrderId: sanitizeText(order.id || p.orderId || '', 120),
        customerOrderNo: sanitizeText(order.orderNo || '', 48),
        date: nowIso.slice(0, 10),
        createdAt: nowIso,
        updatedAt: nowIso
      },
      newCustomerBalance: newCustomerBalance,
      stockAdjustments: stockAdjustments
    };
  }

  function filterBillsByPeriod(bills, period, nowMs) {
    const safePeriod = ALLOWED_LEDGER_PERIODS.includes(period) ? period : 'all';
    const refNow = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
    let periodStartMs = 0;
    if (safePeriod === 'this_month') {
      const d = new Date(refNow);
      periodStartMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0);
    } else if (safePeriod === 'last_90_days') {
      periodStartMs = refNow - 90 * 24 * 60 * 60 * 1000;
    }

    return (Array.isArray(bills) ? bills : [])
      .filter(function (bill) {
        if (!bill || typeof bill !== 'object') return false;
        const statusLower = String(bill.status || '').toLowerCase();
        if (statusLower === 'cancelled' || statusLower === 'void' || bill.isDeleted === true) {
          return false;
        }
        if (periodStartMs > 0) {
          const tsMs = parseFlexibleTimestampMs(bill.createdAt || bill.date || bill.updatedAt);
          if (tsMs > 0 && tsMs < periodStartMs) return false;
        }
        return true;
      })
      .slice()
      .sort(function (a, b) {
        const aTs = parseFlexibleTimestampMs(a.createdAt || a.date || a.updatedAt);
        const bTs = parseFlexibleTimestampMs(b.createdAt || b.date || b.updatedAt);
        return bTs - aTs;
      });
  }

  function filterAdminOnlineOrders(orders, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const statusFilter = String(opts.status || 'all').trim().toLowerCase();
    const q = sanitizeText(opts.query || '', 120).toLowerCase();

    return (Array.isArray(orders) ? orders : []).filter(function (o) {
      if (!o || typeof o !== 'object') return false;
      const st = String(o.status || 'pending').toLowerCase();
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (q) {
        const itemsText = (Array.isArray(o.items) ? o.items : [])
          .map(function (it) { return it && it.name ? String(it.name) : ''; })
          .join(' ');
        const haystack = [
          o.orderNo,
          o.id,
          o.customerName,
          o.customerPhone,
          o.linkedBillNo,
          o.deliveryAddress,
          o.deliveryNote,
          o.adminNote,
          itemsText
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  function buildCustomerKhataStatementText(params) {
    const p = params && typeof params === 'object' ? params : {};
    const shopName = sanitizeText(p.shopName || 'Shop', 100);
    const customerName = sanitizeText(p.customerName || 'Customer', 100);
    const currency = sanitizeText(p.currency || 'Rs', 12) || 'Rs';
    const summary = p.summary && typeof p.summary === 'object' ? p.summary : {};

    const periodLabels = {
      all: 'All Time',
      this_month: 'This Month',
      last_90_days: 'Last 90 Days'
    };
    const periodLabel = periodLabels[summary.period] || 'All Time';
    const fmt = function (n) {
      return currency + ' ' + roundMoney(n).toLocaleString('en-PK', { maximumFractionDigits: 2 });
    };

    const khataStatusText =
      summary.khataStatus === 'udhaar'
        ? ('Pending Udhaar: ' + fmt(Math.abs(summary.pendingKhata || 0)))
        : summary.khataStatus === 'advance'
          ? ('Advance Credit: ' + fmt(Math.abs(summary.pendingKhata || 0)))
          : ('Account Settled (' + fmt(0) + ')');

    const lines = [
      '*' + shopName + ' — Customer Khata Statement*',
      'Customer: ' + customerName,
      'Period: ' + periodLabel,
      '----------------------------',
      'Total Purchased: ' + fmt(summary.totalPurchased || 0),
      'Total Paid: ' + fmt(summary.totalPaid || 0),
      khataStatusText,
      'Bills Count: ' + (summary.totalBillsCount || 0)
    ];

    const topItems = Array.isArray(summary.itemHistory) ? summary.itemHistory.slice(0, 5) : [];
    if (topItems.length > 0) {
      lines.push('', 'Top Purchased Items:');
      for (let i = 0; i < topItems.length; i++) {
        const it = topItems[i];
        lines.push('- ' + sanitizeText(it.name, 80) + ' (' + it.totalQty + ' ' + sanitizeText(it.unit || 'Pcs', 16) + ') = ' + fmt(it.totalSpent));
      }
    }

    return lines.join('\n');
  }

  function buildOrderApprovalWhatsAppText(params) {
    const p = params && typeof params === 'object' ? params : {};
    const shopName = sanitizeText(p.shopName || 'Shop', 100);
    const currency = sanitizeText(p.currency || 'Rs', 12) || 'Rs';
    const bill = p.bill && typeof p.bill === 'object' ? p.bill : {};
    const order = p.order && typeof p.order === 'object' ? p.order : {};
    const adminNote = sanitizeText(p.adminNote || bill.adminNote || order.adminNote || '', 260);
    const fmt = function (n) {
      return currency + ' ' + roundMoney(n).toLocaleString('en-PK', { maximumFractionDigits: 2 });
    };

    const customerName = sanitizeText(bill.customerName || order.customerName || 'Customer', 100);
    const orderNo = sanitizeText(order.orderNo || bill.customerOrderNo || '', 48);
    const billNo = sanitizeText(bill.billNo || order.linkedBillNo || '', 48);

    const lines = [
      'Assalam-o-Alaikum ' + customerName + '!',
      'Aapka Online Order ' + (orderNo ? '#' + orderNo + ' ' : '') + shopName + ' ne *Approve* kar diya hai aur Official Bill ban gaya hai.',
      '----------------------------',
      'Bill #: ' + (billNo || 'Generated'),
      'Bill Total: ' + fmt(bill.grandTotal !== undefined ? bill.grandTotal : (order.totalAmount || 0))
    ];

    if (roundMoney(bill.paidAmount || 0) > 0) {
      lines.push('Cash Received: ' + fmt(bill.paidAmount));
    }
    if (bill.newBalance !== undefined && bill.newBalance !== null) {
      const bal = roundMoney(bill.newBalance);
      const balLabel = bal > 0
        ? ('Updated Pending Khata: ' + fmt(bal))
        : (bal < 0 ? ('Advance Credit: ' + fmt(Math.abs(bal))) : ('Khata Balance: ' + fmt(0) + ' (Settled)'));
      lines.push(balLabel);
    }
    if (adminNote) {
      lines.push('Shop Note: ' + adminNote);
    }
    lines.push('', 'Shukriya — ' + shopName);
    return lines.join('\n');
  }

  function buildShopPortalLink(originBase, agencyId) {
    const cleanAgency = sanitizeText(agencyId, 120);
    const base = String(originBase || '').trim().replace(/\/+$/, '');
    const path = 'customer-portal.html';
    const query = cleanAgency ? '?shop=' + encodeURIComponent(cleanAgency) : '';
    return base ? (base + '/' + path + query) : (path + query);
  }

  function buildWhatsAppShareUrl(phone, message) {
    const parsed = normalizePhoneDigits(phone);
    const encodedMsg = encodeURIComponent(String(message || '').trim());
    if (parsed.isValid) {
      return 'https://wa.me/' + parsed.canonical + '?text=' + encodedMsg;
    }
    return 'https://wa.me/?text=' + encodedMsg;
  }

  function buildCatalogRollbackSnapshot(params) {
    const src = params && typeof params === 'object' ? params : {};
    const nowIso = src.nowIso || new Date().toISOString();
    const agencyId = sanitizeText(src.agencyId || '', 120);
    const reason = sanitizeText(src.reason || 'Catalog Update', 120) || 'Catalog Update';
    const rawItems = Array.isArray(src.stockItems) ? src.stockItems : [];
    const rawCfg = src.portalConfig && typeof src.portalConfig === 'object' ? src.portalConfig : {};

    const items = [];
    for (var i = 0; i < rawItems.length; i++) {
      var it = rawItems[i];
      if (!it || typeof it !== 'object') continue;
      var id = sanitizeText(it.id || it._id || '', 120);
      if (!id) continue;

      var rawImg = sanitizeSafeImageUrl(it.imageUrl || it.photoUrl || '');
      var safeImg = rawImg.startsWith('data:') && rawImg.length > 2048 ? '' : rawImg;

      items.push({
        id: id,
        name: sanitizeText(it.name || it.itemName || it.productName || 'Item', 140),
        sku: sanitizeText(it.sku || it.code || it.barcode || '', 64),
        category: sanitizeText(it.category || it.group || 'General', 80) || 'General',
        unit: sanitizeText(it.unit || it.uom || 'Pcs', 24) || 'Pcs',
        salePrice: roundMoney(it.portalPrice ?? it.salePrice ?? it.retailPrice ?? it.price ?? it.rate ?? 0),
        mrp: roundMoney(it.mrp ?? it.listPrice ?? 0),
        qty: roundMoney(it.qty ?? it.quantity ?? it.stock ?? 0),
        imageUrl: safeImg,
        imageMediaId: sanitizeText(it.imageMediaId || '', 120),
        portalHidden: it.portalHidden === true,
        portalFeatured: it.portalFeatured === true,
        portalDescription: sanitizeText(it.portalDescription || it.description || '', 300)
      });
    }

    const rawLogo = sanitizeSafeImageUrl(rawCfg.shopLogoUrl || '');
    const safeLogo = rawLogo.startsWith('data:') && rawLogo.length > 2048 ? '' : rawLogo;

    const portalConfig = {
      shopName: sanitizeText(rawCfg.shopName || '', 120),
      shopPhone: sanitizeText(rawCfg.shopPhone || '', 32),
      shopAddress: sanitizeText(rawCfg.shopAddress || '', 240),
      shopLogoUrl: safeLogo,
      currency: sanitizeText(rawCfg.currency || 'Rs', 12) || 'Rs',
      welcomeMessage: sanitizeText(rawCfg.welcomeMessage || '', 260),
      announcementBanner: sanitizeText(rawCfg.announcementBanner || '', 240),
      storeTemplate: normalizeStoreTemplate(rawCfg.storeTemplate || 'fresh_market_pro'),
      heroTitle: sanitizeText(rawCfg.heroTitle || '', 80),
      heroSubtitle: sanitizeText(rawCfg.heroSubtitle || '', 140),
      promoBanners: sanitizePromoBanners(rawCfg.promoBanners),
      showCategoryTiles: rawCfg.showCategoryTiles !== false,
      showDealsSection: rawCfg.showDealsSection !== false,
      defaultViewMode: normalizeViewMode(rawCfg.defaultViewMode || 'grid'),
      allowGuestBrowse: rawCfg.allowGuestBrowse !== false,
      showStockQty: rawCfg.showStockQty === true,
      allowOutOfStockOrders: rawCfg.allowOutOfStockOrders === true,
      minOrderAmount: Math.max(0, roundMoney(rawCfg.minOrderAmount || 0)),
      deliveryNote: sanitizeText(rawCfg.deliveryNote || '', 200)
    };

    const snapId = sanitizeText(src.id || '', 80) || ('cat_snap_' + (Date.parse(nowIso) || Date.now()) + '_' + items.length);

    return {
      id: snapId,
      agencyId: agencyId,
      reason: reason,
      createdAt: nowIso,
      orderingEnabled: src.orderingEnabled === true,
      itemCount: items.length,
      portalConfig: portalConfig,
      items: items
    };
  }

  function pushSnapshotRingBuffer(existingList, newSnapshot, maxItems) {
    const cap = Number.isFinite(Number(maxItems)) ? Math.max(1, Math.min(20, Math.round(Number(maxItems)))) : 5;
    const current = Array.isArray(existingList) ? existingList.filter(function (x) { return x && typeof x === 'object'; }) : [];
    if (!newSnapshot || typeof newSnapshot !== 'object') {
      return current.slice(0, cap);
    }
    const newId = String(newSnapshot.id || '');
    const filtered = newId ? current.filter(function (item) { return String(item.id || '') !== newId; }) : current.slice();
    return [newSnapshot].concat(filtered).slice(0, cap);
  }

  globalScope.EBCustomerPortalEngine = Object.freeze({
    PORTAL_SYNTHETIC_DOMAIN: PORTAL_SYNTHETIC_DOMAIN,
    ALLOWED_ORDER_STATUSES: ALLOWED_ORDER_STATUSES,
    ALLOWED_LEDGER_PERIODS: ALLOWED_LEDGER_PERIODS,
    ALLOWED_VIEW_MODES: ALLOWED_VIEW_MODES,
    STORE_TEMPLATES: STORE_TEMPLATES,
    ALLOWED_STORE_TEMPLATES: ALLOWED_STORE_TEMPLATES,
    normalizeStoreTemplate: normalizeStoreTemplate,
    getStoreTemplateById: getStoreTemplateById,
    roundMoney: roundMoney,
    sanitizeText: sanitizeText,
    normalizeEmail: normalizeEmail,
    normalizePhoneDigits: normalizePhoneDigits,
    sanitizeAgencySlug: sanitizeAgencySlug,
    isSyntheticPortalEmail: isSyntheticPortalEmail,
    resolvePortalAuthEmail: resolvePortalAuthEmail,
    normalizeViewMode: normalizeViewMode,
    extractGoogleDriveFileId: extractGoogleDriveFileId,
    normalizeExternalImageUrl: normalizeExternalImageUrl,
    sanitizeSafeImageUrl: sanitizeSafeImageUrl,
    sanitizePromoBanners: sanitizePromoBanners,
    toggleWishlistItem: toggleWishlistItem,
    sanitizeCustomerProfileUpdate: sanitizeCustomerProfileUpdate,
    buildPublicShopCatalog: buildPublicShopCatalog,
    matchExistingCustomer: matchExistingCustomer,
    buildCustomerOrderPayload: buildCustomerOrderPayload,
    parseFlexibleTimestampMs: parseFlexibleTimestampMs,
    computeCustomerLedgerSummary: computeCustomerLedgerSummary,
    buildBillFromCustomerOrder: buildBillFromCustomerOrder,
    filterBillsByPeriod: filterBillsByPeriod,
    filterAdminOnlineOrders: filterAdminOnlineOrders,
    buildCustomerKhataStatementText: buildCustomerKhataStatementText,
    buildOrderApprovalWhatsAppText: buildOrderApprovalWhatsAppText,
    buildShopPortalLink: buildShopPortalLink,
    buildWhatsAppShareUrl: buildWhatsAppShareUrl,
    buildCatalogRollbackSnapshot: buildCatalogRollbackSnapshot,
    pushSnapshotRingBuffer: pushSnapshotRingBuffer
  });
})(typeof window !== 'undefined' ? window : globalThis);
