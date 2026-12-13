/**
 * ============================================================================
 * 🛒 NH POS — DEDICATED CUSTOMER STOREFRONT, AUTH, WISHLIST & ORDERS (Phase 3)
 * ============================================================================
 * 100% isolated customer-facing web app scoped to a specific shop (?shop=<agencyId>):
 *   - 1-read public safe retail catalog (ZERO purchase prices/margins)
 *   - 3 switchable view modes (Card Grid / Compact List / HD Showcase) respecting Admin default
 *   - Dual Login (Mobile Number OR Email + Password) & Instant Shop-Scoped Self-Signup
 *   - Automatic existing-customer Khata matching on signup (zero duplicate ledgers)
 *   - Persistent Cart Drawer, COD/Khata Checkout, Delivery Fee & Min Order checks
 *   - Wishlist (Favorites + Add All to Cart), Live Online Orders (1-Tap Reorder + Pending Cancel)
 *   - Self-Service Customer Profile + Dark/Light Theme toggle + Khata Summary Preview
 */
(function initCustomerPortal() {
  'use strict';

  const Engine = window.EBCustomerPortalEngine;
  if (!Engine) {
    console.error('EBCustomerPortalEngine is required before customer-portal.js');
    return;
  }

  const db = firebase.firestore();
  const auth = firebase.auth();

  const LAST_SHOP_KEY = 'nhpos_last_portal_shop';
  const VIEW_PREF_KEY = 'nhpos_portal_view_pref';
  const GUEST_WISH_PREFIX = 'nhpos_portal_wish_';
  const CART_PREFIX = 'nhpos_portal_cart_';

  const state = {
    agencyId: '',
    catalog: null,
    catalogItemsMap: {},
    hdMediaCache: {}, // imageMediaId -> HD dataUrl
    hdMediaPending: {},
    currentUser: null,
    userDoc: null,
    customerDoc: null,
    staffPreviewUser: null,
    isAuthSubmitting: false,
    pendingAvatarUrl: null,
    myOrders: [],
    myBills: [],
    activeNav: 'shop',
    activeTemplate: 'fresh_market_pro',
    platformDefaultTemplate: 'fresh_market_pro',
    previewTemplateParam: '',
    viewMode: 'grid',
    searchQuery: '',
    selectedCategory: 'all',
    showAllCategoryTiles: false,
    dealsOnly: false,
    bulkSelectMode: false,
    selectedItemIds: {},
    sortBy: 'featured',
    cart: {}, // itemId -> qty
    wishlist: [],
    khataPeriod: 'all',
    khataSubTab: 'bills',
    khataSearch: '',
    pendingCheckoutAfterAuth: false
  };

  // --------------------------------------------------------------------------
  // HELPERS
  // --------------------------------------------------------------------------
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function openExternalLink(url) {
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('sfToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2600);
  }

  function formatMoney(amount) {
    const cur = (state.catalog && state.catalog.currency) || 'Rs';
    return cur + ' ' + Engine.roundMoney(amount).toLocaleString('en-PK', { maximumFractionDigits: 2 });
  }

  function formatDateShort(raw) {
    const ms = Engine.parseFlexibleTimestampMs(raw);
    if (!ms) return '—';
    try {
      return new Date(ms).toLocaleString('en-PK', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function getConfig() {
    return (state.catalog && state.catalog.storefrontConfig) || {
      storeTemplate: state.platformDefaultTemplate || 'fresh_market_pro',
      defaultViewMode: 'grid',
      allowViewSwitch: true,
      announcement: '',
      heroTitle: '',
      heroSubtitle: '',
      promoBanners: [],
      showCategoryTiles: true,
      showDealsSection: true,
      minOrderAmount: 0,
      deliveryFee: 0,
      freeDeliveryAbove: 0,
      shopLogoUrl: '',
      selfSignupEnabled: true,
      wishlistEnabled: true,
      profileEditEnabled: true
    };
  }

  function resolveActiveStoreTemplate() {
    if (state.previewTemplateParam && Engine.ALLOWED_STORE_TEMPLATES && Engine.ALLOWED_STORE_TEMPLATES.includes(state.previewTemplateParam)) {
      return state.previewTemplateParam;
    }
    const cfg = getConfig();
    if (cfg && cfg.storeTemplate) {
      return Engine.normalizeStoreTemplate(cfg.storeTemplate, state.platformDefaultTemplate || 'fresh_market_pro');
    }
    return Engine.normalizeStoreTemplate(state.platformDefaultTemplate, 'fresh_market_pro');
  }

  function isCustomerBlocked() {
    const cStatus = String((state.customerDoc && state.customerDoc.portalStatus) || '').toLowerCase();
    const uStatus = String((state.userDoc && state.userDoc.status) || '').toLowerCase();
    return cStatus === 'blocked' || uStatus === 'blocked';
  }

  function getItemImageSrc(item, preferHd) {
    if (!item) return '';
    if (preferHd && item.imageMediaId && state.hdMediaCache[item.imageMediaId]) {
      return state.hdMediaCache[item.imageMediaId];
    }
    if (item.imageUrl) return item.imageUrl;
    if (item.imageMediaId && state.hdMediaCache[item.imageMediaId]) {
      return state.hdMediaCache[item.imageMediaId];
    }
    return '';
  }

  async function ensureHdMediaLoaded(mediaId) {
    if (!mediaId) return '';
    if (state.hdMediaCache[mediaId]) return state.hdMediaCache[mediaId];
    if (state.hdMediaPending[mediaId]) return state.hdMediaPending[mediaId];

    state.hdMediaPending[mediaId] = db.collection('public_shop_item_media').doc(mediaId).get()
      .then(function (snap) {
        const url = snap.exists && snap.data().dataUrl ? snap.data().dataUrl : '';
        if (url) state.hdMediaCache[mediaId] = url;
        return url;
      })
      .catch(function () { return ''; })
      .finally(function () { delete state.hdMediaPending[mediaId]; });

    return state.hdMediaPending[mediaId];
  }

  function openModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
  }

  function closeModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
  }

  function openCartDrawer() {
    renderCartDrawer();
    const el = $('sfCartDrawer');
    if (el) {
      el.classList.add('open');
      el.setAttribute('aria-hidden', 'false');
    }
  }

  function closeCartDrawer() {
    const el = $('sfCartDrawer');
    if (el) {
      el.classList.remove('open');
      el.setAttribute('aria-hidden', 'true');
    }
  }

  // --------------------------------------------------------------------------
  // PERSISTENT LOCAL CART & WISHLIST STORAGE
  // --------------------------------------------------------------------------
  function loadLocalCart() {
    if (!state.agencyId) return;
    try {
      const raw = localStorage.getItem(CART_PREFIX + state.agencyId);
      const parsed = raw ? JSON.parse(raw) : {};
      state.cart = parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      state.cart = {};
    }
  }

  function saveLocalCart() {
    if (!state.agencyId) return;
    try {
      localStorage.setItem(CART_PREFIX + state.agencyId, JSON.stringify(state.cart));
    } catch (_) {}
    updateCartCounters();
  }

  function loadGuestWishlist() {
    if (!state.agencyId) return [];
    try {
      const raw = localStorage.getItem(GUEST_WISH_PREFIX + state.agencyId);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveGuestWishlist(list) {
    if (!state.agencyId) return;
    try {
      localStorage.setItem(GUEST_WISH_PREFIX + state.agencyId, JSON.stringify(list));
    } catch (_) {}
  }

  function getCartStats() {
    let totalQty = 0;
    let subtotal = 0;
    const rows = [];

    Object.keys(state.cart).forEach(function (itemId) {
      const qty = Number(state.cart[itemId] || 0);
      const item = state.catalogItemsMap[itemId];
      if (!item || qty <= 0) return;
      const lineTotal = Engine.roundMoney(qty * item.salePrice);
      totalQty += qty;
      subtotal = Engine.roundMoney(subtotal + lineTotal);
      rows.push({ item: item, qty: qty, lineTotal: lineTotal });
    });

    const cfg = getConfig();
    let deliveryFee = 0;
    if (rows.length > 0 && cfg.deliveryFee > 0) {
      if (cfg.freeDeliveryAbove > 0 && subtotal >= cfg.freeDeliveryAbove) {
        deliveryFee = 0;
      } else {
        deliveryFee = cfg.deliveryFee;
      }
    }
    const grandTotal = Engine.roundMoney(subtotal + deliveryFee);
    return { rows: rows, totalQty: totalQty, subtotal: subtotal, deliveryFee: deliveryFee, grandTotal: grandTotal };
  }

  function updateCartCounters() {
    const stats = getCartStats();
    $('topbarCartCount').textContent = String(stats.totalQty);
    $('drawerCartCount').textContent = String(stats.totalQty);
  }

  function setCartQty(itemId, nextQty) {
    const item = state.catalogItemsMap[itemId];
    if (!item) return;
    if (nextQty > 0 && !item.inStock) {
      showToast('This item is currently out of stock');
      return;
    }
    if (nextQty <= 0) {
      delete state.cart[itemId];
    } else {
      state.cart[itemId] = Math.min(1000, Math.round(nextQty));
    }
    saveLocalCart();
    renderHotDealsStrip();
    renderProducts();
    if (state.activeNav === 'wishlist') renderWishlistView();
    if ($('sfCartDrawer').classList.contains('open')) renderCartDrawer();
  }

  // --------------------------------------------------------------------------
  // WISHLIST ACTIONS
  // --------------------------------------------------------------------------
  async function handleToggleWishlist(itemId) {
    if (!getConfig().wishlistEnabled) return;
    const res = Engine.toggleWishlistItem(state.wishlist, itemId);
    state.wishlist = res.wishlist;

    if (state.customerDoc && state.customerDoc.id) {
      try {
        await db.collection('customers').doc(state.customerDoc.id).update({
          wishlist: state.wishlist,
          updatedAt: new Date().toISOString()
        });
        state.customerDoc.wishlist = state.wishlist;
      } catch (err) {
        console.warn('Wishlist sync warning:', err && err.message);
      }
    } else {
      saveGuestWishlist(state.wishlist);
    }

    showToast(res.added ? 'Saved to your Wishlist' : 'Removed from Wishlist');
    renderProducts();
    if (state.activeNav === 'wishlist') renderWishlistView();
  }

  // --------------------------------------------------------------------------
  // STOREFRONT LOADING (1-READ PUBLIC CATALOG + LAZY HD MEDIA)
  // --------------------------------------------------------------------------
  async function loadPublicShopCatalog(agencyId) {
    state.agencyId = Engine.sanitizeText(agencyId, 120);
    if (!state.agencyId) {
      renderMissingShopState();
      return;
    }

    try {
      localStorage.setItem(LAST_SHOP_KEY, state.agencyId);
    } catch (_) {}

    loadLocalCart();
    if (!state.customerDoc) {
      state.wishlist = loadGuestWishlist();
    }

    try {
      const results = await Promise.all([
        db.collection('public_shop_catalogs').doc(state.agencyId).get(),
        db.collection('packages').doc('public_store_templates').get().catch(function () { return null; })
      ]);
      const snap = results[0];
      const tplDoc = results[1];
      if (tplDoc && tplDoc.exists && tplDoc.data() && tplDoc.data().defaultTemplate) {
        state.platformDefaultTemplate = Engine.normalizeStoreTemplate(tplDoc.data().defaultTemplate, 'fresh_market_pro');
      }

      if (!snap.exists) {
        renderMissingShopState('This shop has not published its online catalog yet. Ask the shop owner to open Customer Online Portal and click "Sync Catalog Live".');
        return;
      }

      const data = snap.data() || {};
      state.catalog = data;
      state.catalogItemsMap = {};
      (Array.isArray(data.items) ? data.items : []).forEach(function (it) {
        if (it && it.id) state.catalogItemsMap[it.id] = it;
      });

      applyStorefrontConfig();
      renderShopHeader();
      renderCategoryTiles();
      renderPromoBanners();
      renderHotDealsStrip();
      renderCategoryBar();
      renderProducts();
      updateCartCounters();

      // Lazy-load HD media docs in background for items using Firestore HD media
      const mediaItems = (data.items || []).filter(function (it) {
        return it.imageMediaId && (!it.imageUrl || state.viewMode === 'catalog');
      });
      if (mediaItems.length > 0) {
        Promise.all(mediaItems.slice(0, 40).map(function (it) {
          return ensureHdMediaLoaded(it.imageMediaId);
        })).then(function () {
          renderCategoryTiles();
          renderHotDealsStrip();
          renderProducts();
          if (state.activeNav === 'wishlist') renderWishlistView();
        });
      }
    } catch (err) {
      console.error('Catalog load error:', err);
      renderMissingShopState('Could not load this shop catalog right now. Please check your connection and try again.');
    }
  }

  function renderMissingShopState(customMsg) {
    $('sfBrandName').textContent = 'NH POS Online Shop';
    $('sfHeroShopName').textContent = 'Shop Link Required';
    $('sfShopMetaRow').innerHTML = '<span>Open your specific shop link (?shop=SHOP_ID) shared by the shop owner.</span>';
    const banner = $('sfAlertBanner');
    banner.textContent = customMsg || 'No shop ID was found in this link. Ask your shopkeeper to send you their Customer Online Portal link.';
    banner.className = 'sf-alert-banner warning visible';
    $('sfProductsContainer').innerHTML = '<div class="sf-empty" style="grid-column: 1 / -1;">Please open a valid shop link to browse items and place online orders.</div>';
  }

  function applyStorefrontConfig() {
    const cfg = getConfig();

    // Apply active Storefront Template (Super Admin controllable)
    state.activeTemplate = resolveActiveStoreTemplate();
    document.body.setAttribute('data-store-template', state.activeTemplate);

    // Resolve view mode: customer preference (if switching allowed) else Admin's default!
    const savedLocalView = localStorage.getItem(VIEW_PREF_KEY + '_' + state.agencyId);
    const profileView = state.customerDoc && state.customerDoc.preferredViewMode;
    if (cfg.allowViewSwitch !== false) {
      state.viewMode = Engine.normalizeViewMode(profileView || savedLocalView || cfg.defaultViewMode || 'grid');
    } else {
      state.viewMode = Engine.normalizeViewMode(cfg.defaultViewMode || 'grid');
    }

    $('sfViewSwitcher').style.display = cfg.allowViewSwitch !== false ? 'inline-flex' : 'none';
    syncViewSwitcherButtons();

    // Wishlist visibility
    const showWish = cfg.wishlistEnabled !== false;
    $('navBtnWishlist').style.display = showWish ? '' : 'none';
    $('mobBtnWishlist').style.display = showWish ? '' : 'none';

    // Announcement banner
    const annBar = $('sfAnnouncementBar');
    if (cfg.announcement) {
      $('sfAnnouncementText').textContent = cfg.announcement;
      annBar.classList.add('visible');
    } else {
      annBar.classList.remove('visible');
    }

    // Self-signup tab visibility
    $('btnTabSignup').style.display = cfg.selfSignupEnabled !== false ? '' : 'none';
  }

  function syncViewSwitcherButtons() {
    document.querySelectorAll('#sfViewSwitcher .sf-view-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.viewMode === state.viewMode);
    });
    const container = $('sfProductsContainer');
    container.classList.remove('mode-grid', 'mode-list', 'mode-catalog');
    container.classList.add('mode-' + state.viewMode);
  }

  function buildStorefrontImgHtml(rawUrl, altText, extraAttrs) {
    const norm = Engine.normalizeExternalImageUrl(rawUrl);
    if (!norm.url) return '';
    const fbAttr = norm.fallbackUrl ? ' data-fallback-src="' + escapeHtml(norm.fallbackUrl) + '"' : '';
    const extra = extraAttrs ? ' ' + extraAttrs : '';
    return '<img src="' + escapeHtml(norm.url) + '" alt="' + escapeHtml(altText || 'Image') + '" referrerpolicy="no-referrer"' + fbAttr + extra + ' />';
  }

  function getInitials(nameStr) {
    const clean = String(nameStr || '').trim();
    if (!clean) return 'CU';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }

  function renderAvatarIntoElement(el, avatarUrl, nameStr) {
    if (!el) return;
    const norm = Engine.normalizeExternalImageUrl(avatarUrl);
    if (norm.url) {
      el.innerHTML = buildStorefrontImgHtml(norm.url, nameStr || 'Profile Avatar', '');
    } else {
      el.textContent = getInitials(nameStr);
    }
  }

  function renderAuthHeaderBadge() {
    const authBtn = $('btnOpenAuthModal');
    const isCustomerLoggedIn = Boolean(state.currentUser && state.customerDoc);
    const isStaffPreview = Boolean(state.currentUser && !state.customerDoc && state.staffPreviewUser);

    document.body.classList.toggle('sf-is-logged-in', isCustomerLoggedIn || isStaffPreview);
    if (!authBtn) return;

    if (isCustomerLoggedIn) {
      const custName = state.customerDoc.name || (state.userDoc && state.userDoc.name) || 'My Profile';
      const avUrl = state.customerDoc.avatarUrl || (state.userDoc && state.userDoc.avatarUrl) || '';
      const avNorm = Engine.normalizeExternalImageUrl(avUrl);
      const miniAv = avNorm.url
        ? '<span class="sf-mini-avatar">' + buildStorefrontImgHtml(avNorm.url, custName, '') + '</span>'
        : '<span class="sf-mini-avatar">' + escapeHtml(getInitials(custName)) + '</span>';
      authBtn.className = 'sf-account-pill';
      authBtn.innerHTML = miniAv + '<span>' + escapeHtml(custName) + '</span><span class="sf-online-dot" title="Logged in"></span>';
      authBtn.title = 'Open My Profile';
    } else if (isStaffPreview) {
      const stName = state.staffPreviewUser.name || 'Shop Admin';
      authBtn.className = 'sf-account-pill';
      authBtn.innerHTML = '<span class="sf-mini-avatar">' + escapeHtml(getInitials(stName)) + '</span><span>' + escapeHtml(stName) + ' (Admin)</span><span class="sf-online-dot"></span>';
      authBtn.title = 'Open Admin Preview Profile';
    } else {
      authBtn.className = 'sf-btn sf-btn-sm sf-btn-primary';
      authBtn.innerHTML = '<i class="fas fa-user"></i> Login / Sign Up';
      authBtn.title = 'Login or Create Shop Account';
    }
  }

  function renderShopHeader() {
    renderAuthHeaderBadge();
    if (!state.catalog) return;
    const shopName = state.catalog.shopName || 'Online Store';
    const cfg = getConfig();

    document.title = shopName + ' — Online Store & Customer Khata';
    $('sfBrandName').textContent = shopName;
    $('sfHeroShopName').textContent = shopName;
    const tplDef = Engine.getStoreTemplateById ? Engine.getStoreTemplateById(state.activeTemplate) : null;
    if ($('sfHeroHeadline')) {
      $('sfHeroHeadline').textContent = cfg.heroTitle || (tplDef && tplDef.defaultHeroTitle) || 'Find Your Daily Essentials';
    }
    $('signupShopLabel').textContent = shopName;

    $('sfBrandMark').innerHTML = cfg.shopLogoUrl
      ? buildStorefrontImgHtml(cfg.shopLogoUrl, shopName, '')
      : escapeHtml(shopName.slice(0, 2).toUpperCase());

    const metaParts = [];
    if (state.catalog.city) metaParts.push(escapeHtml(state.catalog.city));
    if (state.catalog.address) metaParts.push(escapeHtml(state.catalog.address));
    if (cfg.minOrderAmount > 0) metaParts.push('Min Order: ' + escapeHtml(formatMoney(cfg.minOrderAmount)));
    if (cfg.freeDeliveryAbove > 0) metaParts.push('Free Delivery above ' + escapeHtml(formatMoney(cfg.freeDeliveryAbove)));
    else if (cfg.deliveryFee > 0) metaParts.push('Delivery: ' + escapeHtml(formatMoney(cfg.deliveryFee)));
    else metaParts.push('Cash on Delivery / Shop Khata');

    $('sfShopMetaRow').innerHTML = metaParts.join(' <span aria-hidden="true">·</span> ');

    const waBtn = $('btnContactShopWa');
    if (state.catalog.whatsapp || state.catalog.phone) {
      waBtn.style.display = 'inline-flex';
    } else {
      waBtn.style.display = 'none';
    }

    // Status alert banner
    const banner = $('sfAlertBanner');
    if (isCustomerBlocked()) {
      banner.textContent = 'Your customer ordering account is currently blocked by the shop owner. Please contact the shop via WhatsApp.';
      banner.className = 'sf-alert-banner visible';
    } else if (state.catalog.orderingEnabled === false) {
      banner.textContent = 'Online ordering is temporarily paused by this shop. You can still browse items and review your Khata.';
      banner.className = 'sf-alert-banner warning visible';
    } else {
      banner.className = 'sf-alert-banner';
    }
  }

  function pickCategoryIcon(catName) {
    const low = String(catName || '').toLowerCase();
    if (/fruit|veg|fresh|sabzi|produce/.test(low)) return 'fa-carrot';
    if (/meat|fish|chicken|beef|mutton/.test(low)) return 'fa-drumstick-bite';
    if (/bakery|bread|snack|biscuit|cake/.test(low)) return 'fa-bread-slice';
    if (/dairy|milk|egg|cheese|butter/.test(low)) return 'fa-cheese';
    if (/drink|juice|beverage|tea|coffee|water/.test(low)) return 'fa-mug-hot';
    if (/oil|ghee|spice|masala|rice|atta|flour|pulse|dal/.test(low)) return 'fa-wheat-awn';
    if (/med|pharma|health|care|soap|shampoo/.test(low)) return 'fa-pump-medical';
    if (/mobile|elec|tech|cable|charger/.test(low)) return 'fa-mobile-screen-button';
    if (/book|stat|pen|paper/.test(low)) return 'fa-book-open';
    return 'fa-box-open';
  }

  function renderCategoryTiles() {
    const section = $('sfCategoryTilesSection');
    const grid = $('sfCategoryTilesGrid');
    const totalEl = $('sfTotalItemsCount');
    const toggleBtn = $('btnToggleAllCategories');
    if (!section || !grid) return;

    const cfg = getConfig();
    const items = (state.catalog && Array.isArray(state.catalog.items)) ? state.catalog.items : [];
    const cats = (state.catalog && Array.isArray(state.catalog.categories)) ? state.catalog.categories : [];

    if (totalEl) {
      totalEl.textContent = items.length > 0 ? (items.length + ' Items') : '';
    }

    if (cfg.showCategoryTiles === false || state.activeTemplate === 'classic_clean') {
      section.style.display = 'none';
      return;
    }
    section.style.display = 'block';

    // Map each category to its item count and first available product photo
    const catStats = {};
    items.forEach(function (it) {
      const c = it.category || 'General';
      if (!catStats[c]) catStats[c] = { count: 0, imgSrc: '' };
      catStats[c].count += 1;
      if (!catStats[c].imgSrc) {
        const src = getItemImageSrc(it, false);
        if (src) catStats[c].imgSrc = src;
      }
    });

    const maxVisible = state.showAllCategoryTiles ? cats.length : 7;
    const shownCats = cats.slice(0, maxVisible);
    if (toggleBtn) {
      if (cats.length > 7) {
        toggleBtn.style.display = 'inline-flex';
        toggleBtn.textContent = state.showAllCategoryTiles ? 'Show less' : ('Show all (' + cats.length + ')');
      } else {
        toggleBtn.style.display = 'none';
      }
    }

    const tilesHtml = [
      '<button type="button" class="sf-cat-tile tone-all' + (state.selectedCategory === 'all' && !state.dealsOnly ? ' active' : '') + '" data-tile-category="all">' +
        '<div class="sf-cat-tile-box">' +
          '<i class="fas fa-border-all sf-cat-tile-icon"></i>' +
          (items.length > 0 ? '<span class="sf-cat-tile-count">' + items.length + '</span>' : '') +
        '</div>' +
        '<span class="sf-cat-tile-name">All Products</span>' +
      '</button>'
    ];

    shownCats.forEach(function (cat, idx) {
      const st = catStats[cat] || { count: 0, imgSrc: '' };
      const active = state.selectedCategory === cat ? ' active' : '';
      const tone = 'tone-' + (idx % 6);
      const visual = st.imgSrc
        ? buildStorefrontImgHtml(st.imgSrc, cat, 'loading="lazy"')
        : '<i class="fas ' + pickCategoryIcon(cat) + ' sf-cat-tile-icon"></i>';

      tilesHtml.push(
        '<button type="button" class="sf-cat-tile ' + tone + active + '" data-tile-category="' + escapeHtml(cat) + '">' +
          '<div class="sf-cat-tile-box">' +
            visual +
            (st.count > 0 ? '<span class="sf-cat-tile-count">' + st.count + '</span>' : '') +
          '</div>' +
          '<span class="sf-cat-tile-name">' + escapeHtml(cat) + '</span>' +
        '</button>'
      );
    });

    grid.innerHTML = tilesHtml.join('');
  }

  function renderPromoBanners() {
    const section = $('sfBannersSection');
    const track = $('sfBannersTrack');
    if (!section || !track) return;

    if (state.activeTemplate === 'classic_clean') {
      section.style.display = 'none';
      return;
    }

    const cfg = getConfig();
    const shopName = (state.catalog && state.catalog.shopName) || 'Online Store';
    const items = (state.catalog && Array.isArray(state.catalog.items)) ? state.catalog.items : [];
    const customBanners = (Array.isArray(cfg.promoBanners) ? cfg.promoBanners : []).filter(function (b) {
      return b && b.active !== false;
    });

    let banners = customBanners;
    if (banners.length === 0) {
      const discounted = items.filter(function (it) { return it.mrp && it.mrp > it.salePrice; });
      const maxSavePct = discounted.reduce(function (best, it) {
        const pct = Math.round(((it.mrp - it.salePrice) / it.mrp) * 100);
        return pct > best ? pct : best;
      }, 0);

      banners = [
        {
          id: 'auto_welcome',
          badgeText: maxSavePct > 0 ? ('SAVE UP TO ' + maxSavePct + '%') : 'DIRECT FROM SHOP',
          title: maxSavePct > 0 ? ('Today\'s Special Deals at ' + shopName) : ('Order Online from ' + shopName),
          subtitle: cfg.freeDeliveryAbove > 0
            ? ('Free delivery on orders above ' + formatMoney(cfg.freeDeliveryAbove) + ' · Cash on Delivery & Shop Khata')
            : 'Browse single items, add to cart in 1 tap, and track live delivery & Khata.',
          themeColor: 'emerald',
          imageUrl: '',
          targetCategory: maxSavePct > 0 ? '__deals__' : 'all',
          ctaLabel: maxSavePct > 0 ? 'Shop Deals' : 'Browse All'
        },
        {
          id: 'auto_bulk',
          badgeText: 'FAST ORDERING',
          title: 'Quick Multi-Item Basket',
          subtitle: 'Use "Select Items" to tick multiple products or select all items and add them to cart together.',
          themeColor: 'amber',
          imageUrl: '',
          targetCategory: '__bulk__',
          ctaLabel: 'Select Items'
        }
      ];
    }

    section.style.display = 'block';
    track.innerHTML = banners.map(function (b) {
      const theme = ['emerald', 'amber', 'rose', 'indigo', 'slate'].indexOf(b.themeColor) !== -1 ? b.themeColor : 'emerald';
      const hasImg = Boolean(b.imageUrl);
      const ctaText = b.ctaLabel || (b.targetCategory && b.targetCategory !== 'all' && b.targetCategory !== '__deals__' && b.targetCategory !== '__bulk__'
        ? ('Explore ' + b.targetCategory)
        : 'Order Now');
      return '<article class="sf-banner-card theme-' + theme + '" data-banner-target="' + escapeHtml(b.targetCategory || 'all') + '">' +
        (hasImg ? buildStorefrontImgHtml(b.imageUrl, b.title || 'Offer Banner', 'class="sf-banner-bg-img" loading="lazy"') + '<div class="sf-banner-scrim"></div>' : '<i class="fas fa-basket-shopping sf-banner-decor" aria-hidden="true"></i>') +
        '<div class="sf-banner-content">' +
          (b.badgeText ? '<span class="sf-banner-badge">' + escapeHtml(b.badgeText) + '</span>' : '') +
          '<h3 class="sf-banner-title">' + escapeHtml(b.title || 'Special Offer') + '</h3>' +
          (b.subtitle ? '<p class="sf-banner-sub">' + escapeHtml(b.subtitle) + '</p>' : '') +
        '</div>' +
        '<button type="button" class="sf-banner-cta" data-banner-target="' + escapeHtml(b.targetCategory || 'all') + '">' +
          '<span>' + escapeHtml(ctaText) + '</span><i class="fas fa-arrow-right"></i>' +
        '</button>' +
      '</article>';
    }).join('');
  }

  function renderHotDealsStrip() {
    const section = $('sfDealsSection');
    const track = $('sfDealsTrack');
    const countLbl = $('sfDealsCountLabel');
    if (!section || !track) return;

    const cfg = getConfig();
    const items = (state.catalog && Array.isArray(state.catalog.items)) ? state.catalog.items : [];
    if (cfg.showDealsSection === false || state.activeTemplate === 'classic_clean' || state.searchQuery.trim() !== '') {
      section.style.display = 'none';
      return;
    }

    const dealItems = items.filter(function (it) {
      return it.inStock && ((it.mrp && it.mrp > it.salePrice) || it.featured === true);
    }).sort(function (a, b) {
      const aSave = a.mrp > a.salePrice ? ((a.mrp - a.salePrice) / a.mrp) : 0;
      const bSave = b.mrp > b.salePrice ? ((b.mrp - b.salePrice) / b.mrp) : 0;
      return bSave - aSave;
    }).slice(0, 10);

    if (dealItems.length === 0) {
      section.style.display = 'none';
      return;
    }

    section.style.display = 'block';
    if (countLbl) countLbl.textContent = dealItems.length + ' picks';

    track.innerHTML = dealItems.map(function (it) {
      const id = escapeHtml(it.id);
      const name = escapeHtml(it.name);
      const imgSrc = getItemImageSrc(it, false);
      const hasSavings = it.mrp && it.mrp > it.salePrice;
      const savePct = hasSavings ? Math.round(((it.mrp - it.salePrice) / it.mrp) * 100) : 0;
      const qtyInCart = Number(state.cart[it.id] || 0);
      const mediaHtml = imgSrc
        ? buildStorefrontImgHtml(imgSrc, it.name, 'loading="lazy"')
        : '<i class="fas fa-box-open" style="font-size:24px; color:var(--sf-text-3); opacity:0.5;"></i>';

      return '<article class="sf-deal-card">' +
        '<div class="sf-deal-media" data-quickview="' + id + '">' +
          mediaHtml +
          (savePct > 0
            ? '<span class="sf-corner-tag">' + savePct + '% Off</span>'
            : '<span class="sf-corner-tag featured">Deal</span>') +
        '</div>' +
        '<div class="sf-deal-body">' +
          '<h4 class="sf-deal-name" data-quickview="' + id + '">' + name + '</h4>' +
          '<div class="sf-deal-foot">' +
            '<div>' +
              '<div class="sf-price-main sf-mono" style="font-size:14px;">' + escapeHtml(formatMoney(it.salePrice)) + '</div>' +
              (hasSavings ? '<div class="sf-price-mrp sf-mono" style="font-size:11px;">' + escapeHtml(formatMoney(it.mrp)) + '</div>' : '') +
            '</div>' +
            '<button type="button" class="sf-quick-bag-btn" data-cart-inc="' + id + '" aria-label="Add ' + name + ' to cart" title="Add to Cart">' +
              (qtyInCart > 0 ? '<span class="sf-mono" style="font-size:12px; font-weight:800;">' + qtyInCart + '+</span>' : '<i class="fas fa-shopping-bag"></i>') +
            '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderCategoryBar() {
    const bar = $('sfCategoryBar');
    const cats = (state.catalog && Array.isArray(state.catalog.categories)) ? state.catalog.categories : [];
    const allCats = ['all'].concat(cats);

    bar.innerHTML = allCats.map(function (c) {
      const active = state.selectedCategory === c && !state.dealsOnly ? ' active' : '';
      const label = c === 'all' ? 'All Products' : c;
      return '<button type="button" class="sf-cat-btn' + active + '" data-category="' + escapeHtml(c) + '">' + escapeHtml(label) + '</button>';
    }).join('');
  }

  function syncBulkSelectBar() {
    const bar = $('sfBulkSelectBar');
    const toggleBtn = $('btnToggleBulkSelect');
    const countEl = $('sfBulkSelectedCount');
    const addBtn = $('btnAddBulkToCart');
    if (toggleBtn) {
      toggleBtn.classList.toggle('sf-filter-active', state.bulkSelectMode);
    }
    if (!bar) return;
    bar.classList.toggle('visible', state.bulkSelectMode);
    const ids = Object.keys(state.selectedItemIds).filter(function (k) { return state.selectedItemIds[k]; });
    if (countEl) countEl.textContent = ids.length + ' selected';
    if (addBtn) {
      addBtn.disabled = ids.length === 0;
      addBtn.innerHTML = '<i class="fas fa-cart-plus"></i> Add ' + (ids.length > 0 ? (ids.length + ' ') : '') + 'Selected to Cart';
    }
  }

  function getFilteredItems(sourceItems) {
    const q = state.searchQuery.trim().toLowerCase();
    const list = (Array.isArray(sourceItems) ? sourceItems : []).filter(function (it) {
      if (state.dealsOnly) {
        const isDeal = (it.mrp && it.mrp > it.salePrice) || it.featured === true;
        if (!isDeal) return false;
      }
      if (state.selectedCategory !== 'all' && it.category !== state.selectedCategory) return false;
      if (q) {
        const hay = (it.name + ' ' + it.category + ' ' + (it.description || '') + ' ' + (it.sku || '')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (state.sortBy === 'price_asc') return a.salePrice - b.salePrice;
      if (state.sortBy === 'price_desc') return b.salePrice - a.salePrice;
      if (state.sortBy === 'name_asc') return a.name.localeCompare(b.name);
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return list;
  }

  function buildProductMarkup(it, forceMode, idx) {
    const mode = forceMode || state.viewMode;
    const id = escapeHtml(it.id);
    const name = escapeHtml(it.name);
    const cat = escapeHtml(it.category || 'General');
    const unit = escapeHtml(it.unit || 'Pcs');
    const qtyInCart = Number(state.cart[it.id] || 0);
    const isSaved = state.wishlist.indexOf(it.id) !== -1;
    const isBulkSelected = Boolean(state.bulkSelectMode && state.selectedItemIds[it.id]);
    const showWish = getConfig().wishlistEnabled !== false;
    const imgSrc = getItemImageSrc(it, mode === 'catalog');
    const hasSavings = it.mrp && it.mrp > it.salePrice;
    const savePct = hasSavings ? Math.round(((it.mrp - it.salePrice) / it.mrp) * 100) : 0;
    const toneClass = 'sf-tone-' + ((Number(idx) || 0) % 4);

    const actionHtml = !it.inStock
      ? '<button type="button" class="sf-btn sf-btn-sm" disabled style="width:100%;">Out of Stock</button>'
      : (qtyInCart > 0
          ? '<div class="sf-stepper">' +
              '<button type="button" data-cart-dec="' + id + '" aria-label="Decrease quantity">&minus;</button>' +
              '<span>' + qtyInCart + '</span>' +
              '<button type="button" data-cart-inc="' + id + '" aria-label="Increase quantity">+</button>' +
            '</div>'
          : (mode === 'grid' && state.activeTemplate !== 'classic_clean'
              ? '<div style="display:flex; align-items:center; justify-content:space-between; width:100%; gap:6px;">' +
                  '<div>' +
                    '<div class="sf-price-main sf-mono">' + escapeHtml(formatMoney(it.salePrice)) + '</div>' +
                    (hasSavings ? '<div class="sf-price-mrp sf-mono">' + escapeHtml(formatMoney(it.mrp)) + '</div>' : '') +
                  '</div>' +
                  '<button type="button" class="sf-quick-bag-btn" data-cart-inc="' + id + '" aria-label="Add ' + name + ' to cart" title="Add to Cart"><i class="fas fa-shopping-bag"></i></button>' +
                '</div>'
              : '<button type="button" class="sf-btn sf-btn-sm sf-btn-primary" style="width:100%;" data-cart-inc="' + id + '"><i class="fas fa-plus"></i> Add to Cart</button>'));

    // LAYOUT 2: COMPACT LIST VIEW
    if (mode === 'list') {
      const thumbHtml = imgSrc
        ? buildStorefrontImgHtml(imgSrc, it.name, 'loading="lazy"')
        : '<i class="fas fa-box-open" style="font-size:18px; opacity:0.5;"></i>';

      return '<div class="sf-list-row' + (isBulkSelected ? ' bulk-selected' : '') + '">' +
        (state.bulkSelectMode && it.inStock
          ? '<button type="button" class="sf-btn sf-btn-sm" data-bulk-toggle="' + id + '" style="min-width:38px; padding:0; ' + (isBulkSelected ? 'background:var(--sf-accent);color:#fff;border-color:var(--sf-accent);' : '') + '" aria-label="Select item"><i class="fas fa-check"></i></button>'
          : '') +
        '<div class="sf-list-thumb" data-quickview="' + id + '">' + thumbHtml + '</div>' +
        '<div class="sf-list-info">' +
          '<h3 class="sf-item-name" data-quickview="' + id + '">' + name + '</h3>' +
          '<div class="sf-item-kicker">' +
            '<span>' + cat + '</span><span aria-hidden="true">·</span>' +
            '<span>' + unit + '</span><span aria-hidden="true">·</span>' +
            '<span class="' + (it.inStock ? 'sf-status-active' : 'sf-status-blocked') + '">' + escapeHtml(it.availableQtyLabel || (it.inStock ? 'In Stock' : 'Out of Stock')) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="sf-list-actions">' +
          '<div style="text-align:right;">' +
            '<div class="sf-price-main sf-mono">' + escapeHtml(formatMoney(it.salePrice)) + '</div>' +
            (hasSavings ? '<div class="sf-price-mrp sf-mono">' + escapeHtml(formatMoney(it.mrp)) + '</div>' : '') +
          '</div>' +
          (showWish
            ? '<button type="button" class="sf-btn sf-btn-sm" data-wish-toggle="' + id + '" aria-label="Toggle Wishlist" style="' + (isSaved ? 'color:#dc2626;' : '') + '"><i class="' + (isSaved ? 'fas' : 'far') + ' fa-heart"></i></button>'
            : '') +
          '<div style="width:128px;">' + actionHtml + '</div>' +
        '</div>' +
      '</div>';
    }

    // LAYOUT 1 (GRID) & LAYOUT 3 (HD SHOWCASE CATALOG)
    const mediaHtml = imgSrc
      ? buildStorefrontImgHtml(imgSrc, it.name, 'loading="lazy"')
      : '<div class="sf-media-fallback"><i class="fas fa-box-open" style="font-size:26px; opacity:0.45;"></i><span>' + name + '</span></div>';

    const wishBtnHtml = showWish
      ? '<button type="button" class="sf-wish-btn' + (isSaved ? ' saved' : '') + '" data-wish-toggle="' + id + '" aria-label="Save to Wishlist"><i class="' + (isSaved ? 'fas' : 'far') + ' fa-heart"></i></button>'
      : '';

    const bulkCheckHtml = (state.bulkSelectMode && it.inStock)
      ? '<button type="button" class="sf-card-select-check" data-bulk-toggle="' + id + '" aria-label="Select ' + name + '"><i class="fas fa-check"></i></button>'
      : '';

    const cornerTagHtml = savePct > 0
      ? '<span class="sf-corner-tag">' + savePct + '% Off</span>'
      : (it.featured ? '<span class="sf-corner-tag featured">Featured</span>' : '');

    const inlinePriceHandled = mode === 'grid' && state.activeTemplate !== 'classic_clean' && it.inStock && qtyInCart === 0;

    return '<article class="sf-card ' + toneClass + (state.bulkSelectMode ? ' bulk-mode' : '') + (isBulkSelected ? ' bulk-selected' : '') + '">' +
      '<div class="sf-card-media" data-quickview="' + id + '">' +
        mediaHtml +
        bulkCheckHtml +
        cornerTagHtml +
        wishBtnHtml +
      '</div>' +
      '<div class="sf-card-body">' +
        '<div class="sf-item-kicker">' +
          '<span>' + cat + '</span><span aria-hidden="true">·</span>' +
          '<span>' + unit + '</span>' +
        '</div>' +
        '<h3 class="sf-item-name" data-quickview="' + id + '">' + name + '</h3>' +
        (mode === 'catalog' && it.description
          ? '<p class="sf-item-desc">' + escapeHtml(it.description) + '</p>'
          : '') +
        (inlinePriceHandled
          ? ''
          : '<div class="sf-price-row">' +
              '<span class="sf-price-main sf-mono">' + escapeHtml(formatMoney(it.salePrice)) + '</span>' +
              (hasSavings ? '<span class="sf-price-mrp sf-mono">' + escapeHtml(formatMoney(it.mrp)) + '</span>' : '') +
              (savePct > 0 ? '<span class="sf-price-save">Save ' + savePct + '%</span>' : '') +
            '</div>') +
        '<div class="sf-qty-control">' + actionHtml + '</div>' +
      '</div>' +
    '</article>';
  }

  function renderProducts() {
    const container = $('sfProductsContainer');
    if (!state.catalog || !Array.isArray(state.catalog.items)) return;

    syncViewSwitcherButtons();
    syncBulkSelectBar();

    const dealsBtn = $('btnFilterDealsOnly');
    if (dealsBtn) dealsBtn.classList.toggle('sf-filter-active', state.dealsOnly);

    const headingEl = $('sfCatalogHeading');
    const countEl = $('sfVisibleItemsCount');
    const list = getFilteredItems(state.catalog.items);

    if (headingEl) {
      headingEl.textContent = state.dealsOnly
        ? 'Offers & Special Deals'
        : (state.selectedCategory === 'all' ? 'All Products' : state.selectedCategory);
    }
    if (countEl) {
      countEl.textContent = list.length + (list.length === 1 ? ' item' : ' items');
    }

    if (state.catalog.items.length === 0) {
      const shopName = escapeHtml(state.catalog.shopName || 'this shop');
      const hasWa = Boolean(state.catalog.whatsapp || state.catalog.phone);
      container.innerHTML =
        '<div class="sf-panel-card sf-empty" style="grid-column: 1 / -1; padding: 28px 20px;">' +
          '<i class="fas fa-store" style="font-size: 32px; color: var(--sf-accent); margin-bottom: 10px; display: block;"></i>' +
          '<div style="font-size: 16px; font-weight: 800; color: var(--sf-text); margin-bottom: 6px;">' + shopName + ' catalog is getting ready</div>' +
          '<div style="font-size: 13px; color: var(--sf-text-3); max-width: 420px; margin: 0 auto 14px;">No products have been synced to this online store yet. Ask the shop owner to add stock items and click <strong>Sync Catalog Live</strong>.</div>' +
          (hasWa ? '<button type="button" class="sf-btn sf-btn-primary sf-btn-sm" id="btnEmptyShopWa"><i class="fab fa-whatsapp"></i> Message Shop on WhatsApp</button>' : '') +
        '</div>';
      const emptyWaBtn = $('btnEmptyShopWa');
      if (emptyWaBtn) {
        emptyWaBtn.addEventListener('click', function () {
          const waBtn = $('btnContactShopWa');
          if (waBtn) waBtn.click();
        });
      }
      return;
    }

    if (list.length === 0) {
      container.innerHTML =
        '<div class="sf-empty" style="grid-column: 1 / -1;">' +
          '<div style="margin-bottom: 10px;">No items matched your search or filter.</div>' +
          '<button type="button" class="sf-btn sf-btn-sm" id="btnClearShopFilters"><i class="fas fa-rotate-left"></i> Show All Products</button>' +
        '</div>';
      const resetBtn = $('btnClearShopFilters');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          state.searchQuery = '';
          state.selectedCategory = 'all';
          state.dealsOnly = false;
          if ($('sfSearchInput')) $('sfSearchInput').value = '';
          renderCategoryTiles();
          renderCategoryBar();
          renderHotDealsStrip();
          renderProducts();
        });
      }
      return;
    }

    container.innerHTML = list.map(function (it, idx) {
      return buildProductMarkup(it, state.viewMode, idx);
    }).join('');
  }

  // --------------------------------------------------------------------------
  // PRODUCT QUICK VIEW & HD PHOTO ZOOM MODAL
  // --------------------------------------------------------------------------
  async function openProductQuickView(itemId) {
    const item = state.catalogItemsMap[itemId];
    if (!item) return;

    if (item.imageMediaId && !state.hdMediaCache[item.imageMediaId]) {
      await ensureHdMediaLoaded(item.imageMediaId);
    }
    const imgSrc = getItemImageSrc(item, true);
    const hasSavings = item.mrp && item.mrp > item.salePrice;
    const savePct = hasSavings ? Math.round(((item.mrp - item.salePrice) / item.mrp) * 100) : 0;
    const isSaved = state.wishlist.indexOf(item.id) !== -1;
    const qtyInCart = Number(state.cart[item.id] || 0);

    $('qvTitle').textContent = 'Product Details';
    $('qvBody').innerHTML =
      '<div style="position:relative; width:100%; aspect-ratio:4/3; border-radius:14px; overflow:hidden; background:var(--sf-muted); border:1px solid var(--sf-border); margin-bottom:14px; display:flex; align-items:center; justify-content:center;">' +
        (imgSrc
          ? buildStorefrontImgHtml(imgSrc, item.name, 'style="width:100%;height:100%;object-fit:contain;background:#fff;"')
          : '<div class="sf-media-fallback"><i class="fas fa-box-open" style="font-size:34px; opacity:0.45;"></i><span>No product photo available</span></div>') +
        (savePct > 0 ? '<span class="sf-corner-tag" style="font-size:12px; padding:4px 10px;">' + savePct + '% Off</span>' : '') +
      '</div>' +
      '<div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px;">' +
        '<div style="min-width:0;">' +
          '<h4 class="sf-display" style="font-size:19px; font-weight:800; line-height:1.25;">' + escapeHtml(item.name) + '</h4>' +
          '<div style="font-size:12.5px; color:var(--sf-text-3); margin-top:2px;">' + escapeHtml((state.catalog && state.catalog.shopName) || 'Shop') + '</div>' +
        '</div>' +
        '<div style="text-align:right; flex-shrink:0;">' +
          '<div class="sf-qv-price-chip sf-mono">' + escapeHtml(formatMoney(item.salePrice)) + '</div>' +
          (hasSavings ? '<div class="sf-price-mrp sf-mono" style="margin-top:3px;">' + escapeHtml(formatMoney(item.mrp)) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="sf-qv-specs">' +
        '<div><div class="sf-qv-spec-lbl">Category</div><div class="sf-qv-spec-val">' + escapeHtml(item.category || 'General') + '</div></div>' +
        '<div><div class="sf-qv-spec-lbl">Pack / Unit</div><div class="sf-qv-spec-val">' + escapeHtml(item.unit || 'Pcs') + '</div></div>' +
        '<div><div class="sf-qv-spec-lbl">Availability</div><div class="sf-qv-spec-val ' + (item.inStock ? 'sf-status-active' : 'sf-status-blocked') + '">' + escapeHtml(item.availableQtyLabel || (item.inStock ? 'In Stock' : 'Out of Stock')) + '</div></div>' +
      '</div>' +
      (item.description
        ? '<div style="margin-bottom:16px;"><div style="font-size:12px; font-weight:700; color:var(--sf-text-3); margin-bottom:4px;">Description</div><p style="font-size:13.5px; color:var(--sf-text-2); margin:0; line-height:1.5;">' + escapeHtml(item.description) + '</p></div>'
        : '') +
      '<div style="display:flex; gap:10px; align-items:center;">' +
        (getConfig().wishlistEnabled !== false
          ? '<button type="button" class="sf-btn" id="qvWishBtn" aria-label="Save to wishlist"><i class="' + (isSaved ? 'fas' : 'far') + ' fa-heart" style="' + (isSaved ? 'color:#dc2626;' : '') + '"></i></button>'
          : '') +
        '<button type="button" class="sf-btn sf-btn-primary" style="flex:1; min-height:46px; border-radius:999px; font-size:14px;" id="qvAddBtn"' + (!item.inStock ? ' disabled' : '') + '>' +
          '<i class="fas fa-shopping-bag"></i> ' + (!item.inStock ? 'Out of Stock' : (qtyInCart > 0 ? 'Add Another (' + qtyInCart + ' in Cart)' : 'Add to Cart · ' + formatMoney(item.salePrice))) +
        '</button>' +
      '</div>';

    const wishBtn = $('qvWishBtn');
    if (wishBtn) {
      wishBtn.addEventListener('click', function () {
        handleToggleWishlist(item.id).then(function () { openProductQuickView(item.id); });
      });
    }
    const addBtn = $('qvAddBtn');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        setCartQty(item.id, (state.cart[item.id] || 0) + 1);
        showToast('Added ' + item.name + ' to cart');
        openProductQuickView(item.id);
      });
    }

    openModal('sfProductModal');
  }

  // --------------------------------------------------------------------------
  // WISHLIST, ORDERS, KHATA PREVIEW & PROFILE VIEWS
  // --------------------------------------------------------------------------
  function renderWishlistView() {
    const container = $('sfWishlistContainer');
    const addAllBtn = $('btnAddAllWishlistToCart');
    const savedItems = state.wishlist
      .map(function (id) { return state.catalogItemsMap[id]; })
      .filter(Boolean);

    if (savedItems.length === 0) {
      addAllBtn.style.display = 'none';
      container.innerHTML = '<div class="sf-empty" style="grid-column: 1 / -1;">Your wishlist is empty. Tap the heart icon on any item in the Shop tab to save it for quick repeat orders.</div>';
      return;
    }

    addAllBtn.style.display = 'inline-flex';
    container.innerHTML = savedItems.map(function (it) {
      return buildProductMarkup(it, 'grid');
    }).join('');
  }

  function renderOrdersView() {
    const container = $('sfOrdersContainer');
    if (!state.currentUser || !state.customerDoc) {
      container.innerHTML = '<div class="sf-empty"><div style="margin-bottom:12px;">Sign in to view your online orders and live status updates.</div><button type="button" class="sf-btn sf-btn-primary" id="btnOrdersLoginCta">Login / Sign Up</button></div>';
      const cta = $('btnOrdersLoginCta');
      if (cta) cta.addEventListener('click', function () { openAuthModal('login'); });
      return;
    }

    if (state.myOrders.length === 0) {
      container.innerHTML = '<div class="sf-empty">You have not placed any online orders yet. Browse the Shop tab to place your first order.</div>';
      return;
    }

    container.innerHTML = state.myOrders.map(function (o) {
      const status = String(o.status || 'pending').toLowerCase();
      const statusClass =
        status === 'approved' || status === 'delivered' ? 'sf-status-active' :
        status === 'cancelled' ? 'sf-status-blocked' : 'sf-status-pending';
      const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
      const itemsHtml = (Array.isArray(o.items) ? o.items : []).map(function (it) {
        return '<div style="display:flex; justify-content:space-between; font-size:13px; padding:4px 0;">' +
          '<span>' + escapeHtml(it.name) + ' <span style="color:var(--sf-text-3);">× ' + it.qty + ' ' + escapeHtml(it.unit || '') + '</span></span>' +
          '<span class="sf-mono">' + escapeHtml(formatMoney(it.lineTotal)) + '</span>' +
        '</div>';
      }).join('');

      const adminNoteHtml = o.adminNote
        ? '<div class="sf-admin-note' + (status === 'cancelled' ? ' cancelled' : '') + '">' +
            '<strong>' + (status === 'cancelled' ? 'Cancellation Reason: ' : 'Shop Note: ') + '</strong>' +
            escapeHtml(o.adminNote) +
          '</div>'
        : '';

      const linkedBillBtn = o.linkedBillId
        ? '<button type="button" class="sf-btn sf-btn-sm" data-view-bill="' + escapeHtml(o.linkedBillId) + '"><i class="fas fa-file-invoice"></i> View Bill</button>'
        : '';

      return '<article class="sf-order-card">' +
        '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px; padding-bottom:10px; border-bottom:1px solid var(--sf-border);">' +
          '<div>' +
            '<span class="sf-mono" style="font-weight:700;">' + escapeHtml(o.orderNo || o.id.slice(0, 8)) + '</span>' +
            '<span style="color:var(--sf-text-3); font-size:12px; margin-left:8px;">' + escapeHtml(formatDateShort(o.createdAt)) + '</span>' +
          '</div>' +
          '<div>' +
            '<span class="' + statusClass + '" style="font-size:13px;">' + statusLabel + '</span>' +
            (o.linkedBillNo ? ' <span class="sf-mono" style="font-size:12px; color:var(--sf-text-3);">· Bill ' + escapeHtml(o.linkedBillNo) + '</span>' : '') +
          '</div>' +
        '</div>' +
        itemsHtml +
        (o.deliveryFee > 0
          ? '<div style="display:flex; justify-content:space-between; font-size:12px; color:var(--sf-text-3); padding-top:4px;"><span>Delivery Fee</span><span class="sf-mono">' + escapeHtml(formatMoney(o.deliveryFee)) + '</span></div>'
          : '') +
        adminNoteHtml +
        '<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; margin-top:12px; padding-top:10px; border-top:1px solid var(--sf-border);">' +
          '<div style="font-weight:700;">Total: <span class="sf-mono">' + escapeHtml(formatMoney(o.totalAmount)) + '</span></div>' +
          '<div class="sf-actions-inline">' +
            linkedBillBtn +
            '<button type="button" class="sf-btn sf-btn-sm sf-btn-primary" data-reorder-id="' + escapeHtml(o.id) + '"><i class="fas fa-redo"></i> Reorder</button>' +
            (status === 'pending'
              ? '<button type="button" class="sf-btn sf-btn-sm sf-btn-danger" data-cancel-order="' + escapeHtml(o.id) + '">Cancel Order</button>'
              : '') +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function openBillDetailModal(billId) {
    const bill = state.myBills.find(function (b) { return b.id === billId; });
    if (!bill) {
      showToast('Bill record not found yet. Try refreshing your Khata.');
      return;
    }

    const billNo = bill.billNo || bill.invoiceNo || bill.id.slice(0, 8);
    const grandTotal = Engine.roundMoney(bill.grandTotal !== undefined ? bill.grandTotal : (bill.netTotal !== undefined ? bill.netTotal : (bill.totalAmount !== undefined ? bill.totalAmount : (bill.total || 0))));
    const paidAmount = Engine.roundMoney(bill.paidAmount !== undefined ? bill.paidAmount : (bill.receivedAmount !== undefined ? bill.receivedAmount : (bill.paid || 0)));
    const remaining = Engine.roundMoney(bill.remainingAmount !== undefined ? bill.remainingAmount : (grandTotal - paidAmount));
    const deliveryFee = Engine.roundMoney(bill.deliveryFee || 0);
    const items = Array.isArray(bill.items) ? bill.items : [];

    $('sfBillModalTitle').textContent = 'Bill #' + billNo;
    $('sfBillModalMeta').textContent =
      ((state.catalog && state.catalog.shopName) || 'Shop') +
      ' · ' + formatDateShort(bill.createdAt || bill.date) +
      (bill.customerOrderNo ? ' · Order ' + bill.customerOrderNo : '');

    const rowsHtml = items.length === 0
      ? '<tr><td colspan="4" class="sf-empty" style="padding:18px;">No item lines recorded on this bill.</td></tr>'
      : items.map(function (it) {
          const qty = Engine.roundMoney(it.qty !== undefined ? it.qty : (it.quantity || 0));
          const rate = Engine.roundMoney(it.rate !== undefined ? it.rate : (it.unitPrice !== undefined ? it.unitPrice : (it.salePrice !== undefined ? it.salePrice : (it.price || 0))));
          const lineTotal = Engine.roundMoney(it.lineTotal !== undefined ? it.lineTotal : (it.total !== undefined ? it.total : (qty * rate)));
          return '<tr>' +
            '<td><strong>' + escapeHtml(it.name || it.itemName || 'Item') + '</strong><div style="font-size:11px;color:var(--sf-text-3);">' + escapeHtml(it.unit || it.uom || 'Pcs') + '</div></td>' +
            '<td class="sf-num">' + qty + '</td>' +
            '<td class="sf-num">' + escapeHtml(formatMoney(rate)) + '</td>' +
            '<td class="sf-num" style="font-weight:700;">' + escapeHtml(formatMoney(lineTotal)) + '</td>' +
          '</tr>';
        }).join('');

    const payLabel = remaining <= 0 ? 'Paid' : (paidAmount > 0 ? 'Partial Paid' : 'On Khata (Udhaar)');
    const payClass = remaining <= 0 ? 'sf-status-active' : 'sf-status-pending';

    $('sfBillModalBody').innerHTML =
      '<div class="sf-table-wrap" style="margin-bottom:14px;">' +
        '<table class="sf-table">' +
          '<thead><tr><th>Item</th><th class="sf-num">Qty</th><th class="sf-num">Rate</th><th class="sf-num">Total</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +
      '<div style="border:1px solid var(--sf-border); border-radius:var(--sf-radius-sm); padding:12px 14px; margin-bottom:14px;">' +
        (deliveryFee > 0 ? '<div class="sf-summary-line"><span>Delivery Fee</span><span class="sf-mono">' + escapeHtml(formatMoney(deliveryFee)) + '</span></div>' : '') +
        '<div class="sf-summary-line"><span>Bill Grand Total</span><span class="sf-mono" style="font-weight:700;color:var(--sf-text);">' + escapeHtml(formatMoney(grandTotal)) + '</span></div>' +
        '<div class="sf-summary-line"><span>Amount Paid</span><span class="sf-mono sf-status-active">' + escapeHtml(formatMoney(paidAmount)) + '</span></div>' +
        '<div class="sf-summary-total" style="margin-bottom:4px;"><span>Balance on Bill (' + payLabel + ')</span><span class="sf-mono ' + payClass + '">' + escapeHtml(formatMoney(Math.max(0, remaining))) + '</span></div>' +
        (bill.newBalance !== undefined && bill.newBalance !== null
          ? '<div style="font-size:12px; color:var(--sf-text-3);">Khata Balance After Bill: <strong class="sf-mono">' + escapeHtml(formatMoney(bill.newBalance)) + '</strong></div>'
          : '') +
      '</div>' +
      (bill.adminNote ? '<div class="sf-admin-note" style="margin-bottom:14px;"><strong>Shop Note: </strong>' + escapeHtml(bill.adminNote) + '</div>' : '') +
      '<div class="sf-actions-inline sf-no-print" style="justify-content:flex-end;">' +
        '<button type="button" class="sf-btn sf-btn-sm" id="btnPrintSingleBill"><i class="fas fa-print"></i> Print Bill</button>' +
        '<button type="button" class="sf-btn sf-btn-sm sf-btn-primary" id="btnReorderFromBill"><i class="fas fa-redo"></i> Reorder Items</button>' +
      '</div>';

    const printBtn = $('btnPrintSingleBill');
    if (printBtn) {
      printBtn.addEventListener('click', function () { window.print(); });
    }
    const reorderBtn = $('btnReorderFromBill');
    if (reorderBtn) {
      reorderBtn.addEventListener('click', function () {
        let added = 0;
        items.forEach(function (it) {
          const itemId = it.itemId || it.id || '';
          let catItem = itemId ? state.catalogItemsMap[itemId] : null;
          if (!catItem && it.name && state.catalog && Array.isArray(state.catalog.items)) {
            const targetName = String(it.name).trim().toLowerCase();
            catItem = state.catalog.items.find(function (ci) { return String(ci.name || '').trim().toLowerCase() === targetName; }) || null;
          }
          if (catItem && catItem.inStock) {
            state.cart[catItem.id] = (state.cart[catItem.id] || 0) + Math.max(1, Math.round(Number(it.qty || it.quantity || 1)));
            added += 1;
          }
        });
        saveLocalCart();
        closeModal('sfBillModal');
        if (added > 0) {
          openCartDrawer();
          showToast('Added ' + added + ' items from Bill #' + billNo + ' to cart');
        } else {
          showToast('Items from this bill are currently not available in online stock');
        }
      });
    }

    openModal('sfBillModal');
  }

  function renderKhataPreview() {
    const container = $('sfKhataContainer');
    if (!state.currentUser || !state.customerDoc) {
      container.innerHTML = '<div class="sf-panel-card sf-empty"><div style="margin-bottom:12px;">Sign in to see your Total Purchased, Total Paid, Pending Khata, Bills, and Item-Wise Purchase History.</div><button type="button" class="sf-btn sf-btn-primary" id="btnKhataLoginCta">Login / Sign Up</button></div>';
      const cta = $('btnKhataLoginCta');
      if (cta) cta.addEventListener('click', function () { openAuthModal('login'); });
      return;
    }

    const period = state.khataPeriod || 'all';
    const summary = Engine.computeCustomerLedgerSummary({
      customer: state.customerDoc,
      bills: state.myBills,
      onlineOrders: state.myOrders,
      period: period
    });
    const periodBills = Engine.filterBillsByPeriod(state.myBills, period);
    const q = (state.khataSearch || '').trim().toLowerCase();

    const khataColor =
      summary.khataStatus === 'udhaar' ? 'sf-status-pending' :
      summary.khataStatus === 'advance' ? 'sf-status-active' : '';
    const khataSub =
      summary.khataStatus === 'udhaar' ? 'Pending Udhaar (Baqi)' :
      summary.khataStatus === 'advance' ? 'Advance Credit' : 'Account Settled';

    const periodLabels = { all: 'All Time', this_month: 'This Month', last_90_days: 'Last 90 Days' };
    const shopName = (state.catalog && state.catalog.shopName) || 'Shop';

    // Filter Bills table rows
    const visibleBills = periodBills.filter(function (b) {
      if (!q) return true;
      const hay = [b.billNo, b.invoiceNo, b.customerOrderNo, b.date, b.paymentStatus, b.source].filter(Boolean).join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    // Filter Item-Wise Purchase History rows
    const visibleItems = summary.itemHistory.filter(function (row) {
      if (!q) return true;
      return (String(row.name || '') + ' ' + String(row.unit || '')).toLowerCase().indexOf(q) !== -1;
    });

    const billsTableHtml = visibleBills.length === 0
      ? '<div class="sf-empty" style="padding:24px;">No bills found for this period. Once the shop approves your online orders or creates counter bills, they will appear here automatically.</div>'
      : '<div class="sf-table-wrap"><table class="sf-table">' +
          '<thead><tr>' +
            '<th>Bill # &amp; Date</th>' +
            '<th>Type</th>' +
            '<th class="sf-num">Total</th>' +
            '<th class="sf-num">Paid</th>' +
            '<th class="sf-num">Balance</th>' +
            '<th class="sf-no-print" style="text-align:right;">Action</th>' +
          '</tr></thead><tbody>' +
          visibleBills.map(function (b) {
            const bNo = escapeHtml(b.billNo || b.invoiceNo || b.id.slice(0, 8));
            const total = Engine.roundMoney(b.grandTotal !== undefined ? b.grandTotal : (b.netTotal !== undefined ? b.netTotal : (b.totalAmount !== undefined ? b.totalAmount : (b.total || 0))));
            const paid = Engine.roundMoney(b.paidAmount !== undefined ? b.paidAmount : (b.receivedAmount !== undefined ? b.receivedAmount : (b.paid || 0)));
            const rem = Engine.roundMoney(b.remainingAmount !== undefined ? b.remainingAmount : (total - paid));
            const sourceTxt = b.source === 'customer_portal' ? 'Online Order' : 'Shop Bill';
            const remClass = rem > 0 ? 'sf-status-pending' : 'sf-status-active';
            const itemCnt = Array.isArray(b.items) ? b.items.length : 0;

            return '<tr>' +
              '<td><div class="sf-mono" style="font-weight:700;">' + bNo + '</div><div style="font-size:11px;color:var(--sf-text-3);">' + escapeHtml(formatDateShort(b.createdAt || b.date)) + '</div></td>' +
              '<td><div style="font-size:12px;font-weight:600;">' + sourceTxt + '</div><div style="font-size:11px;color:var(--sf-text-3);">' + itemCnt + ' items</div></td>' +
              '<td class="sf-num" style="font-weight:700;">' + escapeHtml(formatMoney(total)) + '</td>' +
              '<td class="sf-num sf-status-active">' + escapeHtml(formatMoney(paid)) + '</td>' +
              '<td class="sf-num ' + remClass + '">' + escapeHtml(formatMoney(Math.max(0, rem))) + '</td>' +
              '<td class="sf-no-print" style="text-align:right;"><button type="button" class="sf-btn sf-btn-sm" data-view-bill="' + escapeHtml(b.id) + '"><i class="fas fa-eye"></i> View</button></td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>';

    const itemsTableHtml = visibleItems.length === 0
      ? '<div class="sf-empty" style="padding:24px;">No purchased items recorded in this period yet.</div>'
      : '<div class="sf-table-wrap"><table class="sf-table">' +
          '<thead><tr>' +
            '<th>Item Name</th>' +
            '<th class="sf-num">Total Qty</th>' +
            '<th class="sf-num">Orders</th>' +
            '<th class="sf-num">Avg Rate</th>' +
            '<th class="sf-num">Total Spent</th>' +
            '<th class="sf-no-print" style="text-align:right;">Quick Buy</th>' +
          '</tr></thead><tbody>' +
          visibleItems.map(function (row) {
            let matchCatItem = null;
            if (state.catalog && Array.isArray(state.catalog.items)) {
              const target = String(row.name || '').trim().toLowerCase();
              matchCatItem = state.catalog.items.find(function (ci) {
                return String(ci.name || '').trim().toLowerCase() === target && ci.inStock;
              }) || null;
            }
            const quickBuyBtn = matchCatItem
              ? '<button type="button" class="sf-btn sf-btn-sm sf-btn-primary" data-khata-buy="' + escapeHtml(matchCatItem.id) + '"><i class="fas fa-cart-plus"></i> Add</button>'
              : '<span style="font-size:11px;color:var(--sf-text-3);">—</span>';

            return '<tr>' +
              '<td><div style="font-weight:700;">' + escapeHtml(row.name) + '</div><div style="font-size:11px;color:var(--sf-text-3);">' + escapeHtml(row.unit) + (row.lastPurchasedAt ? ' · Last: ' + escapeHtml(formatDateShort(row.lastPurchasedAt)) : '') + '</div></td>' +
              '<td class="sf-num">' + row.totalQty + ' ' + escapeHtml(row.unit) + '</td>' +
              '<td class="sf-num">' + row.orderCount + '</td>' +
              '<td class="sf-num">' + escapeHtml(formatMoney(row.avgPrice)) + '</td>' +
              '<td class="sf-num" style="font-weight:700;">' + escapeHtml(formatMoney(row.totalSpent)) + '</td>' +
              '<td class="sf-no-print" style="text-align:right;">' + quickBuyBtn + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>';

    container.innerHTML =
      '<div class="sf-print-only" style="margin-bottom:16px; padding-bottom:12px; border-bottom:2px solid #0f172a;">' +
        '<div style="font-size:20px; font-weight:800;">' + escapeHtml(shopName) + ' — Customer Khata Statement</div>' +
        '<div style="font-size:13px; margin-top:4px;">Customer: <strong>' + escapeHtml(state.customerDoc.name || 'Customer') + '</strong> · Phone: ' + escapeHtml(state.customerDoc.phone || state.customerDoc.mobile || '—') + ' · Period: <strong>' + escapeHtml(periodLabels[period] || 'All Time') + '</strong> · Printed: ' + escapeHtml(formatDateShort(new Date().toISOString())) + '</div>' +
      '</div>' +

      '<div class="sf-panel-card sf-no-print">' +
        '<div class="sf-ledger-header" style="margin-bottom:0;">' +
          '<div>' +
            '<h2 class="sf-display" style="font-size:19px; font-weight:800;">My Purchase &amp; Khata Ledger (میرا کھاتہ)</h2>' +
            '<div style="font-size:13px; color:var(--sf-text-3);">Live purchase summary, official bills, pending balance, and item-wise buying history.</div>' +
          '</div>' +
          '<div class="sf-actions-inline">' +
            '<button type="button" class="sf-btn sf-btn-sm" data-khata-action="refresh"><i class="fas fa-rotate"></i> Refresh</button>' +
            '<button type="button" class="sf-btn sf-btn-sm" data-khata-action="whatsapp"><i class="fab fa-whatsapp"></i> WhatsApp Statement</button>' +
            '<button type="button" class="sf-btn sf-btn-sm sf-btn-primary" data-khata-action="print"><i class="fas fa-print"></i> Print / PDF</button>' +
          '</div>' +
        '</div>' +
        '<div style="margin-top:14px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">' +
          '<div class="sf-segmented" role="group" aria-label="Ledger Period">' +
            '<button type="button" class="sf-seg-btn' + (period === 'all' ? ' active' : '') + '" data-khata-period="all">All Time</button>' +
            '<button type="button" class="sf-seg-btn' + (period === 'this_month' ? ' active' : '') + '" data-khata-period="this_month">This Month</button>' +
            '<button type="button" class="sf-seg-btn' + (period === 'last_90_days' ? ' active' : '') + '" data-khata-period="last_90_days">Last 90 Days</button>' +
          '</div>' +
          '<div style="font-size:12px; color:var(--sf-text-3);">Showing: <strong>' + escapeHtml(periodLabels[period] || 'All Time') + '</strong> · ' + summary.totalBillsCount + ' Bills · ' + summary.onlineOrdersCount + ' Online Orders</div>' +
        '</div>' +
      '</div>' +

      '<div class="sf-kpi-row">' +
        '<div class="sf-kpi-box"><div class="sf-kpi-label">Total Purchased (کل خریداری)</div><div class="sf-kpi-val sf-mono">' + escapeHtml(formatMoney(summary.totalPurchased)) + '</div></div>' +
        '<div class="sf-kpi-box"><div class="sf-kpi-label">Total Paid (کل ادائیگی)</div><div class="sf-kpi-val sf-mono sf-status-active">' + escapeHtml(formatMoney(summary.totalPaid)) + '</div></div>' +
        '<div class="sf-kpi-box"><div class="sf-kpi-label">Pending Khata (' + khataSub + ')</div><div class="sf-kpi-val sf-mono ' + khataColor + '">' + escapeHtml(formatMoney(Math.abs(summary.pendingKhata))) + '</div></div>' +
        '<div class="sf-kpi-box"><div class="sf-kpi-label">Bills / Online Orders</div><div class="sf-kpi-val sf-mono">' + summary.totalBillsCount + ' <span style="font-size:13px;font-weight:500;color:var(--sf-text-3);">/ ' + summary.onlineOrdersCount + '</span></div></div>' +
      '</div>' +

      '<div class="sf-panel-card">' +
        '<div class="sf-ledger-header sf-no-print">' +
          '<div class="sf-segmented" role="tablist" aria-label="Ledger Breakdown">' +
            '<button type="button" class="sf-seg-btn' + (state.khataSubTab === 'bills' ? ' active' : '') + '" data-khata-tab="bills"><i class="fas fa-file-invoice"></i> Bills &amp; Receipts (' + periodBills.length + ')</button>' +
            '<button type="button" class="sf-seg-btn' + (state.khataSubTab === 'items' ? ' active' : '') + '" data-khata-tab="items"><i class="fas fa-boxes-stacked"></i> Item-Wise History (' + summary.itemHistory.length + ')</button>' +
          '</div>' +
          '<input type="search" class="sf-input" id="sfKhataSearchInput" value="' + escapeHtml(state.khataSearch) + '" placeholder="' + (state.khataSubTab === 'bills' ? 'Search bill #, order #...' : 'Search purchased item...') + '" style="min-width:220px; min-height:38px; font-size:13px;" />' +
        '</div>' +
        (state.khataSubTab === 'items' ? itemsTableHtml : billsTableHtml) +
      '</div>';

    const searchEl = $('sfKhataSearchInput');
    if (searchEl) {
      searchEl.addEventListener('input', function (ev) {
        state.khataSearch = ev.target.value || '';
        const cursorPos = ev.target.selectionStart;
        renderKhataPreview();
        const refocused = $('sfKhataSearchInput');
        if (refocused) {
          refocused.focus();
          if (typeof cursorPos === 'number') refocused.setSelectionRange(cursorPos, cursorPos);
        }
      });
    }
  }

  function renderProfileView() {
    const guestBox = $('sfProfileGuestBox');
    const staffBox = $('sfProfileStaffBox');
    const formCard = $('sfProfileFormCard');

    if (state.currentUser && state.customerDoc) {
      guestBox.style.display = 'none';
      if (staffBox) staffBox.style.display = 'none';
      formCard.style.display = 'block';

      const c = state.customerDoc;
      const displayName = c.name || (state.userDoc && state.userDoc.name) || 'Shop Customer';
      const activeAvatar = state.pendingAvatarUrl !== null ? state.pendingAvatarUrl : (c.avatarUrl || '');

      if ($('sfProfileDisplayName')) $('sfProfileDisplayName').textContent = displayName;
      renderAvatarIntoElement($('profAvatarPreview'), activeAvatar, displayName);
      if ($('profAvatarUrl')) {
        $('profAvatarUrl').value = activeAvatar && activeAvatar.startsWith('http') ? activeAvatar : '';
      }

      // Update Quick Avatar Preset buttons with customer's initials
      const init = getInitials(displayName);
      document.querySelectorAll('#sfAvatarPresets .sf-avatar-preset-btn').forEach(function (b) {
        b.textContent = init;
      });

      $('sfProfileMetaLine').textContent =
        'Linked to ' + ((state.catalog && state.catalog.shopName) || 'Shop') +
        (c.portalLoginId ? ' · Login: ' + c.portalLoginId : (c.phone ? ' · ' + c.phone : ''));

      if ($('sfProfStatOrders')) $('sfProfStatOrders').textContent = String((state.myOrders || []).length);
      if ($('sfProfStatWishlist')) $('sfProfStatWishlist').textContent = String((state.wishlist || []).length);
      if ($('sfProfStatKhata')) {
        const bal = Engine.roundMoney(c.balance || 0);
        $('sfProfStatKhata').textContent = formatMoney(Math.abs(bal)) + (bal > 0 ? ' Due' : (bal < 0 ? ' Adv' : ''));
      }

      $('profName').value = c.name || '';
      $('profPhone').value = c.phone || c.mobile || '';
      $('profEmail').value = c.email || '';
      $('profCity').value = c.city || '';
      $('profAddress').value = c.address || '';
      $('profDeliveryNote').value = c.deliveryInstructions || '';
      $('profPreferredView').value = Engine.normalizeViewMode(c.preferredViewMode || state.viewMode);

      const editable = getConfig().profileEditEnabled !== false;
      $('btnSaveProfile').style.display = editable ? 'inline-flex' : 'none';
      return;
    }

    if (state.currentUser && state.staffPreviewUser) {
      guestBox.style.display = 'none';
      formCard.style.display = 'none';
      if (staffBox) {
        staffBox.style.display = 'block';
        const stName = state.staffPreviewUser.name || 'Shop Admin';
        const stRole = String(state.staffPreviewUser.role || 'owner').toUpperCase();
        if ($('sfStaffDisplayName')) $('sfStaffDisplayName').textContent = stName;
        if ($('sfStaffRoleLabel')) $('sfStaffRoleLabel').textContent = 'Logged In · ' + stRole + ' Preview';
        if ($('sfStaffEmailLabel')) $('sfStaffEmailLabel').textContent = state.staffPreviewUser.email || state.currentUser.email || '';
        renderAvatarIntoElement($('sfStaffAvatarBox'), state.staffPreviewUser.avatarUrl || '', stName);
      }
      return;
    }

    guestBox.style.display = 'block';
    if (staffBox) staffBox.style.display = 'none';
    formCard.style.display = 'none';
  }

  function generatePresetAvatarDataUrl(colorHex, initials) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 160;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = colorHex || '#059669';
      ctx.fillRect(0, 0, 160, 160);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.arc(130, 28, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials || 'CU', 80, 84);
      return canvas.toDataURL('image/png');
    } catch (_) {
      return '';
    }
  }

  function compressAvatarFileToDataUrl(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('Could not read image file.')); };
      reader.onload = function (ev) {
        const img = new Image();
        img.onerror = function () { reject(new Error('Invalid image file.')); };
        img.onload = function () {
          const size = 220;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          let dataUrl = canvas.toDataURL('image/webp', 0.82);
          if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          }
          resolve(dataUrl);
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function persistCustomerAvatarInstant(newAvatarUrl, successLabel) {
    if (!state.customerDoc || !state.customerDoc.id) return;
    const safeAvatar = newAvatarUrl ? Engine.sanitizeSafeImageUrl(newAvatarUrl) : '';
    if (newAvatarUrl && !safeAvatar) {
      if ($('profAvatarHint')) {
        $('profAvatarHint').style.color = '#dc2626';
        $('profAvatarHint').textContent = 'Invalid image link. Please paste a valid Google Drive or HTTPS image URL.';
      }
      return;
    }
    const nowIso = new Date().toISOString();
    await db.collection('customers').doc(state.customerDoc.id).update({
      avatarUrl: safeAvatar,
      updatedAt: nowIso
    });
    if (state.currentUser && state.currentUser.uid) {
      db.collection('users').doc(state.currentUser.uid).set({
        avatarUrl: safeAvatar,
        updatedAt: nowIso
      }, { merge: true }).catch(function () {});
    }
    state.customerDoc.avatarUrl = safeAvatar;
    if (state.userDoc) state.userDoc.avatarUrl = safeAvatar;
    state.pendingAvatarUrl = null;
    renderAuthHeaderBadge();
    renderProfileView();
    if ($('profAvatarHint')) {
      $('profAvatarHint').style.color = '#059669';
      $('profAvatarHint').textContent = successLabel || 'Profile avatar updated!';
    }
    showToast(successLabel || 'Profile avatar updated!');
  }

  // --------------------------------------------------------------------------
  // CART DRAWER & CHECKOUT SUBMISSION
  // --------------------------------------------------------------------------
  function renderCartDrawer() {
    const stats = getCartStats();
    const body = $('sfCartItemsBody');
    const cfg = getConfig();

    if (stats.rows.length === 0) {
      body.innerHTML = '<div class="sf-empty">Your basket is empty. Add items from the shop catalog to place an online order.</div>';
    } else {
      body.innerHTML = stats.rows.map(function (r) {
        const id = escapeHtml(r.item.id);
        return '<div class="sf-cart-item">' +
          '<div style="flex:1; min-width:0;">' +
            '<div style="font-weight:700; font-size:14px;">' + escapeHtml(r.item.name) + '</div>' +
            '<div class="sf-mono" style="font-size:12px; color:var(--sf-text-3);">' + escapeHtml(formatMoney(r.item.salePrice)) + ' × ' + r.qty + ' = ' + escapeHtml(formatMoney(r.lineTotal)) + '</div>' +
          '</div>' +
          '<div class="sf-stepper" style="width:112px;">' +
            '<button type="button" data-cart-dec="' + id + '">&minus;</button>' +
            '<span>' + r.qty + '</span>' +
            '<button type="button" data-cart-inc="' + id + '">+</button>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    $('cartSubtotalVal').textContent = formatMoney(stats.subtotal);
    $('cartDeliveryVal').textContent = stats.deliveryFee > 0 ? formatMoney(stats.deliveryFee) : 'Free';
    $('cartGrandTotalVal').textContent = formatMoney(stats.grandTotal);

    const progEl = $('sfDeliveryProgressNote');
    if (cfg.freeDeliveryAbove > 0 && stats.rows.length > 0) {
      const remaining = Engine.roundMoney(cfg.freeDeliveryAbove - stats.subtotal);
      progEl.textContent = remaining > 0
        ? 'Add ' + formatMoney(remaining) + ' more for FREE delivery!'
        : 'You unlocked FREE delivery on this order!';
    } else {
      progEl.textContent = '';
    }

    if (state.customerDoc) {
      if (!$('checkoutAddress').value && state.customerDoc.address) {
        $('checkoutAddress').value = state.customerDoc.address;
      }
      if (!$('checkoutNote').value && state.customerDoc.deliveryInstructions) {
        $('checkoutNote').value = state.customerDoc.deliveryInstructions;
      }
    }

    updateCartCounters();
  }

  async function handlePlaceOnlineOrder() {
    const stats = getCartStats();
    if (stats.rows.length === 0) {
      showToast('Add at least one item to place an order');
      return;
    }

    if (!state.catalog || state.catalog.orderingEnabled === false) {
      Swal.fire('Ordering Paused', 'This shop has temporarily paused online ordering.', 'info');
      return;
    }

    if (!state.currentUser || !state.customerDoc) {
      state.pendingCheckoutAfterAuth = true;
      closeCartDrawer();
      openAuthModal('login');
      showToast('Please sign in or create your shop account to place this order');
      return;
    }

    if (isCustomerBlocked()) {
      Swal.fire('Account Blocked', 'Your account is blocked by the shop owner. Please contact the shop.', 'error');
      return;
    }

    const cfg = getConfig();
    if (cfg.minOrderAmount > 0 && stats.subtotal < cfg.minOrderAmount) {
      Swal.fire('Minimum Order Required', 'Minimum online order amount for this shop is ' + formatMoney(cfg.minOrderAmount) + '.', 'warning');
      return;
    }

    const btn = $('btnPlaceOnlineOrder');
    btn.disabled = true;

    try {
      const itemsInput = stats.rows.map(function (r) {
        return { itemId: r.item.id, qty: r.qty };
      });
      const built = Engine.buildCustomerOrderPayload({
        agencyId: state.agencyId,
        customer: state.customerDoc,
        customerUid: state.currentUser.uid,
        items: itemsInput,
        catalogItemsMap: state.catalogItemsMap,
        deliveryAddress: $('checkoutAddress').value || state.customerDoc.address || '',
        deliveryNote: $('checkoutNote').value || '',
        phone: state.customerDoc.phone || state.customerDoc.mobile || '',
        nowIso: new Date().toISOString()
      });

      if (!built.valid) {
        throw new Error(built.error || 'Could not validate order.');
      }

      if (stats.deliveryFee > 0) {
        built.order.deliveryFee = stats.deliveryFee;
        built.order.totalAmount = Engine.roundMoney(built.order.totalAmount + stats.deliveryFee);
      }

      const ref = await db.collection('customer_orders').add(built.order);
      state.myOrders.unshift(Object.assign({ id: ref.id }, built.order));
      state.cart = {};
      saveLocalCart();
      closeCartDrawer();
      renderProducts();
      renderOrdersView();
      switchNav('orders');

      const waPhone = (state.catalog && (state.catalog.whatsapp || state.catalog.phone)) || '';
      const orderSummaryMsg =
        'Assalam-o-Alaikum! New Online Order #' + built.order.orderNo + '\n' +
        'Customer: ' + built.order.customerName + '\n' +
        'Items: ' + built.order.itemCount + ' (' + formatMoney(built.order.totalAmount) + ')\n' +
        'Address: ' + (built.order.deliveryAddress || 'Shop Pickup');

      const conf = await Swal.fire({
        title: 'Order Placed Successfully!',
        text: 'Order #' + built.order.orderNo + ' (' + formatMoney(built.order.totalAmount) + ') has been sent to ' + (state.catalog.shopName || 'the shop') + '.',
        icon: 'success',
        showCancelButton: Boolean(waPhone),
        confirmButtonColor: '#059669',
        confirmButtonText: waPhone ? 'Notify Shop on WhatsApp' : 'Track Order',
        cancelButtonText: 'Close'
      });

      if (waPhone && conf.isConfirmed) {
        openExternalLink(Engine.buildWhatsAppShareUrl(waPhone, orderSummaryMsg));
      }
    } catch (err) {
      Swal.fire('Order Error', err.message || 'Could not submit online order.', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  // --------------------------------------------------------------------------
  // DUAL AUTH (MOBILE/EMAIL LOGIN + INSTANT SELF-SIGNUP)
  // --------------------------------------------------------------------------
  function openAuthModal(tab) {
    const mode = tab === 'signup' && getConfig().selfSignupEnabled !== false ? 'signup' : 'login';
    document.querySelectorAll('.sf-auth-tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.authTab === mode);
    });
    $('sfLoginForm').style.display = mode === 'login' ? 'block' : 'none';
    $('sfSignupForm').style.display = mode === 'signup' ? 'block' : 'none';
    openModal('sfAuthModal');
  }

  async function handleLoginSubmit(ev) {
    ev.preventDefault();
    const btn = $('btnSubmitLogin');
    btn.disabled = true;
    state.isAuthSubmitting = true;

    try {
      const rawId = $('loginIdentifier').value.trim();
      const password = $('loginPassword').value;
      const resolved = Engine.resolvePortalAuthEmail(rawId, state.agencyId);
      if (!resolved.valid) throw new Error(resolved.error);
      if (resolved.mode === 'phone' && !state.agencyId) {
        throw new Error('Please open your specific shop link before signing in with a mobile number.');
      }

      const cred = await auth.signInWithEmailAndPassword(resolved.authEmail, password);
      state.currentUser = cred.user;
      await loadLoggedInCustomerData(cred.user);
      closeModal('sfAuthModal');
      const welcomeName = (state.customerDoc && state.customerDoc.name) || (state.staffPreviewUser && state.staffPreviewUser.name) || '';
      showToast(welcomeName ? 'Welcome back, ' + welcomeName + '!' : 'Signed in successfully');
    } catch (err) {
      let msg = err.message || 'Invalid credentials.';
      if (err && (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found')) {
        msg = 'Incorrect mobile number/email or password for this shop.';
      }
      Swal.fire('Sign In Failed', msg, 'error');
    } finally {
      state.isAuthSubmitting = false;
      btn.disabled = false;
    }
  }

  async function handleSignupSubmit(ev) {
    ev.preventDefault();
    if (!state.agencyId) {
      Swal.fire('Shop Required', 'Open a specific shop link (?shop=SHOP_ID) to create a customer account.', 'warning');
      return;
    }
    if (getConfig().selfSignupEnabled === false) {
      Swal.fire('Registration Closed', 'New self-registration is disabled by this shop. Please contact the shop owner.', 'info');
      return;
    }

    const btn = $('btnSubmitSignup');
    btn.disabled = true;
    state.isAuthSubmitting = true;

    try {
      const name = Engine.sanitizeText($('signupName').value, 100);
      const phone = Engine.sanitizeText($('signupPhone').value, 30);
      const email = Engine.normalizeEmail($('signupEmail').value);
      const address = Engine.sanitizeText($('signupAddress').value, 260);
      const method = $('signupLoginMethod').value;
      const password = $('signupPassword').value;

      const loginRaw = method === 'email' ? email : phone;
      const resolved = Engine.resolvePortalAuthEmail(loginRaw, state.agencyId);
      if (!resolved.valid) throw new Error(resolved.error);
      if (password.length < 6) throw new Error('Password must be at least 6 characters.');

      // 1. Create Firebase Auth user
      const cred = await auth.createUserWithEmailAndPassword(resolved.authEmail, password);
      const uid = cred.user.uid;
      const nowIso = new Date().toISOString();
      const loginDisplay = resolved.mode === 'phone' ? phone : resolved.authEmail;

      // 2. Match against existing Admin-created customers in this shop (prevents duplicate Khata!)
      let matchedCust = null;
      try {
        const existingSnap = await db.collection('customers').where('agencyId', '==', state.agencyId).get();
        const existingList = [];
        existingSnap.forEach(function (d) {
          existingList.push(Object.assign({ id: d.id }, d.data()));
        });
        const match = Engine.matchExistingCustomer(existingList, {
          agencyId: state.agencyId,
          phone: phone,
          email: email
        });
        if (match.matched && match.customer && !match.customer.portalUid) {
          matchedCust = match.customer;
        }
      } catch (eMatch) {
        console.info('Customer duplicate match check skipped:', eMatch && eMatch.message);
      }

      // Merge any guest wishlist items
      const guestWish = loadGuestWishlist();
      const mergedWish = Array.from(new Set(
        guestWish.concat(Array.isArray(matchedCust && matchedCust.wishlist) ? matchedCust.wishlist : [])
      )).slice(0, 200);

      const custRef = matchedCust
        ? db.collection('customers').doc(matchedCust.id)
        : db.collection('customers').doc();

      const customerPayload = {
        agencyId: state.agencyId,
        name: name,
        phone: phone,
        email: email,
        address: address,
        portalEnabled: true,
        portalStatus: 'active',
        portalUid: uid,
        portalLoginId: loginDisplay,
        portalAuthEmail: resolved.authEmail,
        portalLoginMode: resolved.mode,
        preferredViewMode: state.viewMode,
        wishlist: mergedWish,
        registrationSource: matchedCust ? (matchedCust.registrationSource || 'admin_existing') : 'self_signup',
        updatedAt: nowIso
      };

      if (matchedCust) {
        await custRef.update(customerPayload);
      } else {
        customerPayload.balance = 0;
        customerPayload.createdAt = nowIso;
        await custRef.set(customerPayload);
      }

      const userPayload = {
        uid: uid,
        name: name,
        email: resolved.authEmail,
        contactEmail: email,
        phone: phone,
        role: 'customer',
        agencyId: state.agencyId,
        customerId: custRef.id,
        status: 'active',
        createdBy: 'self_signup',
        createdAt: nowIso
      };
      await db.collection('users').doc(uid).set(userPayload);

      // Immediately hydrate in-memory session & reload full customer ledger (eliminates onAuthStateChanged race)
      state.currentUser = cred.user;
      state.userDoc = userPayload;
      state.customerDoc = Object.assign({ id: custRef.id, balance: matchedCust ? (matchedCust.balance || 0) : 0 }, customerPayload);
      state.staffPreviewUser = null;
      await loadLoggedInCustomerData(cred.user);

      closeModal('sfAuthModal');
      showToast('Welcome ' + name + '! Your account is active and ready to order.');
    } catch (err) {
      let msg = err.message || 'Could not create account.';
      if (err && err.code === 'auth/email-already-in-use') {
        msg = 'An account with this mobile number or email already exists for this shop. Please use Existing Login instead.';
      }
      Swal.fire('Sign Up Error', msg, 'error');
    } finally {
      state.isAuthSubmitting = false;
      btn.disabled = false;
    }
  }

  async function loadLoggedInCustomerData(user) {
    if (!user || !user.uid) return;
    try {
      let uSnap = await db.collection('users').doc(user.uid).get();
      // Retry once briefly if user doc write is still propagating
      if (!uSnap.exists) {
        await new Promise(function (resolve) { setTimeout(resolve, 650); });
        uSnap = await db.collection('users').doc(user.uid).get();
      }

      let uData = uSnap.exists ? (uSnap.data() || {}) : null;

      // Auto-recover if a customer authenticated via portal but their users doc wasn't found yet
      if (!uData) {
        const lookupByUid = await db.collection('customers').where('portalUid', '==', user.uid).limit(1).get().catch(function () { return null; });
        if (lookupByUid && !lookupByUid.empty) {
          const foundDoc = lookupByUid.docs[0];
          const foundData = foundDoc.data() || {};
          uData = {
            uid: user.uid,
            name: foundData.name || 'Customer',
            phone: foundData.phone || '',
            email: user.email || '',
            role: 'customer',
            agencyId: foundData.agencyId || state.agencyId,
            customerId: foundDoc.id,
            status: 'active'
          };
          db.collection('users').doc(user.uid).set(uData, { merge: true }).catch(function () {});
        } else {
          state.staffPreviewUser = {
            uid: user.uid,
            name: user.displayName || (user.email ? user.email.split('@')[0] : 'Account'),
            email: user.email || '',
            role: 'account'
          };
          state.customerDoc = null;
          renderShopHeader();
          renderProfileView();
          return;
        }
      }

      state.userDoc = uData;

      if (String(uData.role || '').toLowerCase() !== 'customer') {
        // Shop admin/staff previewing storefront — display clear Admin Preview state instead of "Login / Sign Up"
        state.staffPreviewUser = uData;
        state.customerDoc = null;
        renderShopHeader();
        renderProfileView();
        return;
      }

      state.staffPreviewUser = null;

      // Ensure catalog matches the customer's linked shop
      if (uData.agencyId && uData.agencyId !== state.agencyId) {
        await loadPublicShopCatalog(uData.agencyId);
      }

      // Resolve linked customer record (direct ID first, then portalUid fallback, then safe self-heal)
      let resolvedCust = null;
      if (uData.customerId) {
        const cSnap = await db.collection('customers').doc(uData.customerId).get().catch(function () { return null; });
        if (cSnap && cSnap.exists) {
          resolvedCust = Object.assign({ id: cSnap.id }, cSnap.data());
        }
      }
      if (!resolvedCust) {
        const qSnap = await db.collection('customers').where('portalUid', '==', user.uid).limit(1).get().catch(function () { return null; });
        if (qSnap && !qSnap.empty) {
          const d0 = qSnap.docs[0];
          resolvedCust = Object.assign({ id: d0.id }, d0.data());
          db.collection('users').doc(user.uid).set({ customerId: d0.id }, { merge: true }).catch(function () {});
        }
      }
      if (!resolvedCust && (uData.agencyId || state.agencyId)) {
        const nowIso = new Date().toISOString();
        const healRef = db.collection('customers').doc();
        const healData = {
          agencyId: uData.agencyId || state.agencyId,
          name: uData.name || 'Shop Customer',
          phone: uData.phone || '',
          email: uData.contactEmail || (Engine.isSyntheticPortalEmail(user.email) ? '' : (user.email || '')),
          address: '',
          balance: 0,
          portalEnabled: true,
          portalStatus: 'active',
          portalUid: user.uid,
          portalLoginId: uData.phone || user.email || '',
          portalAuthEmail: user.email || '',
          createdAt: nowIso,
          updatedAt: nowIso
        };
        await healRef.set(healData).catch(function () {});
        db.collection('users').doc(user.uid).set({ customerId: healRef.id }, { merge: true }).catch(function () {});
        resolvedCust = Object.assign({ id: healRef.id }, healData);
      }

      if (resolvedCust) {
        state.customerDoc = resolvedCust;
        const guestWish = loadGuestWishlist();
        const serverWish = Array.isArray(state.customerDoc.wishlist) ? state.customerDoc.wishlist : [];
        state.wishlist = Array.from(new Set(serverWish.concat(guestWish))).slice(0, 200);
      }

      // Load this customer's own online orders & bills only
      if (state.customerDoc && state.customerDoc.id) {
        const [ordSnap, billSnap] = await Promise.all([
          db.collection('customer_orders').where('customerId', '==', state.customerDoc.id).get().catch(function () { return null; }),
          db.collection('bills').where('customerId', '==', state.customerDoc.id).get().catch(function () { return null; })
        ]);

        state.myOrders = [];
        if (ordSnap && !ordSnap.empty) {
          ordSnap.forEach(function (d) {
            const data = d.data() || {};
            if (!state.agencyId || data.agencyId === state.agencyId) {
              state.myOrders.push(Object.assign({ id: d.id }, data));
            }
          });
        }
        state.myOrders.sort(function (a, b) {
          return Engine.parseFlexibleTimestampMs(b.createdAt) - Engine.parseFlexibleTimestampMs(a.createdAt);
        });

        state.myBills = [];
        if (billSnap && !billSnap.empty) {
          billSnap.forEach(function (d) {
            const data = d.data() || {};
            if (!state.agencyId || data.agencyId === state.agencyId) {
              state.myBills.push(Object.assign({ id: d.id }, data));
            }
          });
        }
      }

      applyStorefrontConfig();
      renderShopHeader();
      renderProducts();
      renderWishlistView();
      renderOrdersView();
      renderKhataPreview();
      renderProfileView();

      if (state.pendingCheckoutAfterAuth) {
        state.pendingCheckoutAfterAuth = false;
        openCartDrawer();
      }
    } catch (err) {
      console.error('Customer session load error:', err);
      renderAuthHeaderBadge();
      renderProfileView();
    }
  }

  // --------------------------------------------------------------------------
  // NAVIGATION & EVENT BINDING
  // --------------------------------------------------------------------------
  function switchNav(target) {
    state.activeNav = target;
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.nav === target);
    });
    document.querySelectorAll('.sf-view-section').forEach(function (sec) {
      sec.classList.toggle('active', sec.id === 'view-' + target);
    });
    if (target === 'wishlist') renderWishlistView();
    if (target === 'orders') renderOrdersView();
    if (target === 'khata') renderKhataPreview();
    if (target === 'profile') renderProfileView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindEvents() {
    // Nav switching (desktop + mobile)
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchNav(btn.dataset.nav); });
    });

    $('sfBrandLink').addEventListener('click', function (e) {
      e.preventDefault();
      switchNav('shop');
    });

    $('btnDismissAnnouncement').addEventListener('click', function () {
      $('sfAnnouncementBar').classList.remove('visible');
    });

    $('btnContactShopWa').addEventListener('click', function () {
      const phone = (state.catalog && (state.catalog.whatsapp || state.catalog.phone)) || '';
      const msg = 'Assalam-o-Alaikum ' + ((state.catalog && state.catalog.shopName) || '') + '! I am browsing your online store.';
      openExternalLink(Engine.buildWhatsAppShareUrl(phone, msg));
    });

    $('btnOpenAuthModal').addEventListener('click', function () {
      if (state.currentUser && (state.customerDoc || state.staffPreviewUser)) {
        switchNav('profile');
      } else {
        openAuthModal('login');
      }
    });
    $('btnProfileSignIn').addEventListener('click', function () { openAuthModal('login'); });

    // Cart Drawer
    $('btnOpenCart').addEventListener('click', openCartDrawer);
    $('btnCloseCart').addEventListener('click', closeCartDrawer);
    $('sfCartDrawer').addEventListener('click', function (e) {
      if (e.target === $('sfCartDrawer')) closeCartDrawer();
    });
    $('btnPlaceOnlineOrder').addEventListener('click', handlePlaceOnlineOrder);

    // Search, Sort, Category Tiles, Promo Banners, Hot Deals, Bulk Multi-Select, 3-View Switcher
    $('sfSearchInput').addEventListener('input', function (e) {
      state.searchQuery = e.target.value || '';
      renderHotDealsStrip();
      renderProducts();
    });
    $('sfSortSelect').addEventListener('change', function (e) {
      state.sortBy = e.target.value || 'featured';
      renderProducts();
    });
    $('sfCategoryBar').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-category]');
      if (!btn) return;
      state.selectedCategory = btn.dataset.category;
      state.dealsOnly = false;
      renderCategoryTiles();
      renderCategoryBar();
      renderProducts();
    });
    if ($('sfCategoryTilesGrid')) {
      $('sfCategoryTilesGrid').addEventListener('click', function (e) {
        const tile = e.target.closest('[data-tile-category]');
        if (!tile) return;
        state.selectedCategory = tile.dataset.tileCategory || 'all';
        state.dealsOnly = false;
        renderCategoryTiles();
        renderCategoryBar();
        renderProducts();
      });
    }
    if ($('btnToggleAllCategories')) {
      $('btnToggleAllCategories').addEventListener('click', function () {
        state.showAllCategoryTiles = !state.showAllCategoryTiles;
        renderCategoryTiles();
      });
    }
    if ($('sfBannersTrack')) {
      $('sfBannersTrack').addEventListener('click', function (e) {
        const el = e.target.closest('[data-banner-target]');
        if (!el) return;
        const target = el.dataset.bannerTarget || 'all';
        if (target === '__deals__') {
          state.dealsOnly = true;
          state.selectedCategory = 'all';
        } else if (target === '__bulk__') {
          state.bulkSelectMode = true;
        } else {
          state.dealsOnly = false;
          state.selectedCategory = target;
        }
        renderCategoryTiles();
        renderCategoryBar();
        renderProducts();
        const catalogEl = $('sfCatalogHeading');
        if (catalogEl) catalogEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    if ($('btnFilterDealsOnly')) {
      $('btnFilterDealsOnly').addEventListener('click', function () {
        state.dealsOnly = !state.dealsOnly;
        if (state.dealsOnly) state.selectedCategory = 'all';
        renderCategoryTiles();
        renderCategoryBar();
        renderProducts();
      });
    }
    if ($('btnViewAllDeals')) {
      $('btnViewAllDeals').addEventListener('click', function () {
        state.dealsOnly = true;
        state.selectedCategory = 'all';
        renderCategoryTiles();
        renderCategoryBar();
        renderProducts();
        const catalogEl = $('sfCatalogHeading');
        if (catalogEl) catalogEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    if ($('btnToggleBulkSelect')) {
      $('btnToggleBulkSelect').addEventListener('click', function () {
        state.bulkSelectMode = !state.bulkSelectMode;
        if (!state.bulkSelectMode) state.selectedItemIds = {};
        renderProducts();
      });
    }
    if ($('btnSelectAllVisible')) {
      $('btnSelectAllVisible').addEventListener('click', function () {
        const visible = getFilteredItems((state.catalog && state.catalog.items) || []);
        visible.forEach(function (it) {
          if (it.inStock) state.selectedItemIds[it.id] = true;
        });
        renderProducts();
        showToast('Selected all available products');
      });
    }
    if ($('btnClearBulkSelect')) {
      $('btnClearBulkSelect').addEventListener('click', function () {
        state.selectedItemIds = {};
        renderProducts();
      });
    }
    if ($('btnAddBulkToCart')) {
      $('btnAddBulkToCart').addEventListener('click', function () {
        const ids = Object.keys(state.selectedItemIds).filter(function (k) { return state.selectedItemIds[k]; });
        let added = 0;
        ids.forEach(function (itemId) {
          const item = state.catalogItemsMap[itemId];
          if (item && item.inStock) {
            state.cart[itemId] = (state.cart[itemId] || 0) + 1;
            added += 1;
          }
        });
        state.selectedItemIds = {};
        state.bulkSelectMode = false;
        saveLocalCart();
        renderHotDealsStrip();
        renderProducts();
        if (added > 0) {
          showToast('Added ' + added + ' selected items to cart');
          openCartDrawer();
        }
      });
    }
    $('sfViewSwitcher').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-view-mode]');
      if (!btn || getConfig().allowViewSwitch === false) return;
      state.viewMode = Engine.normalizeViewMode(btn.dataset.viewMode);
      try {
        localStorage.setItem(VIEW_PREF_KEY + '_' + state.agencyId, state.viewMode);
      } catch (_) {}
      renderProducts();

      // If switching to Showcase, ensure HD images are loaded
      if (state.viewMode === 'catalog' && state.catalog && Array.isArray(state.catalog.items)) {
        Promise.all(state.catalog.items.slice(0, 30).map(function (it) {
          return it.imageMediaId ? ensureHdMediaLoaded(it.imageMediaId) : Promise.resolve('');
        })).then(renderProducts);
      }
    });

    // Delegated Product, Wishlist, Bulk Select & Cart interactions
    function handleDelegatedCatalogClick(e) {
      const bulkBtn = e.target.closest('[data-bulk-toggle]');
      if (bulkBtn) {
        e.stopPropagation();
        const bid = bulkBtn.dataset.bulkToggle;
        state.selectedItemIds[bid] = !state.selectedItemIds[bid];
        renderProducts();
        return;
      }
      const incBtn = e.target.closest('[data-cart-inc]');
      if (incBtn) {
        const id = incBtn.dataset.cartInc;
        setCartQty(id, (state.cart[id] || 0) + 1);
        return;
      }
      const decBtn = e.target.closest('[data-cart-dec]');
      if (decBtn) {
        const id = decBtn.dataset.cartDec;
        setCartQty(id, (state.cart[id] || 0) - 1);
        return;
      }
      const wishBtn = e.target.closest('[data-wish-toggle]');
      if (wishBtn) {
        e.stopPropagation();
        handleToggleWishlist(wishBtn.dataset.wishToggle);
        return;
      }
      const qvEl = e.target.closest('[data-quickview]');
      if (qvEl) {
        if (state.bulkSelectMode && state.catalogItemsMap[qvEl.dataset.quickview] && state.catalogItemsMap[qvEl.dataset.quickview].inStock) {
          const bid = qvEl.dataset.quickview;
          state.selectedItemIds[bid] = !state.selectedItemIds[bid];
          renderProducts();
          return;
        }
        openProductQuickView(qvEl.dataset.quickview);
      }
    }

    $('sfProductsContainer').addEventListener('click', handleDelegatedCatalogClick);
    if ($('sfDealsTrack')) $('sfDealsTrack').addEventListener('click', handleDelegatedCatalogClick);
    $('sfWishlistContainer').addEventListener('click', handleDelegatedCatalogClick);
    $('sfCartItemsBody').addEventListener('click', handleDelegatedCatalogClick);

    $('btnAddAllWishlistToCart').addEventListener('click', function () {
      let addedCount = 0;
      state.wishlist.forEach(function (id) {
        const item = state.catalogItemsMap[id];
        if (item && item.inStock) {
          state.cart[id] = (state.cart[id] || 0) + 1;
          addedCount += 1;
        }
      });
      if (addedCount > 0) {
        saveLocalCart();
        renderProducts();
        renderWishlistView();
        showToast('Added ' + addedCount + ' wishlist items to cart');
      } else {
        showToast('No in-stock wishlist items available');
      }
    });

    // Orders: 1-Tap Reorder & Pending Cancel
    $('btnRefreshMyOrders').addEventListener('click', function () {
      if (state.currentUser) {
        loadLoggedInCustomerData(state.currentUser).then(function () { showToast('Orders refreshed'); });
      }
    });

    $('sfOrdersContainer').addEventListener('click', async function (e) {
      const viewBillBtn = e.target.closest('[data-view-bill]');
      if (viewBillBtn) {
        openBillDetailModal(viewBillBtn.dataset.viewBill);
        return;
      }

      const reorderBtn = e.target.closest('[data-reorder-id]');
      if (reorderBtn) {
        const ord = state.myOrders.find(function (o) { return o.id === reorderBtn.dataset.reorderId; });
        if (!ord || !Array.isArray(ord.items)) return;
        let added = 0;
        ord.items.forEach(function (it) {
          if (state.catalogItemsMap[it.itemId] && state.catalogItemsMap[it.itemId].inStock) {
            state.cart[it.itemId] = (state.cart[it.itemId] || 0) + Number(it.qty || 1);
            added += 1;
          }
        });
        saveLocalCart();
        if (added > 0) {
          openCartDrawer();
          showToast('Added ' + added + ' items from previous order to cart');
        } else {
          showToast('Items from that order are currently out of stock');
        }
        return;
      }

      const cancelBtn = e.target.closest('[data-cancel-order]');
      if (cancelBtn) {
        const orderId = cancelBtn.dataset.cancelOrder;
        const ask = await Swal.fire({
          title: 'Cancel Pending Order?',
          text: 'You can cancel this order because the shop has not approved it yet.',
          icon: 'warning',
          showCancelButton: true,
          confirmButtonColor: '#dc2626',
          confirmButtonText: 'Yes, Cancel Order'
        });
        if (!ask.isConfirmed) return;
        try {
          await db.collection('customer_orders').doc(orderId).update({
            status: 'cancelled',
            updatedAt: new Date().toISOString()
          });
          const ord = state.myOrders.find(function (o) { return o.id === orderId; });
          if (ord) ord.status = 'cancelled';
          renderOrdersView();
          showToast('Order cancelled');
        } catch (err) {
          Swal.fire('Cancel Failed', err.message || 'Could not cancel order.', 'error');
        }
      }
    });

    // Khata Ledger delegated actions (Period filter, Sub-tabs, View Bill, Quick Buy, Print & WhatsApp Statement)
    $('sfKhataContainer').addEventListener('click', function (e) {
      const periodBtn = e.target.closest('[data-khata-period]');
      if (periodBtn) {
        state.khataPeriod = periodBtn.dataset.khataPeriod;
        renderKhataPreview();
        return;
      }
      const tabBtn = e.target.closest('[data-khata-tab]');
      if (tabBtn) {
        state.khataSubTab = tabBtn.dataset.khataTab;
        state.khataSearch = '';
        renderKhataPreview();
        return;
      }
      const viewBillBtn = e.target.closest('[data-view-bill]');
      if (viewBillBtn) {
        openBillDetailModal(viewBillBtn.dataset.viewBill);
        return;
      }
      const buyBtn = e.target.closest('[data-khata-buy]');
      if (buyBtn) {
        const itemId = buyBtn.dataset.khataBuy;
        setCartQty(itemId, (state.cart[itemId] || 0) + 1);
        showToast('Added item to your basket');
        return;
      }
      const actionBtn = e.target.closest('[data-khata-action]');
      if (actionBtn) {
        const act = actionBtn.dataset.khataAction;
        if (act === 'refresh' && state.currentUser) {
          loadLoggedInCustomerData(state.currentUser).then(function () { showToast('Khata statement refreshed'); });
        } else if (act === 'print') {
          window.print();
        } else if (act === 'whatsapp' && state.customerDoc) {
          const summary = Engine.computeCustomerLedgerSummary({
            customer: state.customerDoc,
            bills: state.myBills,
            onlineOrders: state.myOrders,
            period: state.khataPeriod || 'all'
          });
          const msg = Engine.buildCustomerKhataStatementText({
            shopName: (state.catalog && state.catalog.shopName) || 'Shop',
            customerName: state.customerDoc.name || 'Customer',
            currency: (state.catalog && state.catalog.currency) || 'Rs',
            summary: summary
          });
          const phone = (state.catalog && (state.catalog.whatsapp || state.catalog.phone)) || '';
          openExternalLink(Engine.buildWhatsAppShareUrl(phone, msg));
        }
      }
    });

    // Dual Auth Modal Tabs & Forms
    document.querySelectorAll('.sf-auth-tab').forEach(function (btn) {
      btn.addEventListener('click', function () { openAuthModal(btn.dataset.authTab); });
    });
    $('sfLoginForm').addEventListener('submit', handleLoginSubmit);
    $('sfSignupForm').addEventListener('submit', handleSignupSubmit);

    // Self-Service Customer Profile Save, Avatar Editor, Change Password, Theme Toggle & Logout
    $('sfProfileForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (!state.customerDoc || !state.customerDoc.id) return;
      const btn = $('btnSaveProfile');
      btn.disabled = true;
      try {
        const safePatch = Engine.sanitizeCustomerProfileUpdate({
          name: $('profName').value,
          phone: $('profPhone').value,
          email: $('profEmail').value,
          city: $('profCity').value,
          address: $('profAddress').value,
          deliveryInstructions: $('profDeliveryNote').value,
          preferredViewMode: $('profPreferredView').value
        });
        safePatch.updatedAt = new Date().toISOString();

        await db.collection('customers').doc(state.customerDoc.id).update(safePatch);
        if (state.currentUser && state.currentUser.uid) {
          db.collection('users').doc(state.currentUser.uid).set({
            name: safePatch.name || state.customerDoc.name || '',
            phone: safePatch.phone || state.customerDoc.phone || '',
            contactEmail: safePatch.email !== undefined ? safePatch.email : (state.customerDoc.email || ''),
            updatedAt: safePatch.updatedAt
          }, { merge: true }).catch(function () {});
        }
        Object.assign(state.customerDoc, safePatch);

        if (getConfig().allowViewSwitch !== false && safePatch.preferredViewMode) {
          state.viewMode = safePatch.preferredViewMode;
          try { localStorage.setItem(VIEW_PREF_KEY + '_' + state.agencyId, state.viewMode); } catch (_) {}
        }

        renderShopHeader();
        renderProfileView();
        renderProducts();
        showToast('Profile saved successfully');
      } catch (err) {
        Swal.fire('Profile Update Error', err.message || 'Could not save profile.', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    // Profile Avatar Upload, Google Drive / HTTPS URL, Quick Presets & Remove
    if ($('btnPickProfileAvatar') && $('profAvatarFileInput')) {
      $('btnPickProfileAvatar').addEventListener('click', function () {
        $('profAvatarFileInput').value = '';
        $('profAvatarFileInput').click();
      });
      $('profAvatarFileInput').addEventListener('change', async function (ev) {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        try {
          showToast('Updating avatar photo...');
          const dataUrl = await compressAvatarFileToDataUrl(file);
          await persistCustomerAvatarInstant(dataUrl, 'Profile photo saved!');
        } catch (err) {
          Swal.fire('Photo Error', (err && err.message) || 'Could not update avatar photo.', 'error');
        }
      });
    }

    if ($('btnApplyProfileAvatarUrl') && $('profAvatarUrl')) {
      $('btnApplyProfileAvatarUrl').addEventListener('click', async function () {
        const raw = $('profAvatarUrl').value.trim();
        if (!raw) return;
        const norm = Engine.normalizeExternalImageUrl(raw, { width: 400 });
        if (!norm.url) {
          if ($('profAvatarHint')) {
            $('profAvatarHint').style.color = '#dc2626';
            $('profAvatarHint').textContent = 'Please paste a valid Google Drive share link or HTTPS image URL.';
          }
          return;
        }
        try {
          $('profAvatarUrl').value = norm.url;
          await persistCustomerAvatarInstant(
            norm.url,
            norm.isGoogleDrive ? 'Google Drive avatar applied (0 KB storage)!' : 'Avatar link saved!'
          );
        } catch (err) {
          Swal.fire('Avatar Error', (err && err.message) || 'Could not save avatar link.', 'error');
        }
      });
    }

    if ($('btnRemoveProfileAvatar')) {
      $('btnRemoveProfileAvatar').addEventListener('click', async function () {
        try {
          await persistCustomerAvatarInstant('', 'Profile photo removed');
        } catch (err) {
          Swal.fire('Avatar Error', (err && err.message) || 'Could not remove avatar.', 'error');
        }
      });
    }

    if ($('sfAvatarPresets')) {
      $('sfAvatarPresets').addEventListener('click', async function (ev) {
        const btn = ev.target.closest('[data-avatar-color]');
        if (!btn) return;
        const color = btn.getAttribute('data-avatar-color');
        const initials = getInitials((state.customerDoc && state.customerDoc.name) || 'CU');
        const presetDataUrl = generatePresetAvatarDataUrl(color, initials);
        if (presetDataUrl) {
          try {
            await persistCustomerAvatarInstant(presetDataUrl, 'Avatar style updated!');
          } catch (err) {
            Swal.fire('Avatar Error', (err && err.message) || 'Could not update avatar.', 'error');
          }
        }
      });
    }

    // Change Customer Login Password (Re-authenticate + Update Password)
    if ($('sfChangePasswordForm')) {
      $('sfChangePasswordForm').addEventListener('submit', async function (ev) {
        ev.preventDefault();
        if (!state.currentUser || !state.currentUser.email) return;
        const currentPw = $('profCurrentPassword').value;
        const newPw = $('profNewPassword').value;
        const confirmPw = $('profConfirmPassword').value;

        if (newPw.length < 6) {
          Swal.fire('Weak Password', 'New password must be at least 6 characters long.', 'warning');
          return;
        }
        if (newPw !== confirmPw) {
          Swal.fire('Mismatch', 'New password and Confirm Password do not match.', 'warning');
          return;
        }
        if (newPw === currentPw) {
          Swal.fire('Same Password', 'Please choose a different new password.', 'info');
          return;
        }

        const btn = $('btnChangeCustomerPassword');
        btn.disabled = true;
        try {
          const cred = firebase.auth.EmailAuthProvider.credential(state.currentUser.email, currentPw);
          await state.currentUser.reauthenticateWithCredential(cred);
          await state.currentUser.updatePassword(newPw);
          $('sfChangePasswordForm').reset();
          Swal.fire({
            icon: 'success',
            title: 'Password Updated!',
            text: 'Your login password has been changed successfully.',
            confirmButtonColor: '#059669'
          });
        } catch (err) {
          let msg = (err && err.message) || 'Could not change password.';
          if (err && (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential')) {
            msg = 'Your current password is incorrect. Please check and try again.';
          } else if (err && err.code === 'auth/weak-password') {
            msg = 'Please choose a stronger password (at least 6 characters).';
          }
          Swal.fire('Password Change Failed', msg, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    }

    function toggleCustomerTheme() {
      const nextDark = !(
        document.body.classList.contains('dark-mode') ||
        document.body.classList.contains('dark-theme') ||
        document.documentElement.classList.contains('dark')
      );
      document.body.classList.toggle('dark-mode', nextDark);
      document.body.classList.toggle('dark-theme', nextDark);
      document.documentElement.classList.toggle('dark', nextDark);
      document.documentElement.classList.toggle('dark-theme', nextDark);
      document.documentElement.setAttribute('data-theme', nextDark ? 'dark' : 'light');
      document.body.setAttribute('data-theme', nextDark ? 'dark' : 'light');
      try {
        localStorage.setItem('eb_theme', nextDark ? 'dark' : 'light');
        localStorage.setItem('eb_theme_mode', nextDark ? 'dark' : 'light');
      } catch (_) {}
      showToast(nextDark ? 'Dark mode enabled' : 'Light mode enabled');
    }

    $('btnToggleCustomerTheme').addEventListener('click', toggleCustomerTheme);
    if ($('btnToggleStaffTheme')) {
      $('btnToggleStaffTheme').addEventListener('click', toggleCustomerTheme);
    }

    async function performCustomerSignOut(openLoginAfter) {
      await auth.signOut();
      state.currentUser = null;
      state.userDoc = null;
      state.customerDoc = null;
      state.staffPreviewUser = null;
      state.pendingAvatarUrl = null;
      state.myOrders = [];
      state.myBills = [];
      state.wishlist = loadGuestWishlist();
      renderShopHeader();
      renderProfileView();
      renderOrdersView();
      renderKhataPreview();
      if (openLoginAfter) {
        openAuthModal('login');
      } else {
        switchNav('shop');
        showToast('Signed out');
      }
    }

    $('btnCustomerLogout').addEventListener('click', function () { performCustomerSignOut(false); });
    if ($('btnStaffSwitchToCustomer')) {
      $('btnStaffSwitchToCustomer').addEventListener('click', function () { performCustomerSignOut(true); });
    }

    // Modal closers
    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () { closeModal(btn.dataset.closeModal); });
    });
    document.querySelectorAll('.sf-modal-backdrop').forEach(function (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });
  }

  // --------------------------------------------------------------------------
  // PHASE 5: PWA SERVICE WORKER, IN-APP INSTALL PROMPT & OFFLINE INDICATOR
  // --------------------------------------------------------------------------
  function initPortalPwaAndOffline() {
    // 1. Register Service Worker for offline shell caching
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }

    // 2. Offline / Online connectivity banner
    const offlineBanner = $('sfOfflineBanner');
    function syncOnlineBanner() {
      if (!offlineBanner) return;
      offlineBanner.classList.toggle('visible', navigator.onLine === false);
    }
    syncOnlineBanner();
    window.addEventListener('online', function () {
      syncOnlineBanner();
      showToast('Back online');
    });
    window.addEventListener('offline', syncOnlineBanner);

    // 3. In-App PWA Install Button (Chromium beforeinstallprompt + iOS Safari fallback)
    const installBtn = $('btnInstallPortalPwa');
    if (!installBtn) return;

    const isStandalone =
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
    if (isStandalone) {
      installBtn.style.display = 'none';
      return;
    }

    const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
    let deferredInstallPrompt = null;

    if (isIOS) {
      installBtn.style.display = 'inline-flex';
      installBtn.innerHTML = '<i class="fas fa-mobile-alt"></i> Add to Home';
    }

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredInstallPrompt = e;
      installBtn.style.display = 'inline-flex';
      installBtn.innerHTML = '<i class="fas fa-download"></i> Install App';
    });

    window.addEventListener('appinstalled', function () {
      deferredInstallPrompt = null;
      installBtn.style.display = 'none';
      showToast('App installed on your device!');
    });

    installBtn.addEventListener('click', async function () {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        try {
          const choice = await deferredInstallPrompt.userChoice;
          if (choice && choice.outcome === 'accepted') {
            installBtn.style.display = 'none';
          }
        } catch (_) {}
        deferredInstallPrompt = null;
        return;
      }
      if (isIOS) {
        Swal.fire({
          title: 'Install on iPhone / iPad',
          html: '<p style="text-align:left; font-size:13.5px; line-height:1.6;">1. Tap the <strong>Share</strong> icon in Safari.<br>2. Scroll down and tap <strong>Add to Home Screen</strong>.<br>3. Tap <strong>Add</strong> to open this shop like a native app.</p>',
          confirmButtonText: 'Got it',
          confirmButtonColor: '#059669'
        });
      }
    });
  }

  // --------------------------------------------------------------------------
  // BOOTSTRAP
  // --------------------------------------------------------------------------
  bindEvents();
  initPortalPwaAndOffline();

  const urlParams = new URLSearchParams(window.location.search);
  const queryShop = urlParams.get('shop') || urlParams.get('agency') || '';
  const previewTpl = String(urlParams.get('preview_template') || '').trim().toLowerCase();
  if (previewTpl && Engine.ALLOWED_STORE_TEMPLATES && Engine.ALLOWED_STORE_TEMPLATES.includes(previewTpl)) {
    state.previewTemplateParam = previewTpl;
    state.activeTemplate = previewTpl;
    document.body.setAttribute('data-store-template', previewTpl);
  }
  const initialShop = queryShop || localStorage.getItem(LAST_SHOP_KEY) || '';

  if (initialShop) {
    loadPublicShopCatalog(initialShop);
  } else {
    renderMissingShopState();
  }

  document.addEventListener('error', function (ev) {
    const img = ev && ev.target;
    if (!img || img.tagName !== 'IMG') return;
    const fb = img.getAttribute('data-fallback-src');
    if (fb && img.getAttribute('src') !== fb) {
      img.removeAttribute('data-fallback-src');
      img.setAttribute('src', fb);
    }
  }, true);

  auth.onAuthStateChanged(function (user) {
    state.currentUser = user;
    if (user) {
      if (!state.isAuthSubmitting) {
        loadLoggedInCustomerData(user);
      }
    } else {
      state.userDoc = null;
      state.customerDoc = null;
      state.staffPreviewUser = null;
      state.pendingAvatarUrl = null;
      renderShopHeader();
      renderProfileView();
    }
  });
})();
