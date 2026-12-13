/**
 * ============================================================================
 * 🛒 NH POS — DEDICATED SHOP ADMIN CUSTOMER PORTAL CONTROL PANEL (Phase 2)
 * ============================================================================
 * 100% isolated module for managing a specific shop's Customer Online Store:
 *   - Instant retail price, MRP, visibility & featured updates (zero deploy)
 *   - Instant HD product image & shop logo upload / delete (Storage + Firestore media fallback)
 *   - 3 Storefront View Modes (Grid / Compact List / HD Showcase) + Admin default
 *   - Shop-specific shareable link (?shop=<agencyId>), WhatsApp invite & QR poster
 *   - Unified Portal Customers manager (Existing + Admin-Added + Self-Registered)
 *   - Incoming Customer Online Orders queue with 1-click Approve & Convert to Bill
 */
(function initCustomerPortalAdmin() {
  'use strict';

  const Engine = window.EBCustomerPortalEngine;
  if (!Engine) {
    console.error('EBCustomerPortalEngine is required before customer-portal-admin.js');
    return;
  }

  const db = firebase.firestore();
  const auth = firebase.auth();

  // Module State
  const state = {
    currentUser: null,
    userProfile: null,
    agencyId: '',
    agencyData: null,
    portalConfig: {
      defaultViewMode: 'grid',
      allowViewSwitch: true,
      announcement: '',
      minOrderAmount: 0,
      deliveryFee: 0,
      freeDeliveryAbove: 0,
      shopLogoUrl: '',
      selfSignupEnabled: true,
      wishlistEnabled: true,
      profileEditEnabled: true
    },
    orderingEnabled: true,
    lastCatalogSyncAt: '',
    stockItems: [],
    mediaCache: {}, // mediaId -> dataUrl
    customers: [],
    orders: [],
    activeTab: 'items',
    itemFilter: 'all',
    itemCategory: 'all',
    itemSearch: '',
    custFilter: 'all',
    custSearch: '',
    orderFilter: 'all',
    orderSearch: '',
    activeInspectOrderId: '',
    quickPhotoTargetItemId: '',
    pendingModalImageFile: null,
    pendingModalImageCleared: false
  };

  // --------------------------------------------------------------------------
  // UTILITIES & SAFE DOM HELPERS
  // --------------------------------------------------------------------------
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let toastTimer = null;
  function showToast(message) {
    const el = $('cpToast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2800);
  }

  function formatMoney(amount, currency) {
    const cur = currency || (state.agencyData && state.agencyData.currency) || 'Rs';
    const num = Engine.roundMoney(amount);
    return cur + ' ' + num.toLocaleString('en-PK', { maximumFractionDigits: 2 });
  }

  function formatShortDate(raw) {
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

  function getShopBaseOrigin() {
    const loc = window.location;
    const basePath = loc.pathname.replace(/\/[^/]*$/, '');
    return loc.origin + basePath;
  }

  function getShopPortalUrl() {
    return Engine.buildShopPortalLink(getShopBaseOrigin(), state.agencyId);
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

  function getItemRetailPrice(item) {
    if (!item) return 0;
    const raw =
      item.portalPrice !== undefined && item.portalPrice !== null && item.portalPrice !== '' ? item.portalPrice :
      item.retailPrice !== undefined && item.retailPrice !== null && item.retailPrice !== '' ? item.retailPrice :
      item.salePrice !== undefined && item.salePrice !== null && item.salePrice !== '' ? item.salePrice :
      item.sellingPrice !== undefined && item.sellingPrice !== null && item.sellingPrice !== '' ? item.sellingPrice :
      item.price !== undefined && item.price !== null && item.price !== '' ? item.price :
      item.rate || 0;
    return Engine.roundMoney(raw);
  }

  function getResolvedItemImage(item) {
    if (!item) return '';
    if (item.imageUrl) return item.imageUrl;
    if (item.photoUrl) return item.photoUrl;
    if (item.imageMediaId && state.mediaCache[item.imageMediaId]) {
      return state.mediaCache[item.imageMediaId];
    }
    return '';
  }

  // --------------------------------------------------------------------------
  // HD IMAGE OPTIMIZER & INSTANT UPLOAD / DELETE (ZERO SUPER ADMIN DEPLOY)
  // --------------------------------------------------------------------------
  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('Could not read selected image file.')); };
      reader.onload = function (ev) {
        const img = new Image();
        img.onerror = function () { reject(new Error('Invalid image file format.')); };
        img.onload = function () { resolve(img); };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderCanvasVariant(img, maxEdge, quality) {
    const w = img.naturalWidth || img.width || 1;
    const h = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer crisp WebP; fallback to high-quality JPEG
    let mime = 'image/webp';
    let dataUrl = '';
    try {
      dataUrl = canvas.toDataURL('image/webp', quality);
      if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
        mime = 'image/jpeg';
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
    } catch (_) {
      mime = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    return new Promise(function (resolve) {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          resolve({ blob: blob, dataUrl: dataUrl, mime: mime, width: targetW, height: targetH });
        }, mime, quality);
      } else {
        resolve({ blob: null, dataUrl: dataUrl, mime: mime, width: targetW, height: targetH });
      }
    });
  }

  async function uploadHighQualityImageInstant(file, slotKey) {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
    }
    const img = await loadImageFromFile(file);

    // Crisp HD asset (960px, 0.88 quality) for sharp zoom & showcase display
    let hd = await renderCanvasVariant(img, 960, 0.88);
    if (hd.dataUrl.length > 260000) {
      hd = await renderCanvasVariant(img, 800, 0.82);
    }
    if (hd.dataUrl.length > 290000) {
      hd = await renderCanvasVariant(img, 680, 0.76);
    }

    // Attempt 1: Firebase Storage (instant CDN URL)
    if (typeof firebase.storage === 'function' && hd.blob) {
      try {
        const ext = hd.mime === 'image/webp' ? 'webp' : 'jpg';
        const safeSlot = Engine.sanitizeAgencySlug(slotKey);
        const path = 'shop_catalog_images/' + state.agencyId + '/' + safeSlot + '_' + Date.now() + '.' + ext;
        const ref = firebase.storage().ref(path);
        const uploadTask = await Promise.race([
          ref.put(hd.blob, { contentType: hd.mime, cacheControl: 'public,max-age=31536000' }),
          new Promise(function (_, reject) {
            setTimeout(function () { reject(new Error('Storage upload timed out')); }, 6500);
          })
        ]);
        const downloadUrl = await uploadTask.ref.getDownloadURL();
        if (downloadUrl) {
          return { imageUrl: downloadUrl, imageMediaId: '', storagePath: path };
        }
      } catch (storageErr) {
        console.info('Storage upload fallback to Firestore HD media:', storageErr && storageErr.message);
      }
    }

    // Attempt 2: Dedicated Firestore HD Media Doc (100% instant, zero CORS/deploy dependency)
    const mediaDocId = Engine.sanitizeAgencySlug(state.agencyId) + '__' + Engine.sanitizeAgencySlug(slotKey);
    await db.collection('public_shop_item_media').doc(mediaDocId).set({
      agencyId: state.agencyId,
      slotKey: String(slotKey),
      dataUrl: hd.dataUrl,
      mime: hd.mime,
      width: hd.width,
      height: hd.height,
      updatedAt: new Date().toISOString()
    });
    state.mediaCache[mediaDocId] = hd.dataUrl;

    // Compact crisp thumbnail for instant 1-read catalog display (always under ~28 KB)
    const thumb = await renderCanvasVariant(img, 420, 0.78);
    const inlineThumb = thumb.dataUrl.length <= 45000 ? thumb.dataUrl : '';
    return { imageUrl: inlineThumb, imageMediaId: mediaDocId, storagePath: '' };
  }

  async function deleteRemoteImageAssets(imageUrl, imageMediaId) {
    if (imageMediaId) {
      try {
        await db.collection('public_shop_item_media').doc(imageMediaId).delete();
      } catch (err) {
        console.info('Media doc delete info:', err && err.message);
      }
      delete state.mediaCache[imageMediaId];
    }
    if (imageUrl && imageUrl.indexOf('firebasestorage.googleapis.com') !== -1 && typeof firebase.storage === 'function') {
      try {
        await firebase.storage().refFromURL(imageUrl).delete();
      } catch (err) {
        console.info('Storage delete info:', err && err.message);
      }
    }
  }

  // --------------------------------------------------------------------------
  // LIVE PUBLIC CATALOG PUBLISH (STRICT COST/MARGIN STRIPPING + 1-DOC SNAPSHOT)
  // --------------------------------------------------------------------------
  async function publishPublicCatalogNow(silent) {
    if (!state.agencyId) return null;
    const nowIso = new Date().toISOString();

    // Ensure catalog stays safely under Firestore 1 MB document limit even with many inline thumbnails
    let estimatedBytes = 0;
    const projectedSource = state.stockItems.map(function (it) {
      const copy = Object.assign({}, it);
      const url = String(copy.imageUrl || '');
      if (url.startsWith('data:image/')) {
        if (estimatedBytes + url.length > 520000 && copy.imageMediaId) {
          copy.imageUrl = '';
        } else {
          estimatedBytes += url.length;
        }
      }
      return copy;
    });

    const snapshot = Engine.buildPublicShopCatalog(state.agencyData || { id: state.agencyId }, projectedSource, {
      agencyId: state.agencyId,
      orderingEnabled: state.orderingEnabled,
      storefrontConfig: state.portalConfig,
      nowIso: nowIso
    });

    await db.collection('public_shop_catalogs').doc(state.agencyId).set(snapshot);
    state.lastCatalogSyncAt = nowIso;
    renderHeaderAndKpis();
    if (!silent) {
      showToast('Live storefront updated (' + snapshot.itemCount + ' items published)');
    }
    return snapshot;
  }

  // --------------------------------------------------------------------------
  // DATA LOADING
  // --------------------------------------------------------------------------
  async function loadAllPortalAdminData() {
    if (!state.agencyId) return;

    const [agencySnap, catalogSnap, stockSnap, custSnap, orderSnap] = await Promise.all([
      db.collection('agencies').doc(state.agencyId).get(),
      db.collection('public_shop_catalogs').doc(state.agencyId).get().catch(function () { return null; }),
      db.collection('stock').where('agencyId', '==', state.agencyId).get(),
      db.collection('customers').where('agencyId', '==', state.agencyId).get(),
      db.collection('customer_orders').where('agencyId', '==', state.agencyId).get().catch(function () { return null; })
    ]);

    state.agencyData = agencySnap && agencySnap.exists
      ? Object.assign({ id: agencySnap.id }, agencySnap.data())
      : { id: state.agencyId, name: (state.userProfile && state.userProfile.agencyName) || 'My Shop' };

    // Phase 5: Enforce Super Admin SaaS package / per-agency module lock gracefully
    if (window.SaaSModules && typeof window.SaaSModules.enforcePagePaywall === 'function') {
      const currentRole = String((state.userProfile && state.userProfile.role) || 'owner').toLowerCase();
      const locked = window.SaaSModules.enforcePagePaywall(
        'customer_portal',
        '.cp-shell',
        state.agencyData,
        currentRole,
        state.userProfile
      );
      if (locked) return;
    }

    const existingCatalog = catalogSnap && catalogSnap.exists ? catalogSnap.data() : null;
    const savedCfg =
      (state.agencyData && state.agencyData.portalConfig) ||
      (existingCatalog && existingCatalog.storefrontConfig) ||
      {};

    state.orderingEnabled =
      state.agencyData.portalOrderingEnabled !== undefined
        ? Boolean(state.agencyData.portalOrderingEnabled)
        : (existingCatalog && existingCatalog.orderingEnabled !== undefined ? Boolean(existingCatalog.orderingEnabled) : true);

    state.portalConfig = {
      defaultViewMode: Engine.normalizeViewMode(savedCfg.defaultViewMode || 'grid'),
      allowViewSwitch: savedCfg.allowViewSwitch !== false,
      announcement: savedCfg.announcement || '',
      minOrderAmount: Engine.roundMoney(savedCfg.minOrderAmount || 0),
      deliveryFee: Engine.roundMoney(savedCfg.deliveryFee || 0),
      freeDeliveryAbove: Engine.roundMoney(savedCfg.freeDeliveryAbove || 0),
      shopLogoUrl: savedCfg.shopLogoUrl || state.agencyData.logoUrl || '',
      selfSignupEnabled: savedCfg.selfSignupEnabled !== false,
      wishlistEnabled: savedCfg.wishlistEnabled !== false,
      profileEditEnabled: savedCfg.profileEditEnabled !== false
    };

    state.lastCatalogSyncAt = (existingCatalog && existingCatalog.updatedAt) || '';

    state.stockItems = [];
    if (stockSnap && !stockSnap.empty) {
      stockSnap.forEach(function (doc) {
        const d = doc.data() || {};
        if (d.isDeleted === true) return;
        state.stockItems.push(Object.assign({ id: doc.id }, d));
      });
    }

    // Load any HD media docs for items missing inline URL
    const mediaIds = state.stockItems
      .filter(function (it) { return it.imageMediaId && !it.imageUrl; })
      .map(function (it) { return it.imageMediaId; });
    if (mediaIds.length > 0) {
      await Promise.all(mediaIds.slice(0, 60).map(async function (mId) {
        try {
          const mSnap = await db.collection('public_shop_item_media').doc(mId).get();
          if (mSnap.exists && mSnap.data().dataUrl) {
            state.mediaCache[mId] = mSnap.data().dataUrl;
          }
        } catch (_) {}
      }));
    }

    state.customers = [];
    if (custSnap && !custSnap.empty) {
      custSnap.forEach(function (doc) {
        const d = doc.data() || {};
        if (d.isDeleted === true) return;
        state.customers.push(Object.assign({ id: doc.id }, d));
      });
    }
    state.customers.sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    state.orders = [];
    if (orderSnap && !orderSnap.empty) {
      orderSnap.forEach(function (doc) {
        state.orders.push(Object.assign({ id: doc.id }, doc.data()));
      });
    }
    state.orders.sort(function (a, b) {
      return Engine.parseFlexibleTimestampMs(b.createdAt) - Engine.parseFlexibleTimestampMs(a.createdAt);
    });

    // Auto-publish initial snapshot on first visit so shop link works immediately
    if (!existingCatalog) {
      try {
        await publishPublicCatalogNow(true);
      } catch (err) {
        console.warn('Initial catalog publish skipped:', err && err.message);
      }
    }

    populateStorefrontSettingsForm();
    renderAllViews();
  }

  // --------------------------------------------------------------------------
  // RENDERING
  // --------------------------------------------------------------------------
  function renderAllViews() {
    renderHeaderAndKpis();
    renderCategoryDropdown();
    renderItemsGrid();
    renderCustomersTable();
    renderOrdersTable();
  }

  function renderHeaderAndKpis() {
    const shopName = (state.agencyData && (state.agencyData.name || state.agencyData.businessName)) || 'My Shop';
    $('adminShopName').textContent = shopName;

    const logoHtml = state.portalConfig.shopLogoUrl
      ? '<img src="' + escapeHtml(state.portalConfig.shopLogoUrl) + '" alt="' + escapeHtml(shopName) + '" referrerpolicy="no-referrer" />'
      : escapeHtml(shopName.slice(0, 2).toUpperCase());
    $('adminShopLogoBox').innerHTML = logoHtml;
    $('cfgLogoPreview').innerHTML = logoHtml;

    const stateEl = $('adminPortalStateLabel');
    stateEl.textContent = state.orderingEnabled ? 'Online Ordering Active' : 'Online Ordering Paused';
    stateEl.className = 'cp-status-text ' + (state.orderingEnabled ? 'cp-status-active' : 'cp-status-pending');

    $('adminLastSyncText').textContent = state.lastCatalogSyncAt
      ? 'Live Synced: ' + formatShortDate(state.lastCatalogSyncAt)
      : 'Not synced yet';

    const viewLabels = { grid: 'Card Grid', list: 'Compact List', catalog: 'HD Showcase' };
    $('adminDefaultViewText').textContent = 'Default View: ' + (viewLabels[state.portalConfig.defaultViewMode] || 'Card Grid');

    const link = getShopPortalUrl();
    $('shopPortalLinkInput').value = link;
    $('btnPreviewStorefront').setAttribute('href', link);

    // KPI counts
    const visibleItems = state.stockItems.filter(function (it) {
      return it.portalHidden !== true && getItemRetailPrice(it) > 0;
    });
    const hiddenItems = state.stockItems.length - visibleItems.length;
    $('kpiLiveItems').textContent = String(visibleItems.length);
    $('kpiHiddenItems').textContent = hiddenItems + ' hidden or unpriced';
    $('tabCountItems').textContent = String(state.stockItems.length);

    const portalEnabledCount = state.customers.filter(function (c) { return c.portalEnabled === true; }).length;
    const selfSignupCount = state.customers.filter(function (c) { return c.registrationSource === 'self_signup'; }).length;
    $('kpiPortalCustomers').textContent = String(portalEnabledCount);
    $('kpiSelfSignupCount').textContent = selfSignupCount + ' self-registered via shop link';
    $('tabCountCustomers').textContent = String(state.customers.length);

    const pendingOrders = state.orders.filter(function (o) {
      return String(o.status || 'pending').toLowerCase() === 'pending';
    }).length;
    $('kpiPendingOrders').textContent = String(pendingOrders);
    $('kpiTotalOrdersSub').textContent = state.orders.length + ' total online orders';
    $('tabCountOrders').textContent = String(pendingOrders);

    let totalKhata = 0;
    state.customers.forEach(function (c) {
      const bal = Number(c.balance || 0);
      if (Number.isFinite(bal) && bal > 0) totalKhata += bal;
    });
    $('kpiTotalKhata').textContent = formatMoney(totalKhata);
    $('kpiTotalCustomersSub').textContent = 'Across ' + state.customers.length + ' shop customers';
  }

  function renderCategoryDropdown() {
    const sel = $('itemCategoryFilter');
    const current = sel.value || 'all';
    const cats = new Set();
    state.stockItems.forEach(function (it) {
      const cat = Engine.sanitizeText(it.category || it.company || 'General', 60) || 'General';
      cats.add(cat);
    });
    const sorted = Array.from(cats).sort(function (a, b) { return a.localeCompare(b); });
    sel.innerHTML = '<option value="all">All Categories (' + state.stockItems.length + ')</option>' +
      sorted.map(function (c) {
        return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
      }).join('');
    if (sorted.indexOf(current) !== -1) sel.value = current;
  }

  function renderItemsGrid() {
    const grid = $('adminItemsGrid');
    const q = state.itemSearch.trim().toLowerCase();

    const filtered = state.stockItems.filter(function (it) {
      const name = String(it.name || it.itemName || '').toLowerCase();
      const cat = Engine.sanitizeText(it.category || it.company || 'General', 60) || 'General';
      const sku = String(it.sku || it.barcode || '').toLowerCase();
      if (q && name.indexOf(q) === -1 && cat.toLowerCase().indexOf(q) === -1 && sku.indexOf(q) === -1) {
        return false;
      }
      if (state.itemCategory !== 'all' && cat !== state.itemCategory) return false;

      const isHidden = it.portalHidden === true;
      const qty = Number(it.qty !== undefined ? it.qty : (it.quantity !== undefined ? it.quantity : 0));
      const hasPhoto = Boolean(getResolvedItemImage(it));
      const isFeatured = it.portalFeatured === true || it.featured === true;

      if (state.itemFilter === 'visible') return !isHidden && getItemRetailPrice(it) > 0;
      if (state.itemFilter === 'hidden') return isHidden;
      if (state.itemFilter === 'featured') return isFeatured;
      if (state.itemFilter === 'no_photo') return !hasPhoto;
      if (state.itemFilter === 'out_of_stock') return qty <= 0;
      return true;
    });

    if (filtered.length === 0) {
      grid.innerHTML = '<div class="cp-empty" style="grid-column: 1 / -1;">' +
        '<div style="font-weight:700; margin-bottom:6px;">No matching items found</div>' +
        '<div style="font-size:13px; margin-bottom:14px;">Add your first storefront item or clear your filters to manage live retail prices and HD images.</div>' +
        '<button type="button" class="cp-btn cp-btn-primary" id="btnEmptyAddItem"><i class="fas fa-plus"></i> Add Storefront Item</button>' +
        '</div>';
      const emptyBtn = $('btnEmptyAddItem');
      if (emptyBtn) emptyBtn.addEventListener('click', function () { openItemEditorModal(null); });
      return;
    }

    grid.innerHTML = filtered.map(function (it) {
      const id = escapeHtml(it.id);
      const name = escapeHtml(it.name || it.itemName || 'Unnamed Item');
      const cat = escapeHtml(it.category || it.company || 'General');
      const unit = escapeHtml(it.unit || it.uom || 'Pcs');
      const qty = Number(it.qty !== undefined ? it.qty : (it.quantity !== undefined ? it.quantity : 0));
      const retailPrice = getItemRetailPrice(it);
      const mrp = Engine.roundMoney(it.mrp || 0);
      const isHidden = it.portalHidden === true;
      const isFeatured = it.portalFeatured === true || it.featured === true;
      const imgSrc = getResolvedItemImage(it);

      const mediaHtml = imgSrc
        ? '<img src="' + escapeHtml(imgSrc) + '" alt="' + name + '" referrerpolicy="no-referrer" loading="lazy" />'
        : '<div class="cp-item-fallback"><i class="fas fa-image" style="font-size:24px; opacity:0.55;"></i><span>No product photo yet</span></div>';

      const deletePhotoBtn = imgSrc
        ? '<button type="button" class="cp-media-btn danger" data-action="delete-photo" data-id="' + id + '" title="Delete Photo Instantly"><i class="fas fa-trash"></i></button>'
        : '';

      return '<article class="cp-item-card' + (isHidden ? ' is-hidden-online' : '') + '" data-item-card="' + id + '">' +
        '<div class="cp-item-media">' +
          mediaHtml +
          '<div class="cp-media-actions">' +
            '<button type="button" class="cp-media-btn" data-action="upload-photo" data-id="' + id + '"><i class="fas fa-camera"></i> ' + (imgSrc ? 'Change' : 'Add Photo') + '</button>' +
            deletePhotoBtn +
          '</div>' +
        '</div>' +
        '<div class="cp-item-body">' +
          '<div>' +
            '<h3 class="cp-item-title">' + name + '</h3>' +
            '<div class="cp-item-meta">' +
              '<span>' + cat + '</span><span aria-hidden="true">·</span>' +
              '<span>' + unit + '</span><span aria-hidden="true">·</span>' +
              '<span class="cp-mono ' + (qty > 0 ? 'cp-status-active' : 'cp-status-blocked') + '">' + (qty > 0 ? 'Stock: ' + qty : 'Out of Stock') + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="cp-price-editor">' +
            '<div class="cp-field-mini">' +
              '<label>Retail Price (Rs)</label>' +
              '<input type="number" min="1" step="0.01" value="' + retailPrice + '" data-inline-price="' + id + '" />' +
            '</div>' +
            '<div class="cp-field-mini">' +
              '<label>MRP (Optional)</label>' +
              '<input type="number" min="0" step="0.01" value="' + (mrp > 0 ? mrp : '') + '" placeholder="0" data-inline-mrp="' + id + '" />' +
            '</div>' +
          '</div>' +
          '<div style="display:flex; gap:8px; align-items:center;">' +
            '<button type="button" class="cp-btn cp-btn-sm cp-btn-primary" style="flex:1;" data-action="save-price" data-id="' + id + '"><i class="fas fa-bolt"></i> Save Price Live</button>' +
            '<button type="button" class="cp-btn cp-btn-sm" data-action="edit-item" data-id="' + id + '" title="Edit Full Item Details"><i class="fas fa-pen"></i></button>' +
          '</div>' +
          '<div class="cp-item-footer">' +
            '<label class="cp-toggle-inline"><input type="checkbox" data-action="toggle-visible" data-id="' + id + '"' + (!isHidden ? ' checked' : '') + ' /> Online</label>' +
            '<label class="cp-toggle-inline"><input type="checkbox" data-action="toggle-featured" data-id="' + id + '"' + (isFeatured ? ' checked' : '') + ' /> Featured</label>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderCustomersTable() {
    const tbody = $('portalCustomersBody');
    const q = state.custSearch.trim().toLowerCase();

    const filtered = state.customers.filter(function (c) {
      const name = String(c.name || '').toLowerCase();
      const phone = String(c.phone || c.mobile || '').toLowerCase();
      const email = String(c.email || c.portalLoginId || '').toLowerCase();
      if (q && name.indexOf(q) === -1 && phone.indexOf(q) === -1 && email.indexOf(q) === -1) return false;

      const enabled = c.portalEnabled === true;
      const blocked = String(c.portalStatus || 'active').toLowerCase() === 'blocked';
      const selfReg = c.registrationSource === 'self_signup';

      if (state.custFilter === 'active') return enabled && !blocked;
      if (state.custFilter === 'not_enabled') return !enabled;
      if (state.custFilter === 'self_signup') return selfReg;
      if (state.custFilter === 'blocked') return blocked;
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="cp-empty">No customers match this filter.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (c) {
      const id = escapeHtml(c.id);
      const name = escapeHtml(c.name || 'Unnamed Customer');
      const phone = escapeHtml(c.phone || c.mobile || 'No phone');
      const loginDisplay = c.portalLoginId
        ? escapeHtml(c.portalLoginId)
        : (c.email ? escapeHtml(c.email) : '');

      let sourceLabel = 'Existing Admin';
      if (c.registrationSource === 'self_signup') sourceLabel = 'Self-Registered';
      else if (c.registrationSource === 'admin_new') sourceLabel = 'Admin Added';

      const enabled = c.portalEnabled === true;
      const blocked = String(c.portalStatus || 'active').toLowerCase() === 'blocked';
      let statusHtml = '<span class="cp-status-text cp-status-muted">Not Enabled</span>';
      if (blocked) statusHtml = '<span class="cp-status-text cp-status-blocked">Blocked</span>';
      else if (enabled) statusHtml = '<span class="cp-status-text cp-status-active">Portal Active</span>';

      const bal = Engine.roundMoney(c.balance || 0);
      const balClass = bal > 0 ? 'cp-status-pending' : (bal < 0 ? 'cp-status-active' : '');

      const primaryActionBtn = !enabled
        ? '<button type="button" class="cp-btn cp-btn-sm cp-btn-primary" data-cust-action="enable" data-id="' + id + '"><i class="fas fa-key"></i> Enable Login</button>'
        : '<button type="button" class="cp-btn cp-btn-sm ' + (blocked ? 'cp-btn-primary' : 'cp-btn-danger') + '" data-cust-action="toggle-block" data-id="' + id + '">' +
            '<i class="fas ' + (blocked ? 'fa-unlock' : 'fa-ban') + '"></i> ' + (blocked ? 'Unblock' : 'Block') +
          '</button>';

      return '<tr>' +
        '<td>' +
          '<div style="font-weight:700;">' + name + '</div>' +
          '<div style="font-size:12px; color:var(--cp-text-soft);" class="cp-mono">' + phone + (loginDisplay ? ' · ' + loginDisplay : '') + '</div>' +
        '</td>' +
        '<td style="font-size:12px; color:var(--cp-text-muted);">' + sourceLabel + '</td>' +
        '<td>' + statusHtml + '</td>' +
        '<td class="cp-num ' + balClass + '">' + formatMoney(bal) + '</td>' +
        '<td style="text-align:right; white-space:nowrap;">' +
          '<div style="display:inline-flex; gap:6px; justify-content:flex-end;">' +
            primaryActionBtn +
            '<button type="button" class="cp-btn cp-btn-sm" data-cust-action="whatsapp" data-id="' + id + '" title="Share Shop Link on WhatsApp"><i class="fab fa-whatsapp"></i></button>' +
          '</div>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function renderOrdersTable() {
    const tbody = $('adminOrdersBody');
    const filtered = Engine.filterAdminOnlineOrders(state.orders, {
      status: state.orderFilter,
      query: state.orderSearch
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="cp-empty">No online orders match this filter yet. Share your shop link with customers to start receiving orders.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (o) {
      const id = escapeHtml(o.id);
      const status = String(o.status || 'pending').toLowerCase();
      const statusClass =
        status === 'approved' || status === 'delivered' ? 'cp-status-active' :
        status === 'cancelled' ? 'cp-status-blocked' : 'cp-status-pending';
      const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
      const itemsSummary = (Array.isArray(o.items) ? o.items : []).slice(0, 2).map(function (it) {
        return escapeHtml(it.name) + ' × ' + it.qty;
      }).join(', ') + ((o.items && o.items.length > 2) ? ' +' + (o.items.length - 2) + ' more' : '');

      let actions = '<button type="button" class="cp-btn cp-btn-sm" data-order-action="inspect" data-id="' + id + '"><i class="fas fa-eye"></i> Inspect</button> ';
      if (status === 'pending') {
        actions +=
          '<button type="button" class="cp-btn cp-btn-sm cp-btn-primary" data-order-action="approve" data-id="' + id + '"><i class="fas fa-check"></i> Approve &amp; Bill</button> ' +
          '<button type="button" class="cp-btn cp-btn-sm cp-btn-danger" data-order-action="cancel" data-id="' + id + '">Cancel</button>';
      } else if (status === 'approved') {
        actions +=
          '<button type="button" class="cp-btn cp-btn-sm cp-btn-primary" data-order-action="deliver" data-id="' + id + '"><i class="fas fa-truck"></i> Delivered</button>';
      }

      return '<tr>' +
        '<td>' +
          '<div class="cp-mono" style="font-weight:700;">' + escapeHtml(o.orderNo || id.slice(0, 8)) + '</div>' +
          '<div style="font-size:12px; color:var(--cp-text-soft);">' + escapeHtml(formatShortDate(o.createdAt)) + '</div>' +
        '</td>' +
        '<td>' +
          '<div style="font-weight:700;">' + escapeHtml(o.customerName || 'Customer') + '</div>' +
          '<div style="font-size:12px; color:var(--cp-text-soft);" class="cp-mono">' + escapeHtml(o.customerPhone || '') + '</div>' +
        '</td>' +
        '<td style="font-size:12px; max-width:260px;">' + (itemsSummary || '—') +
          (o.deliveryNote ? '<div style="font-size:11px; color:var(--cp-text-soft); margin-top:2px;">Note: ' + escapeHtml(o.deliveryNote) + '</div>' : '') +
        '</td>' +
        '<td class="cp-num" style="font-weight:700;">' + formatMoney(o.totalAmount || 0) + '</td>' +
        '<td><span class="cp-status-text ' + statusClass + '">' + statusLabel + '</span>' +
          (o.linkedBillNo ? '<div class="cp-mono" style="font-size:11px; color:var(--cp-text-soft);">' + escapeHtml(o.linkedBillNo) + '</div>' : '') +
        '</td>' +
        '<td style="text-align:right; white-space:nowrap;">' + actions + '</td>' +
      '</tr>';
    }).join('');
  }

  function populateStorefrontSettingsForm() {
    $('cfgAnnouncement').value = state.portalConfig.announcement || '';
    $('cfgMinOrder').value = state.portalConfig.minOrderAmount || 0;
    $('cfgDeliveryFee').value = state.portalConfig.deliveryFee || 0;
    $('cfgFreeDeliveryAbove').value = state.portalConfig.freeDeliveryAbove || 0;
    $('cfgShopPhone').value = (state.agencyData && (state.agencyData.whatsapp || state.agencyData.phone)) || '';

    $('cfgOrderingEnabled').checked = state.orderingEnabled;
    $('cfgAllowViewSwitch').checked = state.portalConfig.allowViewSwitch !== false;
    $('cfgSelfSignupEnabled').checked = state.portalConfig.selfSignupEnabled !== false;
    $('cfgWishlistEnabled').checked = state.portalConfig.wishlistEnabled !== false;
    $('cfgProfileEditEnabled').checked = state.portalConfig.profileEditEnabled !== false;

    document.querySelectorAll('#defaultViewSelector .cp-view-option').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.view === state.portalConfig.defaultViewMode);
    });
  }

  // --------------------------------------------------------------------------
  // ITEM ACTIONS (INSTANT PRICE, INSTANT PHOTO ADD/DELETE, ADD/EDIT MODAL)
  // --------------------------------------------------------------------------
  async function handleInlinePriceSave(itemId) {
    const item = state.stockItems.find(function (it) { return it.id === itemId; });
    if (!item) return;

    const priceInput = document.querySelector('[data-inline-price="' + CSS.escape(itemId) + '"]');
    const mrpInput = document.querySelector('[data-inline-mrp="' + CSS.escape(itemId) + '"]');
    const newPrice = Engine.roundMoney(priceInput ? priceInput.value : 0);
    const newMrp = Engine.roundMoney(mrpInput ? mrpInput.value : 0);

    if (newPrice <= 0) {
      showToast('Retail price must be greater than 0');
      return;
    }

    const nowIso = new Date().toISOString();
    const patch = {
      salePrice: newPrice,
      retailPrice: newPrice,
      portalPrice: newPrice,
      mrp: newMrp > newPrice ? newMrp : 0,
      updatedAt: nowIso
    };

    await db.collection('stock').doc(itemId).update(patch);
    Object.assign(item, patch);
    await publishPublicCatalogNow(true);
    renderHeaderAndKpis();
    showToast('Price updated live: ' + item.name + ' → ' + formatMoney(newPrice));
  }

  async function handleToggleItemFlag(itemId, fieldName, boolValue) {
    const item = state.stockItems.find(function (it) { return it.id === itemId; });
    if (!item) return;

    const patch = { updatedAt: new Date().toISOString() };
    patch[fieldName] = boolValue;
    await db.collection('stock').doc(itemId).update(patch);
    Object.assign(item, patch);
    await publishPublicCatalogNow(true);
    renderItemsGrid();
    renderHeaderAndKpis();
    showToast(fieldName === 'portalHidden'
      ? (boolValue ? 'Item hidden from online store' : 'Item visible on online store')
      : (boolValue ? 'Marked as Featured item' : 'Removed from Featured'));
  }

  async function handleQuickCardPhotoSelected(file) {
    const itemId = state.quickPhotoTargetItemId;
    state.quickPhotoTargetItemId = '';
    if (!itemId || !file) return;
    const item = state.stockItems.find(function (it) { return it.id === itemId; });
    if (!item) return;

    try {
      showToast('Optimizing HD image & publishing live...');
      const prevUrl = item.imageUrl || '';
      const prevMediaId = item.imageMediaId || '';
      const uploaded = await uploadHighQualityImageInstant(file, 'item_' + itemId);

      const patch = {
        imageUrl: uploaded.imageUrl,
        imageMediaId: uploaded.imageMediaId,
        updatedAt: new Date().toISOString()
      };
      await db.collection('stock').doc(itemId).update(patch);
      Object.assign(item, patch);

      // Clean up superseded Storage file if replaced
      if (prevUrl && prevUrl !== uploaded.imageUrl && prevUrl.indexOf('firebasestorage.googleapis.com') !== -1) {
        deleteRemoteImageAssets(prevUrl, prevMediaId && prevMediaId !== uploaded.imageMediaId ? prevMediaId : '');
      }

      await publishPublicCatalogNow(true);
      renderItemsGrid();
      showToast('HD photo published live for ' + item.name);
    } catch (err) {
      Swal.fire('Photo Upload Error', err.message || 'Could not upload photo.', 'error');
    }
  }

  async function handleDeleteItemPhotoInstant(itemId) {
    const item = state.stockItems.find(function (it) { return it.id === itemId; });
    if (!item) return;

    const res = await Swal.fire({
      title: 'Delete Product Photo?',
      text: 'This removes the image from "' + (item.name || 'Item') + '" on your live online store immediately.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Delete Immediately'
    });
    if (!res.isConfirmed) return;

    const prevUrl = item.imageUrl || '';
    const prevMediaId = item.imageMediaId || '';
    const patch = { imageUrl: '', photoUrl: '', imageMediaId: '', updatedAt: new Date().toISOString() };
    await db.collection('stock').doc(itemId).update(patch);
    Object.assign(item, patch);
    await deleteRemoteImageAssets(prevUrl, prevMediaId);
    await publishPublicCatalogNow(true);
    renderItemsGrid();
    showToast('Product photo deleted live');
  }

  function openItemEditorModal(item) {
    state.pendingModalImageFile = null;
    state.pendingModalImageCleared = false;
    $('itemModalTitle').textContent = item ? 'Edit Storefront Item' : 'Add New Storefront Item';
    $('editItemId').value = item ? item.id : '';
    $('editItemName').value = item ? (item.name || item.itemName || '') : '';
    $('editItemCategory').value = item ? (item.category || item.company || 'General') : 'General';
    $('editItemUnit').value = item ? (item.unit || item.uom || 'Pcs') : 'Pcs';
    $('editItemSalePrice').value = item ? getItemRetailPrice(item) : '';
    $('editItemMrp').value = item && item.mrp ? item.mrp : '';
    $('editItemQty').value = item && item.qty !== undefined ? item.qty : 10;
    $('editItemSku').value = item ? (item.sku || item.barcode || '') : '';
    $('editItemDescription').value = item ? (item.portalDescription || item.description || '') : '';
    $('editItemVisible').checked = item ? item.portalHidden !== true : true;
    $('editItemFeatured').checked = item ? (item.portalFeatured === true || item.featured === true) : false;

    const imgSrc = item ? getResolvedItemImage(item) : '';
    $('editItemImageUrl').value = imgSrc && imgSrc.startsWith('http') ? imgSrc : '';
    $('editItemImgPreview').innerHTML = imgSrc
      ? '<img src="' + escapeHtml(imgSrc) + '" alt="Preview" style="width:100%;height:100%;object-fit:cover;" />'
      : 'No Photo';

    openModal('itemEditorModal');
  }

  async function handleSaveItemModal(ev) {
    ev.preventDefault();
    const btn = $('btnSaveItemModal');
    btn.disabled = true;

    try {
      const existingId = $('editItemId').value.trim();
      const name = Engine.sanitizeText($('editItemName').value, 120);
      const category = Engine.sanitizeText($('editItemCategory').value || 'General', 60) || 'General';
      const unit = Engine.sanitizeText($('editItemUnit').value || 'Pcs', 24) || 'Pcs';
      const salePrice = Engine.roundMoney($('editItemSalePrice').value);
      const mrp = Engine.roundMoney($('editItemMrp').value);
      const qty = Math.max(0, Number($('editItemQty').value || 0));
      const sku = Engine.sanitizeText($('editItemSku').value, 48);
      const description = Engine.sanitizeText($('editItemDescription').value, 200);
      const portalHidden = !$('editItemVisible').checked;
      const portalFeatured = $('editItemFeatured').checked;
      const typedUrl = Engine.sanitizeSafeImageUrl($('editItemImageUrl').value);

      if (!name || salePrice <= 0) {
        throw new Error('Item name and a positive retail sale price are required.');
      }

      const nowIso = new Date().toISOString();
      let itemRef = existingId ? db.collection('stock').doc(existingId) : db.collection('stock').doc();
      const targetId = itemRef.id;
      const existingObj = existingId ? state.stockItems.find(function (it) { return it.id === existingId; }) : null;

      let imageUrl = existingObj ? (existingObj.imageUrl || '') : '';
      let imageMediaId = existingObj ? (existingObj.imageMediaId || '') : '';

      if (state.pendingModalImageCleared) {
        await deleteRemoteImageAssets(imageUrl, imageMediaId);
        imageUrl = '';
        imageMediaId = '';
      }
      if (state.pendingModalImageFile) {
        const uploaded = await uploadHighQualityImageInstant(state.pendingModalImageFile, 'item_' + targetId);
        imageUrl = uploaded.imageUrl;
        imageMediaId = uploaded.imageMediaId;
      } else if (typedUrl) {
        imageUrl = typedUrl;
        imageMediaId = '';
      }

      const payload = {
        agencyId: state.agencyId,
        name: name,
        category: category,
        unit: unit,
        salePrice: salePrice,
        retailPrice: salePrice,
        portalPrice: salePrice,
        mrp: mrp > salePrice ? mrp : 0,
        qty: qty,
        sku: sku,
        portalDescription: description,
        portalHidden: portalHidden,
        portalFeatured: portalFeatured,
        imageUrl: imageUrl,
        imageMediaId: imageMediaId,
        updatedAt: nowIso
      };

      if (existingObj) {
        await itemRef.update(payload);
        Object.assign(existingObj, payload);
      } else {
        payload.createdAt = nowIso;
        await itemRef.set(payload);
        state.stockItems.unshift(Object.assign({ id: targetId }, payload));
      }

      await publishPublicCatalogNow(true);
      closeModal('itemEditorModal');
      renderCategoryDropdown();
      renderItemsGrid();
      renderHeaderAndKpis();
      showToast(existingObj ? 'Item updated live on store' : 'New item published live on store');
    } catch (err) {
      Swal.fire('Save Error', err.message || 'Could not save item.', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  // --------------------------------------------------------------------------
  // STOREFRONT SETTINGS & SHOP LOGO (INSTANT SAVE)
  // --------------------------------------------------------------------------
  async function handleSaveStorefrontSettings() {
    const btn = $('btnSaveStorefrontSettings');
    btn.disabled = true;
    try {
      const selectedViewBtn = document.querySelector('#defaultViewSelector .cp-view-option.active');
      const defaultViewMode = Engine.normalizeViewMode(selectedViewBtn ? selectedViewBtn.dataset.view : 'grid');

      state.orderingEnabled = $('cfgOrderingEnabled').checked;
      state.portalConfig = Object.assign({}, state.portalConfig, {
        defaultViewMode: defaultViewMode,
        allowViewSwitch: $('cfgAllowViewSwitch').checked,
        announcement: Engine.sanitizeText($('cfgAnnouncement').value, 160),
        minOrderAmount: Math.max(0, Engine.roundMoney($('cfgMinOrder').value)),
        deliveryFee: Math.max(0, Engine.roundMoney($('cfgDeliveryFee').value)),
        freeDeliveryAbove: Math.max(0, Engine.roundMoney($('cfgFreeDeliveryAbove').value)),
        selfSignupEnabled: $('cfgSelfSignupEnabled').checked,
        wishlistEnabled: $('cfgWishlistEnabled').checked,
        profileEditEnabled: $('cfgProfileEditEnabled').checked
      });

      const phoneVal = Engine.sanitizeText($('cfgShopPhone').value, 30);
      if (phoneVal && state.agencyData) {
        state.agencyData.whatsapp = phoneVal;
        if (!state.agencyData.phone) state.agencyData.phone = phoneVal;
      }

      await db.collection('agencies').doc(state.agencyId).set({
        portalOrderingEnabled: state.orderingEnabled,
        portalConfig: state.portalConfig,
        whatsapp: phoneVal || (state.agencyData && state.agencyData.whatsapp) || '',
        updatedAt: new Date().toISOString()
      }, { merge: true });

      await publishPublicCatalogNow(true);
      renderHeaderAndKpis();
      showToast('Storefront settings & default view published live');
    } catch (err) {
      Swal.fire('Settings Error', err.message || 'Could not save storefront settings.', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function handleShopLogoUpload(file) {
    if (!file) return;
    try {
      showToast('Uploading HD shop logo...');
      const uploaded = await uploadHighQualityImageInstant(file, 'shop_logo');
      const logoSrc = uploaded.imageUrl || (uploaded.imageMediaId ? state.mediaCache[uploaded.imageMediaId] : '');
      state.portalConfig.shopLogoUrl = logoSrc;
      await db.collection('agencies').doc(state.agencyId).set({
        logoUrl: logoSrc,
        portalConfig: state.portalConfig,
        updatedAt: new Date().toISOString()
      }, { merge: true });
      await publishPublicCatalogNow(true);
      renderHeaderAndKpis();
      showToast('Shop logo published live');
    } catch (err) {
      Swal.fire('Logo Upload Error', err.message || 'Could not upload logo.', 'error');
    }
  }

  async function handleShopLogoDelete() {
    const prevUrl = state.portalConfig.shopLogoUrl || '';
    state.portalConfig.shopLogoUrl = '';
    await db.collection('agencies').doc(state.agencyId).set({
      logoUrl: '',
      portalConfig: state.portalConfig,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    await deleteRemoteImageAssets(prevUrl, Engine.sanitizeAgencySlug(state.agencyId) + '__shoplogo');
    await publishPublicCatalogNow(true);
    renderHeaderAndKpis();
    showToast('Shop logo removed live');
  }

  // --------------------------------------------------------------------------
  // PORTAL CUSTOMERS ACCESS (SECONDARY AUTH SESSION — ADMIN STAYS LOGGED IN)
  // --------------------------------------------------------------------------
  function openCustomerLoginModal(mode, customer) {
    $('modalCustMode').value = mode;
    $('modalCustId').value = customer ? customer.id : '';
    $('custModalTitle').textContent = mode === 'enable'
      ? 'Enable Portal Login for Existing Customer'
      : 'Add New Customer + Portal Login';
    $('btnSubmitCustLogin').textContent = mode === 'enable'
      ? 'Activate Portal Login'
      : 'Create Customer & Activate Login';

    $('modalCustName').value = customer ? (customer.name || '') : '';
    $('modalCustPhone').value = customer ? (customer.phone || customer.mobile || '') : '';
    $('modalCustEmail').value = customer ? (customer.email || '') : '';
    $('modalCustAddress').value = customer ? (customer.address || '') : '';
    $('modalCustPassword').value = '';
    $('modalCustLoginMethod').value = (customer && customer.email && !customer.phone) ? 'email' : 'phone';

    openModal('customerLoginModal');
  }

  async function createCustomerAuthInSecondaryApp(authEmail, password) {
    const secName = 'PortalCustProvision-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    const secApp = firebase.initializeApp(window.ebFirebaseConfig, secName);
    try {
      const secAuth = secApp.auth();
      const cred = await secAuth.createUserWithEmailAndPassword(authEmail, password);
      const uid = cred.user.uid;
      await secAuth.signOut();
      return uid;
    } finally {
      try { await secApp.delete(); } catch (_) {}
    }
  }

  async function handleSubmitCustomerLogin(ev) {
    ev.preventDefault();
    const btn = $('btnSubmitCustLogin');
    btn.disabled = true;

    try {
      const mode = $('modalCustMode').value;
      const existingId = $('modalCustId').value.trim();
      const name = Engine.sanitizeText($('modalCustName').value, 100);
      const phone = Engine.sanitizeText($('modalCustPhone').value, 30);
      const email = Engine.normalizeEmail($('modalCustEmail').value);
      const address = Engine.sanitizeText($('modalCustAddress').value, 260);
      const method = $('modalCustLoginMethod').value;
      const password = String($('modalCustPassword').value || '').trim();

      if (!name) throw new Error('Customer name is required.');
      if (password.length < 6) throw new Error('Password must be at least 6 characters.');

      const loginRaw = method === 'email' ? email : phone;
      const resolved = Engine.resolvePortalAuthEmail(loginRaw, state.agencyId);
      if (!resolved.valid) {
        throw new Error(resolved.error || 'Valid mobile number or email is required for login.');
      }

      // Prevent accidental duplicate customer on "create" mode
      let targetCustomer = existingId
        ? state.customers.find(function (c) { return c.id === existingId; })
        : null;

      if (!targetCustomer && mode === 'create') {
        const dup = Engine.matchExistingCustomer(state.customers, {
          agencyId: state.agencyId,
          phone: phone,
          email: email
        });
        if (dup.matched && dup.customer) {
          targetCustomer = dup.customer;
        }
      }

      const uid = await createCustomerAuthInSecondaryApp(resolved.authEmail, password);
      const nowIso = new Date().toISOString();
      const loginDisplay = resolved.mode === 'phone' ? phone : resolved.authEmail;

      const custRef = targetCustomer
        ? db.collection('customers').doc(targetCustomer.id)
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
        registrationSource: targetCustomer
          ? (targetCustomer.registrationSource || 'admin_existing')
          : 'admin_new',
        updatedAt: nowIso
      };

      if (targetCustomer) {
        await custRef.update(customerPayload);
        Object.assign(targetCustomer, customerPayload);
      } else {
        customerPayload.balance = 0;
        customerPayload.wishlist = [];
        customerPayload.createdAt = nowIso;
        await custRef.set(customerPayload);
        state.customers.unshift(Object.assign({ id: custRef.id }, customerPayload));
      }

      await db.collection('users').doc(uid).set({
        uid: uid,
        name: name,
        email: resolved.authEmail,
        contactEmail: email,
        phone: phone,
        role: 'customer',
        agencyId: state.agencyId,
        customerId: custRef.id,
        status: 'active',
        createdBy: state.currentUser ? state.currentUser.uid : 'owner',
        createdAt: nowIso
      });

      closeModal('customerLoginModal');
      renderCustomersTable();
      renderHeaderAndKpis();

      const shopLink = getShopPortalUrl();
      const shareMsg =
        'Assalam-o-Alaikum ' + name + ',\n' +
        'Aapka ' + ((state.agencyData && state.agencyData.name) || 'Shop') + ' Online Ordering & Khata account active ho gaya hai!\n\n' +
        'Shop Link: ' + shopLink + '\n' +
        'Login (' + (resolved.mode === 'phone' ? 'Mobile' : 'Email') + '): ' + loginDisplay + '\n' +
        'Password: ' + password;

      const askShare = await Swal.fire({
        title: 'Customer Portal Login Active!',
        text: 'Send login credentials and shop link to ' + name + ' on WhatsApp now?',
        icon: 'success',
        showCancelButton: true,
        confirmButtonText: 'Share on WhatsApp',
        cancelButtonText: 'Done'
      });
      if (askShare.isConfirmed) {
        const waUrl = Engine.buildWhatsAppShareUrl(phone, shareMsg);
        openExternalLink(waUrl);
      }
    } catch (err) {
      let msg = err.message || 'Could not create customer login.';
      if (err && err.code === 'auth/email-already-in-use') {
        msg = 'A portal login already exists for this mobile number or email on this shop.';
      }
      Swal.fire('Portal Login Error', msg, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function handleToggleCustomerBlock(customerId) {
    const cust = state.customers.find(function (c) { return c.id === customerId; });
    if (!cust) return;
    const isCurrentlyBlocked = String(cust.portalStatus || 'active').toLowerCase() === 'blocked';
    const nextStatus = isCurrentlyBlocked ? 'active' : 'blocked';

    await db.collection('customers').doc(customerId).update({
      portalStatus: nextStatus,
      updatedAt: new Date().toISOString()
    });
    if (cust.portalUid) {
      try {
        await db.collection('users').doc(cust.portalUid).update({ status: nextStatus });
      } catch (_) {}
    }
    cust.portalStatus = nextStatus;
    renderCustomersTable();
    showToast(nextStatus === 'blocked' ? 'Customer portal access blocked' : 'Customer portal access restored');
  }

  // --------------------------------------------------------------------------
  // INCOMING ORDER INSPECTOR & ACTIONS (1-CLICK APPROVE & MAKE BILL / DELIVER / CANCEL)
  // --------------------------------------------------------------------------
  function openOrderInspectorModal(orderId) {
    const order = state.orders.find(function (o) { return o.id === orderId; });
    if (!order) return;

    state.activeInspectOrderId = orderId;
    const status = String(order.status || 'pending').toLowerCase();
    const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
    const statusClass =
      status === 'approved' || status === 'delivered' ? 'cp-status-active' :
      status === 'cancelled' ? 'cp-status-blocked' : 'cp-status-pending';

    const cust = state.customers.find(function (c) { return c.id === order.customerId; }) || null;
    const currentKhata = Engine.roundMoney(cust ? (cust.balance || 0) : 0);
    const deliveryFee = Engine.roundMoney(order.deliveryFee || 0);
    const grandTotal = Engine.roundMoney(order.totalAmount || 0);
    const items = Array.isArray(order.items) ? order.items : [];

    $('orderDetailTitle').textContent = 'Order #' + (order.orderNo || order.id.slice(0, 8));
    $('orderDetailMeta').innerHTML =
      escapeHtml(formatShortDate(order.createdAt)) +
      ' · <span class="cp-status-text ' + statusClass + '">' + statusLabel + '</span>' +
      (order.linkedBillNo ? ' · <span class="cp-mono">Bill ' + escapeHtml(order.linkedBillNo) + '</span>' : '');

    const rowsHtml = items.map(function (it) {
      return '<tr>' +
        '<td><strong>' + escapeHtml(it.name || 'Item') + '</strong><div style="font-size:11px; color:var(--cp-text-soft);">' + escapeHtml(it.unit || 'Pcs') + '</div></td>' +
        '<td class="cp-num">' + Engine.roundMoney(it.qty || 0) + '</td>' +
        '<td class="cp-num">' + formatMoney(it.unitPrice || it.rate || 0) + '</td>' +
        '<td class="cp-num" style="font-weight:700;">' + formatMoney(it.lineTotal || 0) + '</td>' +
      '</tr>';
    }).join('');

    let controlsHtml = '';
    if (status === 'pending') {
      controlsHtml =
        '<div class="cp-form-grid" style="margin-top:14px;">' +
          '<div class="cp-field">' +
            '<label for="inspectPaidAmount">Cash Received Now (Optional, Rs)</label>' +
            '<input type="number" class="cp-input cp-mono" id="inspectPaidAmount" min="0" step="1" value="0" />' +
            '<small id="inspectBalancePreview">Added to Khata: ' + formatMoney(grandTotal) + ' · New Balance: ' + formatMoney(Engine.roundMoney(currentKhata + grandTotal)) + '</small>' +
          '</div>' +
          '<div class="cp-field">' +
            '<label for="inspectAdminNote">Shop Note / Rejection Reason (Optional)</label>' +
            '<input type="text" class="cp-input" id="inspectAdminNote" maxlength="260" value="' + escapeHtml(order.adminNote || '') + '" placeholder="e.g. Dispatched via rider, or out of stock reason..." />' +
            '<small>Visible to customer in their Orders &amp; Bill view.</small>' +
          '</div>' +
        '</div>' +
        '<div class="cp-modal-footer">' +
          '<button type="button" class="cp-btn cp-btn-danger" id="btnInspectCancelOrder"><i class="fas fa-times"></i> Cancel Order</button>' +
          '<button type="button" class="cp-btn cp-btn-primary" id="btnInspectApproveOrder"><i class="fas fa-check"></i> 1-Click Approve &amp; Make Bill</button>' +
        '</div>';
    } else if (status === 'approved') {
      controlsHtml =
        (order.adminNote ? '<div style="margin-top:12px; padding:10px 12px; border-radius:8px; background:var(--cp-surface-muted); font-size:12.5px;"><strong>Shop Note:</strong> ' + escapeHtml(order.adminNote) + '</div>' : '') +
        '<div class="cp-modal-footer">' +
          '<button type="button" class="cp-btn" id="btnInspectWhatsAppBill"><i class="fab fa-whatsapp"></i> Send Bill on WhatsApp</button>' +
          '<button type="button" class="cp-btn cp-btn-primary" id="btnInspectMarkDelivered"><i class="fas fa-truck"></i> Mark Delivered</button>' +
        '</div>';
    } else {
      controlsHtml =
        (order.adminNote ? '<div style="margin-top:12px; padding:10px 12px; border-radius:8px; background:var(--cp-surface-muted); font-size:12.5px;"><strong>' + (status === 'cancelled' ? 'Cancellation Reason: ' : 'Shop Note: ') + '</strong>' + escapeHtml(order.adminNote) + '</div>' : '') +
        '<div class="cp-modal-footer">' +
          (order.customerPhone
            ? '<button type="button" class="cp-btn" id="btnInspectWhatsAppBill"><i class="fab fa-whatsapp"></i> WhatsApp Customer</button>'
            : '') +
          '<button type="button" class="cp-btn" data-close-modal="orderDetailModal">Close</button>' +
        '</div>';
    }

    $('orderInspectorBody').innerHTML =
      '<div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:12px; padding:12px 14px; border:1px solid var(--cp-border); border-radius:var(--cp-radius-sm); background:var(--cp-surface-muted); margin-bottom:14px; font-size:13px;">' +
        '<div>' +
          '<div style="font-size:11px; color:var(--cp-text-soft); font-weight:600;">CUSTOMER</div>' +
          '<div style="font-weight:700;">' + escapeHtml(order.customerName || 'Customer') + '</div>' +
          '<div class="cp-mono" style="font-size:12px; color:var(--cp-text-muted);">' + escapeHtml(order.customerPhone || 'No phone') + '</div>' +
        '</div>' +
        '<div style="text-align:right;">' +
          '<div style="font-size:11px; color:var(--cp-text-soft); font-weight:600;">CURRENT KHATA BALANCE</div>' +
          '<div class="cp-mono ' + (currentKhata > 0 ? 'cp-status-pending' : 'cp-status-active') + '" style="font-size:16px; font-weight:800;">' + formatMoney(currentKhata) + '</div>' +
          '<div style="font-size:11px; color:var(--cp-text-soft);">' + (currentKhata > 0 ? 'Pending Udhaar' : (currentKhata < 0 ? 'Advance Credit' : 'Settled')) + '</div>' +
        '</div>' +
        '<div style="grid-column:1 / -1; border-top:1px solid var(--cp-border); padding-top:8px;">' +
          '<div style="font-size:12px;"><strong>Delivery Address:</strong> ' + escapeHtml(order.deliveryAddress || 'Shop Pickup / Not specified') + '</div>' +
          (order.deliveryNote ? '<div style="font-size:12px; margin-top:4px; color:var(--cp-text-muted);"><strong>Customer Note:</strong> ' + escapeHtml(order.deliveryNote) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="cp-table-wrap" style="margin-bottom:12px;">' +
        '<table class="cp-table">' +
          '<thead><tr><th>Item</th><th class="cp-num">Qty</th><th class="cp-num">Rate</th><th class="cp-num">Total</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +
      '<div style="display:flex; justify-content:space-between; align-items:center; padding:8px 4px; font-size:14px;">' +
        '<span style="color:var(--cp-text-soft);">' + items.length + ' items' + (deliveryFee > 0 ? ' · Delivery Fee: ' + formatMoney(deliveryFee) : '') + '</span>' +
        '<span style="font-weight:800; font-size:16px;">Order Total: <span class="cp-mono">' + formatMoney(grandTotal) + '</span></span>' +
      '</div>' +
      controlsHtml;

    const paidInput = $('inspectPaidAmount');
    if (paidInput) {
      paidInput.addEventListener('input', function () {
        const paid = Math.max(0, Engine.roundMoney(paidInput.value || 0));
        const rem = Engine.roundMoney(grandTotal - paid);
        const nextBal = Engine.roundMoney(currentKhata + rem);
        const prevEl = $('inspectBalancePreview');
        if (prevEl) {
          prevEl.textContent = 'Added to Khata: ' + formatMoney(rem) + ' · New Balance: ' + formatMoney(nextBal);
        }
      });
    }

    const btnApprove = $('btnInspectApproveOrder');
    if (btnApprove) {
      btnApprove.addEventListener('click', function () {
        const paid = Math.max(0, Engine.roundMoney($('inspectPaidAmount') ? $('inspectPaidAmount').value : 0));
        const note = $('inspectAdminNote') ? $('inspectAdminNote').value : '';
        handleApproveAndBillOrder(orderId, { paidAmount: paid, adminNote: note, skipConfirm: true });
      });
    }

    const btnCancel = $('btnInspectCancelOrder');
    if (btnCancel) {
      btnCancel.addEventListener('click', function () {
        const reason = $('inspectAdminNote') ? $('inspectAdminNote').value : '';
        handleCancelOrder(orderId, reason);
      });
    }

    const btnDeliver = $('btnInspectMarkDelivered');
    if (btnDeliver) {
      btnDeliver.addEventListener('click', function () {
        handleUpdateOrderStatus(orderId, 'delivered').then(function () {
          closeModal('orderDetailModal');
        });
      });
    }

    const btnWa = $('btnInspectWhatsAppBill');
    if (btnWa) {
      btnWa.addEventListener('click', function () {
        const shopName = (state.agencyData && (state.agencyData.name || state.agencyData.businessName)) || 'Our Shop';
        const msg = Engine.buildOrderApprovalWhatsAppText({
          shopName: shopName,
          currency: (state.agencyData && state.agencyData.currency) || 'Rs',
          order: order,
          bill: {
            billNo: order.linkedBillNo || '',
            customerName: order.customerName,
            grandTotal: order.totalAmount,
            paidAmount: order.paidAmount || 0,
            newBalance: currentKhata,
            adminNote: order.adminNote || ''
          }
        });
        openExternalLink(Engine.buildWhatsAppShareUrl(order.customerPhone || '', msg));
      });
    }

    // Re-bind close buttons inside freshly rendered modal body
    $('orderInspectorBody').querySelectorAll('[data-close-modal]').forEach(function (b) {
      b.addEventListener('click', function () { closeModal(b.dataset.closeModal); });
    });

    openModal('orderDetailModal');
  }

  async function handleApproveAndBillOrder(orderId, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const order = state.orders.find(function (o) { return o.id === orderId; });
    if (!order) return;

    if (!opts.skipConfirm) {
      const confirmRes = await Swal.fire({
        title: 'Approve & Convert to Bill?',
        text: 'This will create an official Bill for ' + formatMoney(order.totalAmount) + ', update ' + (order.customerName || 'Customer') + "'s Khata balance, and deduct ordered stock.",
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#059669',
        confirmButtonText: 'Approve & Make Bill'
      });
      if (!confirmRes.isConfirmed) return;
    }

    const cust = state.customers.find(function (c) { return c.id === order.customerId; }) || {
      id: order.customerId,
      name: order.customerName,
      phone: order.customerPhone,
      balance: 0
    };

    const paidAmount = Math.max(0, Engine.roundMoney(opts.paidAmount || 0));
    const adminNote = Engine.sanitizeText(opts.adminNote || '', 300);

    const res = Engine.buildBillFromCustomerOrder({
      order: order,
      orderId: order.id,
      customer: cust,
      agencyId: state.agencyId,
      paidAmount: paidAmount,
      deliveryFee: order.deliveryFee || 0,
      adminNote: adminNote,
      nowIso: new Date().toISOString()
    });
    if (!res.valid) {
      Swal.fire('Cannot Convert Order', res.error, 'error');
      return;
    }

    const billRef = db.collection('bills').doc();
    await billRef.set(res.bill);

    if (cust.id) {
      await db.collection('customers').doc(cust.id).update({
        balance: res.newCustomerBalance,
        updatedAt: res.bill.createdAt
      });
      cust.balance = res.newCustomerBalance;
    }

    // Deduct stock safely without letting negative stock crash
    for (const adj of res.stockAdjustments) {
      const localItem = state.stockItems.find(function (it) { return it.id === adj.itemId; });
      if (localItem) {
        const nextQty = Math.max(0, Number(localItem.qty || 0) - adj.qtyToDeduct);
        try {
          await db.collection('stock').doc(adj.itemId).update({ qty: nextQty, updatedAt: res.bill.createdAt });
          localItem.qty = nextQty;
        } catch (_) {}
      }
    }

    await db.collection('customer_orders').doc(orderId).update({
      status: 'approved',
      linkedBillId: billRef.id,
      linkedBillNo: res.bill.billNo,
      paidAmount: paidAmount,
      adminNote: adminNote,
      updatedAt: res.bill.createdAt
    });

    order.status = 'approved';
    order.linkedBillId = billRef.id;
    order.linkedBillNo = res.bill.billNo;
    order.paidAmount = paidAmount;
    order.adminNote = adminNote;

    closeModal('orderDetailModal');
    await publishPublicCatalogNow(true);
    renderAllViews();

    const shopName = (state.agencyData && (state.agencyData.name || state.agencyData.businessName)) || 'Our Shop';
    const waMsg = Engine.buildOrderApprovalWhatsAppText({
      shopName: shopName,
      currency: (state.agencyData && state.agencyData.currency) || 'Rs',
      order: order,
      bill: res.bill,
      adminNote: adminNote
    });

    const notifyRes = await Swal.fire({
      title: 'Bill ' + res.bill.billNo + ' Created!',
      text: 'Khata balance updated to ' + formatMoney(res.newCustomerBalance) + ' and stock deducted. Send bill confirmation to ' + (order.customerName || 'customer') + ' on WhatsApp?',
      icon: 'success',
      showCancelButton: Boolean(order.customerPhone),
      confirmButtonColor: '#059669',
      confirmButtonText: order.customerPhone ? 'Send on WhatsApp' : 'Done',
      cancelButtonText: 'Done'
    });
    if (order.customerPhone && notifyRes.isConfirmed) {
      openExternalLink(Engine.buildWhatsAppShareUrl(order.customerPhone, waMsg));
    }
  }

  async function handleCancelOrder(orderId, prefilledReason) {
    const order = state.orders.find(function (o) { return o.id === orderId; });
    if (!order) return;

    let reason = Engine.sanitizeText(prefilledReason || '', 260);
    if (!reason) {
      const promptRes = await Swal.fire({
        title: 'Cancel Online Order?',
        input: 'text',
        inputLabel: 'Optional reason shown to customer',
        inputPlaceholder: 'e.g. Item temporarily out of stock',
        showCancelButton: true,
        confirmButtonColor: '#dc2626',
        confirmButtonText: 'Cancel Order'
      });
      if (!promptRes.isConfirmed) return;
      reason = Engine.sanitizeText(promptRes.value || '', 260);
    }

    const nowIso = new Date().toISOString();
    await db.collection('customer_orders').doc(orderId).update({
      status: 'cancelled',
      adminNote: reason,
      updatedAt: nowIso
    });
    order.status = 'cancelled';
    order.adminNote = reason;
    closeModal('orderDetailModal');
    renderOrdersTable();
    renderHeaderAndKpis();
    showToast('Order cancelled');
  }

  async function handleUpdateOrderStatus(orderId, nextStatus) {
    const order = state.orders.find(function (o) { return o.id === orderId; });
    if (!order) return;
    const nowIso = new Date().toISOString();
    await db.collection('customer_orders').doc(orderId).update({
      status: nextStatus,
      updatedAt: nowIso
    });
    order.status = nextStatus;
    renderOrdersTable();
    renderHeaderAndKpis();
    showToast('Order marked as ' + nextStatus);
  }

  // --------------------------------------------------------------------------
  // SHARE & QR HELPERS
  // --------------------------------------------------------------------------
  async function copyShopLink() {
    const link = getShopPortalUrl();
    try {
      await navigator.clipboard.writeText(link);
      showToast('Shop portal link copied!');
    } catch (_) {
      const input = $('shopPortalLinkInput');
      if (input) {
        input.select();
        document.execCommand('copy');
        showToast('Shop portal link copied!');
      }
    }
  }

  function shareShopOnWhatsApp(customerPhone) {
    const shopName = (state.agencyData && (state.agencyData.name || state.agencyData.businessName)) || 'Our Shop';
    const link = getShopPortalUrl();
    const msg =
      'Assalam-o-Alaikum!\n' +
      shopName + ' ka Online Store ab live hai. Aap ghar baithay items, rates dekh sakte hain, online order bhej sakte hain aur apna Khata check kar sakte hain:\n\n' +
      link;
    const waUrl = Engine.buildWhatsAppShareUrl(customerPhone || '', msg);
    openExternalLink(waUrl);
  }

  function openQrPosterModal() {
    const shopName = (state.agencyData && (state.agencyData.name || state.agencyData.businessName)) || 'Your Shop';
    const link = getShopPortalUrl();
    $('qrShopTitle').textContent = shopName;
    $('qrShopLinkCaption').textContent = link;
    $('qrCodeImage').src = 'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=' + encodeURIComponent(link);
    openModal('qrPosterModal');
  }

  // --------------------------------------------------------------------------
  // EVENT BINDING
  // --------------------------------------------------------------------------
  function bindEvents() {
    // Tabs
    document.querySelectorAll('.cp-tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const target = btn.dataset.tab;
        state.activeTab = target;
        document.querySelectorAll('.cp-tab-btn').forEach(function (b) {
          const active = b.dataset.tab === target;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        document.querySelectorAll('.cp-panel').forEach(function (p) {
          p.classList.toggle('active', p.id === 'panel-' + target);
        });
      });
    });

    // Header actions
    $('btnCopyShopLink').addEventListener('click', copyShopLink);
    $('btnCopyLinkInline').addEventListener('click', copyShopLink);
    $('btnCopyFromQr').addEventListener('click', copyShopLink);
    $('btnShareShopWhatsApp').addEventListener('click', function () { shareShopOnWhatsApp(''); });
    $('btnShareWhatsAppInline').addEventListener('click', function () { shareShopOnWhatsApp(''); });
    $('btnOpenQrModal').addEventListener('click', openQrPosterModal);
    $('btnShowQrInline').addEventListener('click', openQrPosterModal);
    $('btnPrintQrPoster').addEventListener('click', function () { window.print(); });
    $('btnForceSyncCatalog').addEventListener('click', function () { publishPublicCatalogNow(false); });

    // Items filters & search
    $('itemSearchInput').addEventListener('input', function (e) {
      state.itemSearch = e.target.value || '';
      renderItemsGrid();
    });
    $('itemCategoryFilter').addEventListener('change', function (e) {
      state.itemCategory = e.target.value || 'all';
      renderItemsGrid();
    });
    $('itemStatusFilters').addEventListener('click', function (e) {
      const btn = e.target.closest('.cp-filter-btn');
      if (!btn) return;
      state.itemFilter = btn.dataset.filter;
      document.querySelectorAll('#itemStatusFilters .cp-filter-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderItemsGrid();
    });
    $('btnAddStoreItem').addEventListener('click', function () { openItemEditorModal(null); });

    // Item grid delegated events
    $('adminItemsGrid').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (action === 'save-price') {
        handleInlinePriceSave(id);
      } else if (action === 'edit-item') {
        const it = state.stockItems.find(function (x) { return x.id === id; });
        openItemEditorModal(it || null);
      } else if (action === 'upload-photo') {
        state.quickPhotoTargetItemId = id;
        const input = $('quickCardPhotoInput');
        input.value = '';
        input.click();
      } else if (action === 'delete-photo') {
        handleDeleteItemPhotoInstant(id);
      }
    });

    $('adminItemsGrid').addEventListener('change', function (e) {
      const el = e.target;
      if (!el || !el.dataset || !el.dataset.action) return;
      const action = el.dataset.action;
      const id = el.dataset.id;
      if (action === 'toggle-visible') {
        handleToggleItemFlag(id, 'portalHidden', !el.checked);
      } else if (action === 'toggle-featured') {
        handleToggleItemFlag(id, 'portalFeatured', el.checked);
      }
    });

    $('quickCardPhotoInput').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (file) handleQuickCardPhotoSelected(file);
    });

    // Item modal photo pick/clear & submit
    $('btnPickEditItemPhoto').addEventListener('click', function () {
      const input = $('editItemPhotoFile');
      input.value = '';
      input.click();
    });
    $('editItemPhotoFile').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      state.pendingModalImageFile = file;
      state.pendingModalImageCleared = false;
      const reader = new FileReader();
      reader.onload = function (ev) {
        $('editItemImgPreview').innerHTML = '<img src="' + ev.target.result + '" alt="Selected" style="width:100%;height:100%;object-fit:cover;" />';
      };
      reader.readAsDataURL(file);
    });
    $('btnClearEditItemPhoto').addEventListener('click', function () {
      state.pendingModalImageFile = null;
      state.pendingModalImageCleared = true;
      $('editItemImageUrl').value = '';
      $('editItemImgPreview').textContent = 'No Photo';
    });
    $('itemEditorForm').addEventListener('submit', handleSaveItemModal);

    // Storefront 3-View Mode selector & save
    $('defaultViewSelector').addEventListener('click', function (e) {
      const btn = e.target.closest('.cp-view-option');
      if (!btn) return;
      document.querySelectorAll('#defaultViewSelector .cp-view-option').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
    });
    $('btnSaveStorefrontSettings').addEventListener('click', handleSaveStorefrontSettings);

    // Shop logo upload/delete
    $('btnUploadShopLogo').addEventListener('click', function () {
      const input = $('shopLogoFileInput');
      input.value = '';
      input.click();
    });
    $('shopLogoFileInput').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (file) handleShopLogoUpload(file);
    });
    $('btnDeleteShopLogo').addEventListener('click', handleShopLogoDelete);

    // Customers filters, search & modal
    $('custSearchInput').addEventListener('input', function (e) {
      state.custSearch = e.target.value || '';
      renderCustomersTable();
    });
    $('custStatusFilters').addEventListener('click', function (e) {
      const btn = e.target.closest('.cp-filter-btn');
      if (!btn) return;
      state.custFilter = btn.dataset.filter;
      document.querySelectorAll('#custStatusFilters .cp-filter-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderCustomersTable();
    });
    $('btnAddPortalCustomer').addEventListener('click', function () {
      openCustomerLoginModal('create', null);
    });
    $('portalCustomersBody').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-cust-action]');
      if (!btn) return;
      const action = btn.dataset.custAction;
      const id = btn.dataset.id;
      const cust = state.customers.find(function (c) { return c.id === id; });
      if (!cust) return;
      if (action === 'enable') openCustomerLoginModal('enable', cust);
      else if (action === 'toggle-block') handleToggleCustomerBlock(id);
      else if (action === 'whatsapp') shareShopOnWhatsApp(cust.phone || cust.mobile || '');
    });
    $('customerLoginForm').addEventListener('submit', handleSubmitCustomerLogin);

    // Orders search, filters & actions
    const orderSearchEl = $('orderSearchInput');
    if (orderSearchEl) {
      orderSearchEl.addEventListener('input', function (e) {
        state.orderSearch = e.target.value || '';
        renderOrdersTable();
      });
    }
    $('orderStatusFilters').addEventListener('click', function (e) {
      const btn = e.target.closest('.cp-filter-btn');
      if (!btn) return;
      state.orderFilter = btn.dataset.filter;
      document.querySelectorAll('#orderStatusFilters .cp-filter-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderOrdersTable();
    });
    $('btnRefreshOrders').addEventListener('click', function () {
      loadAllPortalAdminData().then(function () { showToast('Orders refreshed'); });
    });
    $('adminOrdersBody').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-order-action]');
      if (!btn) return;
      const action = btn.dataset.orderAction;
      const id = btn.dataset.id;
      if (action === 'inspect') openOrderInspectorModal(id);
      else if (action === 'approve') handleApproveAndBillOrder(id);
      else if (action === 'deliver') handleUpdateOrderStatus(id, 'delivered');
      else if (action === 'cancel') handleCancelOrder(id, '');
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () { closeModal(btn.dataset.closeModal); });
    });
    document.querySelectorAll('.cp-modal-backdrop').forEach(function (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });
  }

  // --------------------------------------------------------------------------
  // BOOTSTRAP AUTH GUARD
  // --------------------------------------------------------------------------
  bindEvents();

  auth.onAuthStateChanged(async function (user) {
    if (!user) {
      window.location.href = 'auth.html';
      return;
    }
    state.currentUser = user;

    try {
      const uSnap = await db.collection('users').doc(user.uid).get();
      const profile = uSnap.exists ? uSnap.data() : {};
      state.userProfile = profile;

      const role = String(profile.role || '').toLowerCase();
      if (role === 'customer') {
        window.location.href = 'customer-portal.html';
        return;
      }
      if (role && role !== 'owner' && role !== 'super-admin') {
        window.location.href = 'dashboard.html';
        return;
      }

      const activeOverride = localStorage.getItem('eb_active_agency_id');
      state.agencyId = (activeOverride && activeOverride !== 'super-admin-hq')
        ? activeOverride
        : (profile.agencyId || '');

      if (!state.agencyId || state.agencyId === 'super-admin-hq') {
        // Super Admin viewing without a branch selected — resolve first agency cleanly
        const firstAgency = await db.collection('agencies').limit(1).get();
        if (!firstAgency.empty) {
          state.agencyId = firstAgency.docs[0].id;
        }
      }

      if (!state.agencyId) {
        $('adminShopName').textContent = 'Select a Shop Branch First';
        return;
      }

      await loadAllPortalAdminData();
    } catch (err) {
      console.error('Portal Admin init failed:', err);
      Swal.fire('Load Error', err.message || 'Could not initialize Customer Portal Control Panel.', 'error');
    }
  });
})();
