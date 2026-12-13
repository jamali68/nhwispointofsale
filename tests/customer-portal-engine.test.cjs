/**
 * ============================================================================
 * 🧪 PHASE 1 UNIT TEST SUITE — DEDICATED CUSTOMER PORTAL CORE ENGINE
 * ============================================================================
 * Tests both:
 *   1. ESM core module (`src/core/customer-portal-engine.js`)
 *   2. Browser mirror (`public/customer-portal-engine.js`) parity
 *   3. Firestore rules isolation check (`firestore.rules`)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');

async function runTests() {
  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      passed += 1;
      console.log(`  ✅ ${name}`);
    } catch (err) {
      failed += 1;
      console.error(`  ❌ ${name}\n     ${err.stack || err.message}`);
    }
  }

  // Load ESM core module
  const coreUrl = pathToFileURL(path.join(ROOT, 'src/core/customer-portal-engine.js')).href;
  const core = await import(coreUrl);

  // Load browser mirror into isolated VM context
  const browserCode = fs.readFileSync(path.join(ROOT, 'public/customer-portal-engine.js'), 'utf8');
  const sandbox = { window: {} };
  sandbox.globalThis = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(browserCode, sandbox);
  const browserEngine = sandbox.window.EBCustomerPortalEngine;

  console.log('\n🛒 Running Phase 1 Customer Portal Core Engine Tests...\n');

  await test('1. Browser mirror exposes all core functions cleanly', () => {
    assert.ok(browserEngine && typeof browserEngine === 'object');
    const expectedFns = [
      'roundMoney',
      'sanitizeText',
      'normalizeEmail',
      'normalizePhoneDigits',
      'resolvePortalAuthEmail',
      'isSyntheticPortalEmail',
      'buildPublicShopCatalog',
      'matchExistingCustomer',
      'buildCustomerOrderPayload',
      'computeCustomerLedgerSummary',
      'buildBillFromCustomerOrder',
      'filterBillsByPeriod',
      'filterAdminOnlineOrders',
      'buildCustomerKhataStatementText',
      'buildOrderApprovalWhatsAppText',
      'buildShopPortalLink',
      'buildWhatsAppShareUrl'
    ];
    for (const fnName of expectedFns) {
      assert.strictEqual(typeof core[fnName], 'function', `core.${fnName} missing`);
      assert.strictEqual(typeof browserEngine[fnName], 'function', `browser.${fnName} missing`);
    }
  });

  await test('2. Public shop catalog STRICTLY strips purchasePrice, cost, margin, profit & supplier info', () => {
    const agency = {
      id: 'shop_kiryana_01',
      name: 'Madina General Store',
      city: 'Lahore',
      phone: '0300-1234567',
      portalOrderingEnabled: true,
      secretInternalPin: '9999'
    };
    const stock = [
      {
        id: 'itm_1',
        name: 'Sugar 1kg',
        category: 'Grocery',
        unit: 'Kg',
        salePrice: 155,
        purchasePrice: 132,
        costPrice: 130,
        tradePriceTP: 135,
        margin: 23,
        profit: 23,
        supplierName: 'Secret Wholesale Mills',
        qty: 45,
        mrp: 165
      },
      {
        id: 'itm_hidden',
        name: 'Internal Staff Item',
        salePrice: 500,
        qty: 10,
        portalHidden: true
      },
      {
        id: 'itm_deleted',
        name: 'Old Item',
        salePrice: 100,
        qty: 5,
        isDeleted: true
      },
      {
        id: 'itm_zero',
        name: 'Unpriced Item',
        salePrice: 0,
        qty: 5
      }
    ];

    const catalog = core.buildPublicShopCatalog(agency, stock, { nowIso: '2026-12-10T10:00:00.000Z' });
    const browserCatalog = browserEngine.buildPublicShopCatalog(agency, stock, { nowIso: '2026-12-10T10:00:00.000Z' });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(catalog)), JSON.parse(JSON.stringify(browserCatalog)));

    assert.strictEqual(catalog.agencyId, 'shop_kiryana_01');
    assert.strictEqual(catalog.shopName, 'Madina General Store');
    assert.strictEqual(catalog.itemCount, 1);
    assert.strictEqual(catalog.secretInternalPin, undefined);

    const item = catalog.items[0];
    assert.strictEqual(item.name, 'Sugar 1kg');
    assert.strictEqual(item.salePrice, 155);
    assert.strictEqual(item.mrp, 165);
    assert.strictEqual(item.inStock, true);
    assert.strictEqual(item.availableQtyLabel, 'In Stock');

    // Verify ZERO sensitive cost/margin/supplier keys exist anywhere in serialized JSON
    const serialized = JSON.stringify(catalog);
    for (const forbidden of [
      'purchasePrice',
      'costPrice',
      'tradePrice',
      'margin',
      'profit',
      'supplierName',
      'Secret Wholesale',
      'secretInternalPin',
      '132',
      '130'
    ]) {
      assert.strictEqual(serialized.includes(forbidden), false, `Forbidden token leaked: ${forbidden}`);
    }
  });

  await test('3. Dual Mobile Number & Email auth identity resolution works cleanly', () => {
    const byPhone1 = core.resolvePortalAuthEmail('0300-1234567', 'shop_kiryana_01');
    const byPhone2 = core.resolvePortalAuthEmail('+92 300 1234567', 'shop_kiryana_01');
    assert.strictEqual(byPhone1.valid, true);
    assert.strictEqual(byPhone1.mode, 'phone');
    assert.strictEqual(byPhone1.authEmail, byPhone2.authEmail);
    assert.strictEqual(core.isSyntheticPortalEmail(byPhone1.authEmail), true);

    const byEmail = core.resolvePortalAuthEmail('Buyer@Example.com', 'shop_kiryana_01');
    assert.strictEqual(byEmail.valid, true);
    assert.strictEqual(byEmail.mode, 'email');
    assert.strictEqual(byEmail.authEmail, 'buyer@example.com');
    assert.strictEqual(core.isSyntheticPortalEmail(byEmail.authEmail), false);

    const invalid = core.resolvePortalAuthEmail('12345', 'shop_kiryana_01');
    assert.strictEqual(invalid.valid, false);
  });

  await test('4. Existing Admin customer matching prevents duplicate Khatas (phone & email)', () => {
    const existingCustomers = [
      { id: 'cust_1', agencyId: 'shop_A', name: 'Bilal Traders', phone: '0301-7654321', email: 'bilal@shop.pk', balance: 4500 },
      { id: 'cust_2', agencyId: 'shop_B', name: 'Other Shop Bilal', phone: '+923017654321', balance: 999 }
    ];

    const phoneMatch = core.matchExistingCustomer(existingCustomers, {
      agencyId: 'shop_A',
      phone: '+92 301 765 4321'
    });
    assert.strictEqual(phoneMatch.matched, true);
    assert.strictEqual(phoneMatch.matchReason, 'phone');
    assert.strictEqual(phoneMatch.customer.id, 'cust_1');

    const emailMatch = core.matchExistingCustomer(existingCustomers, {
      agencyId: 'shop_A',
      phone: '0345-0000000',
      email: 'BILAL@shop.pk'
    });
    assert.strictEqual(emailMatch.matched, true);
    assert.strictEqual(emailMatch.matchReason, 'email');
    assert.strictEqual(emailMatch.customer.id, 'cust_1');

    const noMatch = core.matchExistingCustomer(existingCustomers, {
      agencyId: 'shop_A',
      phone: '0321-9998887',
      email: 'newbuyer@example.com'
    });
    assert.strictEqual(noMatch.matched, false);
    assert.strictEqual(noMatch.customer, null);
  });

  await test('5. Order payload validation enforces authoritative catalog prices & blocks suspended customers', () => {
    const catalogMap = {
      itm_1: { id: 'itm_1', name: 'Cooking Oil 1L', unit: 'Pkt', salePrice: 540 }
    };

    // Attempted client price tampering (1 Rs instead of 540 Rs) is overridden by catalogMap
    const validRes = core.buildCustomerOrderPayload({
      agencyId: 'shop_A',
      customer: { id: 'cust_1', name: 'Usman', phone: '03001112223', portalStatus: 'active', portalUid: 'uid_1' },
      items: [{ itemId: 'itm_1', qty: 3, unitPrice: 1 }],
      catalogItemsMap: catalogMap,
      deliveryAddress: 'House 12, Street 4 <script>alert(1)</script>',
      deliveryNote: 'Deliver before 6pm',
      nowIso: '2026-12-10T11:00:00.000Z',
      orderSuffix: 'AB12'
    });
    assert.strictEqual(validRes.valid, true);
    assert.strictEqual(validRes.order.orderNo, 'CO-20261210-AB12');
    assert.strictEqual(validRes.order.items[0].unitPrice, 540);
    assert.strictEqual(validRes.order.totalAmount, 1620);
    assert.strictEqual(validRes.order.status, 'pending');
    assert.strictEqual(validRes.order.deliveryAddress.includes('<script>'), false);

    // Blocked customer is rejected
    const blockedRes = core.buildCustomerOrderPayload({
      agencyId: 'shop_A',
      customer: { id: 'cust_1', name: 'Usman', portalStatus: 'blocked' },
      items: [{ itemId: 'itm_1', qty: 1 }],
      catalogItemsMap: catalogMap
    });
    assert.strictEqual(blockedRes.valid, false);
    assert.ok(blockedRes.error.toLowerCase().includes('blocked'));
  });

  await test('6. Customer Purchase, Khata & Item-Wise History computes accurately with ZERO sales targets', () => {
    const nowMs = Date.parse('2026-12-10T12:00:00.000Z');
    const bills = [
      {
        id: 'b1',
        createdAt: '2026-12-05T09:00:00.000Z',
        grandTotal: 2000,
        paidAmount: 1500,
        status: 'completed',
        items: [
          { name: 'Sugar 1kg', unit: 'Kg', qty: 5, rate: 160, total: 800 },
          { name: 'Tea Pack', unit: 'Box', qty: 2, rate: 600, total: 1200 }
        ]
      },
      {
        id: 'b2',
        createdAt: '2026-08-01T09:00:00.000Z',
        grandTotal: 1000,
        paidAmount: 1000,
        status: 'completed',
        items: [
          { name: 'Sugar 1kg', unit: 'Kg', qty: 5, rate: 200, total: 1000 }
        ]
      },
      {
        id: 'b_cancelled',
        createdAt: '2026-12-09T09:00:00.000Z',
        grandTotal: 5000,
        paidAmount: 0,
        status: 'cancelled',
        items: [{ name: 'Cancelled Item', unit: 'Pcs', qty: 10, rate: 500, total: 5000 }]
      }
    ];
    const orders = [
      { id: 'o1', createdAt: '2026-12-10T08:00:00.000Z', status: 'pending' },
      { id: 'o2', createdAt: '2026-12-06T08:00:00.000Z', status: 'delivered' }
    ];

    const allSummary = core.computeCustomerLedgerSummary({
      customer: { id: 'cust_1', balance: 500 },
      bills,
      onlineOrders: orders,
      period: 'all',
      nowMs
    });

    assert.strictEqual(allSummary.totalPurchased, 3000);
    assert.strictEqual(allSummary.totalPaid, 2500);
    assert.strictEqual(allSummary.pendingKhata, 500);
    assert.strictEqual(allSummary.khataStatus, 'udhaar');
    assert.strictEqual(allSummary.totalBillsCount, 2);
    assert.strictEqual(allSummary.pendingOrdersCount, 1);
    assert.strictEqual(allSummary.deliveredOrdersCount, 1);
    assert.strictEqual(allSummary.itemHistory.length, 2);
    assert.strictEqual(allSummary.itemHistory[0].name, 'Sugar 1kg');
    assert.strictEqual(allSummary.itemHistory[0].totalQty, 10);
    assert.strictEqual(allSummary.itemHistory[0].totalSpent, 1800);

    // Ensure ZERO sales target keys exist
    const keysStr = JSON.stringify(allSummary).toLowerCase();
    assert.strictEqual(keysStr.includes('target'), false, 'Customer summary must never include sales targets');

    // Period filtering (this_month excludes August bill)
    const monthSummary = core.computeCustomerLedgerSummary({
      customer: { id: 'cust_1', balance: 500 },
      bills,
      onlineOrders: orders,
      period: 'this_month',
      nowMs
    });
    assert.strictEqual(monthSummary.totalPurchased, 2000);
    assert.strictEqual(monthSummary.totalBillsCount, 1);
    assert.strictEqual(monthSummary.pendingKhata, 500);
  });

  await test('7. 1-Click Order-to-Bill conversion builds standard bill, new balance & stock deductions', () => {
    const order = {
      id: 'ord_99',
      orderNo: 'CO-20261210-AB12',
      agencyId: 'shop_A',
      customerId: 'cust_1',
      customerName: 'Usman',
      customerPhone: '03001112223',
      deliveryAddress: 'Main Bazar',
      deliveryNote: 'Call on arrival',
      status: 'pending',
      items: [
        { itemId: 'itm_1', name: 'Cooking Oil 1L', unit: 'Pkt', qty: 3, unitPrice: 540, lineTotal: 1620 }
      ]
    };

    const res = core.buildBillFromCustomerOrder({
      order,
      customer: { id: 'cust_1', balance: 500 },
      billNo: 'INV-20261210-001',
      nowIso: '2026-12-10T12:30:00.000Z'
    });

    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.bill.source, 'customer_portal');
    assert.strictEqual(res.bill.customerOrderId, 'ord_99');
    assert.strictEqual(res.bill.grandTotal, 1620);
    assert.strictEqual(res.bill.previousBalance, 500);
    assert.strictEqual(res.newCustomerBalance, 2120);
    assert.strictEqual(res.bill.newBalance, 2120);
    assert.deepStrictEqual(res.stockAdjustments, [{ itemId: 'itm_1', qtyToDeduct: 3 }]);
  });

  await test('8. Shop portal link & WhatsApp share URLs format cleanly', () => {
    const link = core.buildShopPortalLink('https://nhpos.app/', 'shop_01');
    assert.strictEqual(link, 'https://nhpos.app/customer-portal.html?shop=shop_01');

    const wa = core.buildWhatsAppShareUrl('0300-1234567', 'Hello Shop');
    assert.strictEqual(wa, 'https://wa.me/923001234567?text=Hello%20Shop');
  });

  await test('9. Firestore rules include isolated public_shop_catalogs, public_shop_item_media & customer_orders blocks', () => {
    const rulesText = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
    assert.ok(rulesText.includes('match /public_shop_catalogs/{agencyId}'));
    assert.ok(rulesText.includes('match /public_shop_item_media/{mediaId}'));
    assert.ok(rulesText.includes('match /customer_orders/{orderId}'));
  });

  await test('10. Storefront 3 view modes, default view config & advance storefront settings serialize safely', () => {
    assert.deepStrictEqual(Array.from(core.ALLOWED_VIEW_MODES), ['grid', 'list', 'catalog']);
    assert.strictEqual(core.normalizeViewMode('LIST'), 'list');
    assert.strictEqual(core.normalizeViewMode('catalog'), 'catalog');
    assert.strictEqual(core.normalizeViewMode('unknown_view'), 'grid');

    const catalog = core.buildPublicShopCatalog(
      { id: 'shop_v2', name: 'Al-Rehman Mart' },
      [{ id: 'i1', name: 'Basmati Rice 5kg', salePrice: 1850, portalFeatured: true, portalDescription: 'Super Kernel', qty: 20 }],
      {
        defaultViewMode: 'catalog',
        allowViewSwitch: true,
        announcement: 'Free delivery above Rs 2000',
        minOrderAmount: 500,
        deliveryFee: 150,
        freeDeliveryAbove: 2000,
        wishlistEnabled: true,
        profileEditEnabled: true,
        nowIso: '2026-12-10T15:00:00.000Z'
      }
    );
    assert.strictEqual(catalog.storefrontConfig.defaultViewMode, 'catalog');
    assert.strictEqual(catalog.storefrontConfig.allowViewSwitch, true);
    assert.strictEqual(catalog.storefrontConfig.minOrderAmount, 500);
    assert.strictEqual(catalog.storefrontConfig.freeDeliveryAbove, 2000);
    assert.strictEqual(catalog.storefrontConfig.wishlistEnabled, true);
    assert.strictEqual(catalog.items[0].featured, true);
    assert.strictEqual(catalog.items[0].description, 'Super Kernel');
  });

  await test('11. HD image URL sanitizer allows safe HTTPS & raster WebP/JPEG data URLs while blocking SVG/XSS', () => {
    assert.strictEqual(
      core.sanitizeSafeImageUrl('https://cdn.example.com/item.webp'),
      'https://cdn.example.com/item.webp'
    );
    const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    assert.strictEqual(core.sanitizeSafeImageUrl(validWebp), validWebp);
    assert.strictEqual(core.sanitizeSafeImageUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), '');
    assert.strictEqual(core.sanitizeSafeImageUrl('javascript:alert(1)'), '');
  });

  await test('12. Wishlist toggle & Customer Profile update sanitizer prevent privilege/balance escalation', () => {
    const step1 = core.toggleWishlistItem([], 'itm_1');
    assert.deepStrictEqual(step1.wishlist, ['itm_1']);
    assert.strictEqual(step1.added, true);

    const step2 = core.toggleWishlistItem(step1.wishlist, 'itm_1');
    assert.deepStrictEqual(step2.wishlist, []);
    assert.strictEqual(step2.added, false);

    const safePatch = core.sanitizeCustomerProfileUpdate({
      name: 'Tariq Mahmood',
      address: 'Street 7, Rawalpindi',
      preferredViewMode: 'list',
      role: 'super-admin',
      balance: -999999,
      agencyId: 'other_shop',
      portalStatus: 'active'
    });
    assert.strictEqual(safePatch.name, 'Tariq Mahmood');
    assert.strictEqual(safePatch.preferredViewMode, 'list');
    assert.strictEqual(safePatch.role, undefined);
    assert.strictEqual(safePatch.balance, undefined);
    assert.strictEqual(safePatch.agencyId, undefined);
    assert.strictEqual(safePatch.portalStatus, undefined);
  });

  await test('13. Phase 2 dedicated Shop Admin Control Panel files exist & are wired cleanly into sidebar', () => {
    const adminHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.html'), 'utf8');
    const adminJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.js'), 'utf8');
    const sidebarJs = fs.readFileSync(path.join(ROOT, 'public/sidebar.js'), 'utf8');

    assert.ok(adminHtml.includes('customer-portal-engine.js'));
    assert.ok(adminHtml.includes('customer-portal-admin.js'));
    assert.ok(adminHtml.includes('defaultViewSelector'));
    assert.ok(adminJs.includes('uploadHighQualityImageInstant'));
    assert.ok(adminJs.includes('handleDeleteItemPhotoInstant'));
    assert.ok(adminJs.includes('handleInlinePriceSave'));
    assert.ok(adminJs.includes('createCustomerAuthInSecondaryApp'));
    assert.strictEqual(adminJs.includes('window.open('), false, 'Should avoid window.open in iframe environment');
    assert.ok(sidebarJs.includes('customer-portal-admin.html'));
  });

  await test('14. Phase 3 dedicated Customer Storefront supports 3 views, Dual Auth, Self-Signup, Wishlist, Cart & Profile', () => {
    const portalHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal.html'), 'utf8');
    const portalJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal.js'), 'utf8');

    assert.ok(portalHtml.includes('customer-portal-engine.js'));
    assert.ok(portalHtml.includes('customer-portal.js'));
    assert.ok(portalHtml.includes('data-view-mode="grid"'));
    assert.ok(portalHtml.includes('data-view-mode="list"'));
    assert.ok(portalHtml.includes('data-view-mode="catalog"'));
    assert.ok(portalHtml.includes('view-wishlist'));
    assert.ok(portalHtml.includes('view-profile'));
    assert.ok(portalHtml.includes('sfCartDrawer'));

    assert.ok(portalJs.includes('resolvePortalAuthEmail'));
    assert.ok(portalJs.includes('matchExistingCustomer'));
    assert.ok(portalJs.includes('toggleWishlistItem'));
    assert.ok(portalJs.includes('sanitizeCustomerProfileUpdate'));
    assert.ok(portalJs.includes('buildCustomerOrderPayload'));
    assert.ok(portalJs.includes('openProductQuickView'));
    assert.strictEqual(portalJs.includes('window.open('), false, 'Should avoid window.open in iframe environment');
    assert.strictEqual(portalJs.includes('window.alert('), false, 'Should avoid window.alert in iframe environment');
  });

  await test('15. Customer role isolation redirects are wired cleanly in auth.js and sidebar.js', () => {
    const authJs = fs.readFileSync(path.join(ROOT, 'public/auth.js'), 'utf8');
    const sidebarJs = fs.readFileSync(path.join(ROOT, 'public/sidebar.js'), 'utf8');

    assert.ok(authJs.includes("resolvedRole === 'customer'"));
    assert.ok(authJs.includes('customer-portal.html'));
    assert.ok(sidebarJs.includes("role === 'customer'"));
    assert.ok(sidebarJs.includes('customer-portal.html'));
  });

  await test('16. Phase 4 buildBillFromCustomerOrder handles deliveryFee, partial cash received, adminNote & browser mirror parity', () => {
    const order = {
      id: 'ord_p4_01',
      orderNo: 'CO-20261212-P401',
      agencyId: 'shop_A',
      customerId: 'cust_1',
      customerName: 'Usman',
      customerPhone: '03001112223',
      deliveryAddress: 'Block C, Model Town',
      deliveryNote: 'Ring bell twice',
      deliveryFee: 150,
      status: 'pending',
      items: [
        { itemId: 'itm_1', name: 'Basmati Rice 5kg', unit: 'Bag', qty: 2, unitPrice: 1850, lineTotal: 3700 },
        { itemId: 'itm_2', name: 'Cooking Oil 1L', unit: 'Pkt', qty: 1, unitPrice: 550, lineTotal: 550 }
      ]
    };

    const params = {
      order,
      customer: { id: 'cust_1', balance: 1000 },
      paidAmount: 2000,
      deliveryFee: 150,
      adminNote: 'Dispatched via rider Bilal <script>x</script>',
      billNo: 'INV-20261212-P401',
      nowIso: '2026-12-12T15:00:00.000Z'
    };

    const res = core.buildBillFromCustomerOrder(params);
    const browserRes = browserEngine.buildBillFromCustomerOrder(params);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(res)), JSON.parse(JSON.stringify(browserRes)));

    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.bill.subtotal, 4250);
    assert.strictEqual(res.bill.deliveryFee, 150);
    assert.strictEqual(res.bill.grandTotal, 4400);
    assert.strictEqual(res.bill.paidAmount, 2000);
    assert.strictEqual(res.bill.remainingAmount, 2400);
    assert.strictEqual(res.bill.paymentStatus, 'partial');
    assert.strictEqual(res.bill.paymentMethod, 'credit');
    assert.strictEqual(res.newCustomerBalance, 3400);
    assert.strictEqual(res.bill.newBalance, 3400);
    assert.strictEqual(res.bill.adminNote.includes('<script>'), false);
    assert.deepStrictEqual(res.stockAdjustments, [
      { itemId: 'itm_1', qtyToDeduct: 2 },
      { itemId: 'itm_2', qtyToDeduct: 1 }
    ]);

    // Full cash payment sets paymentStatus = paid and paymentMethod = cash
    const paidFull = core.buildBillFromCustomerOrder({ ...params, paidAmount: 4400 });
    assert.strictEqual(paidFull.bill.paymentStatus, 'paid');
    assert.strictEqual(paidFull.bill.paymentMethod, 'cash');
    assert.strictEqual(paidFull.bill.remainingAmount, 0);
    assert.strictEqual(paidFull.newCustomerBalance, 1000);
  });

  await test('17. Phase 4 filterBillsByPeriod filters all/this_month/last_90_days, excludes cancelled/void & sorts newest-first', () => {
    const nowMs = Date.parse('2026-12-12T12:00:00.000Z');
    const bills = [
      { id: 'b_old', createdAt: '2026-06-01T10:00:00.000Z', grandTotal: 500, status: 'completed' },
      { id: 'b_90d', createdAt: '2026-10-15T10:00:00.000Z', grandTotal: 900, status: 'completed' },
      { id: 'b_month_1', createdAt: '2026-12-03T10:00:00.000Z', grandTotal: 1200, status: 'completed' },
      { id: 'b_month_2', createdAt: '2026-12-11T10:00:00.000Z', grandTotal: 1500, status: 'completed' },
      { id: 'b_cancelled', createdAt: '2026-12-12T08:00:00.000Z', grandTotal: 9999, status: 'cancelled' },
      { id: 'b_void', createdAt: '2026-12-12T09:00:00.000Z', grandTotal: 8888, status: 'void' },
      { id: 'b_deleted', createdAt: '2026-12-12T10:00:00.000Z', grandTotal: 7777, isDeleted: true }
    ];

    const allRes = core.filterBillsByPeriod(bills, 'all', nowMs);
    const browserAll = browserEngine.filterBillsByPeriod(bills, 'all', nowMs);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(allRes)), JSON.parse(JSON.stringify(browserAll)));
    assert.deepStrictEqual(allRes.map((b) => b.id), ['b_month_2', 'b_month_1', 'b_90d', 'b_old']);

    const monthRes = core.filterBillsByPeriod(bills, 'this_month', nowMs);
    assert.deepStrictEqual(monthRes.map((b) => b.id), ['b_month_2', 'b_month_1']);

    const ninetyRes = core.filterBillsByPeriod(bills, 'last_90_days', nowMs);
    assert.deepStrictEqual(ninetyRes.map((b) => b.id), ['b_month_2', 'b_month_1', 'b_90d']);
  });

  await test('18. Phase 4 filterAdminOnlineOrders filters cleanly by status & multi-field search query', () => {
    const orders = [
      {
        id: 'o1',
        orderNo: 'CO-20261212-AA11',
        status: 'pending',
        customerName: 'Bilal Traders',
        customerPhone: '0300-1112233',
        deliveryAddress: 'Johar Town',
        items: [{ name: 'Super Kernel Rice' }]
      },
      {
        id: 'o2',
        orderNo: 'CO-20261212-BB22',
        status: 'approved',
        linkedBillNo: 'INV-8899',
        customerName: 'Ayesha Mart',
        customerPhone: '0321-9998877',
        deliveryAddress: 'Gulberg III',
        items: [{ name: 'Tapal Tea 900g' }]
      },
      {
        id: 'o3',
        orderNo: 'CO-20261211-CC33',
        status: 'cancelled',
        customerName: 'Zain Store',
        customerPhone: '0345-4445566',
        adminNote: 'Out of stock',
        items: [{ name: 'Cooking Oil 5L' }]
      }
    ];

    const byStatus = core.filterAdminOnlineOrders(orders, { status: 'pending' });
    assert.deepStrictEqual(byStatus.map((o) => o.id), ['o1']);

    const byItem = core.filterAdminOnlineOrders(orders, { status: 'all', query: 'tapal tea' });
    assert.deepStrictEqual(byItem.map((o) => o.id), ['o2']);

    const byBillNo = core.filterAdminOnlineOrders(orders, { status: 'approved', query: 'INV-8899' });
    assert.deepStrictEqual(byBillNo.map((o) => o.id), ['o2']);

    const byPhone = core.filterAdminOnlineOrders(orders, { status: 'all', query: '0345-444' });
    const browserByPhone = browserEngine.filterAdminOnlineOrders(orders, { status: 'all', query: '0345-444' });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(byPhone)), JSON.parse(JSON.stringify(browserByPhone)));
    assert.deepStrictEqual(byPhone.map((o) => o.id), ['o3']);
  });

  await test('19. Phase 4 WhatsApp Statement & Order Approval texts format cleanly with zero target/cost leaks & mirror parity', () => {
    const stmtParams = {
      shopName: 'Madina General Store',
      customerName: 'Usman Ali',
      currency: 'Rs',
      summary: {
        period: 'this_month',
        totalPurchased: 12500,
        totalPaid: 10000,
        pendingKhata: 2500,
        khataStatus: 'udhaar',
        totalBillsCount: 4,
        itemHistory: [
          { name: 'Sugar 1kg', totalQty: 20, unit: 'Kg', totalSpent: 3200 },
          { name: 'Cooking Oil 1L', totalQty: 10, unit: 'Pkt', totalSpent: 5400 }
        ]
      }
    };
    const stmtText = core.buildCustomerKhataStatementText(stmtParams);
    const browserStmtText = browserEngine.buildCustomerKhataStatementText(stmtParams);
    assert.strictEqual(stmtText, browserStmtText);
    assert.ok(stmtText.includes('Madina General Store'));
    assert.ok(stmtText.includes('Usman Ali'));
    assert.ok(stmtText.includes('This Month'));
    assert.ok(stmtText.includes('Pending Udhaar'));
    assert.ok(stmtText.includes('Sugar 1kg'));
    const lowerStmt = stmtText.toLowerCase();
    assert.strictEqual(lowerStmt.includes('target'), false, 'Statement must never mention sales targets');
    assert.strictEqual(lowerStmt.includes('profit'), false, 'Statement must never mention profit');
    assert.strictEqual(lowerStmt.includes('purchaseprice'), false, 'Statement must never mention cost');

    const approvalParams = {
      shopName: 'Madina General Store',
      currency: 'Rs',
      order: { orderNo: 'CO-20261212-P401', customerName: 'Usman Ali' },
      bill: {
        billNo: 'INV-20261212-P401',
        customerName: 'Usman Ali',
        grandTotal: 4400,
        paidAmount: 2000,
        newBalance: 3400,
        adminNote: 'Rider arriving at 5 PM'
      }
    };
    const approvalText = core.buildOrderApprovalWhatsAppText(approvalParams);
    const browserApprovalText = browserEngine.buildOrderApprovalWhatsAppText(approvalParams);
    assert.strictEqual(approvalText, browserApprovalText);
    assert.ok(approvalText.includes('#CO-20261212-P401'));
    assert.ok(approvalText.includes('INV-20261212-P401'));
    assert.ok(approvalText.includes('Cash Received'));
    assert.ok(approvalText.includes('Updated Pending Khata'));
    assert.ok(approvalText.includes('Rider arriving at 5 PM'));
  });

  await test('20. Phase 4 Customer Khata Statement & Admin Order Inspector UI wiring is complete and iframe-safe', () => {
    const portalHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal.html'), 'utf8');
    const portalJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal.js'), 'utf8');
    const adminHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.html'), 'utf8');
    const adminJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.js'), 'utf8');

    // Customer Portal Phase 4 Ledger, Print & Bill Modal checks
    assert.ok(portalHtml.includes('id="sfBillModal"'));
    assert.ok(portalHtml.includes('@media print'));
    assert.ok(portalJs.includes('openBillDetailModal'));
    assert.ok(portalJs.includes('data-khata-period'));
    assert.ok(portalJs.includes('data-khata-tab'));
    assert.ok(portalJs.includes('filterBillsByPeriod'));
    assert.ok(portalJs.includes('buildCustomerKhataStatementText'));
    assert.ok(portalJs.includes('btnReorderFromBill'));
    assert.strictEqual(portalJs.includes('window.open('), false, 'customer-portal.js must not call window.open');
    assert.strictEqual(portalJs.includes('window.alert('), false, 'customer-portal.js must not call window.alert');

    // Shop Admin Phase 4 Order Search, Inspector Modal & 1-Click Approval checks
    assert.ok(adminHtml.includes('id="orderSearchInput"'));
    assert.ok(adminHtml.includes('id="orderDetailModal"'));
    assert.ok(adminJs.includes('filterAdminOnlineOrders'));
    assert.ok(adminJs.includes('openOrderInspectorModal'));
    assert.ok(adminJs.includes('inspectPaidAmount'));
    assert.ok(adminJs.includes('inspectAdminNote'));
    assert.ok(adminJs.includes('handleCancelOrder'));
    assert.ok(adminJs.includes('buildOrderApprovalWhatsAppText'));
    assert.strictEqual(adminJs.includes('window.open('), false, 'customer-portal-admin.js must not call window.open');
    assert.strictEqual(adminJs.includes('window.alert('), false, 'customer-portal-admin.js must not call window.alert');
  });

  await test('21. Phase 5 SaaSModules registers customer_portal & enforces Free/Pro/Admin-Lock/Super-Admin rules', () => {
    const saasCode = fs.readFileSync(path.join(ROOT, 'public/saas-modules.js'), 'utf8');
    const saasBox = {
      window: {},
      globalThis: {},
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      console
    };
    saasBox.window = saasBox;
    saasBox.globalThis = saasBox;
    vm.createContext(saasBox);
    vm.runInContext(saasCode, saasBox, { filename: 'public/saas-modules.js' });

    const SaaS = saasBox.SaaSModules;
    assert.ok(SaaS && SaaS.MODULES && SaaS.MODULES.customer_portal, 'customer_portal missing from SaaSModules.MODULES');
    assert.strictEqual(SaaS.MODULES.customer_portal.url, 'customer-portal-admin.html');

    // Free plan locks customer_portal
    const freeAccess = SaaS.checkModuleAccess('customer_portal', { packageId: 'free' }, 'owner', null);
    assert.strictEqual(freeAccess.allowed, false);
    assert.strictEqual(freeAccess.locked, true);

    // Pro plan unlocks customer_portal
    const proAccess = SaaS.checkModuleAccess(
      'customer_portal',
      { packageId: 'starter_single', subscriptionExpiry: '2099-12-31' },
      'owner',
      null
    );
    assert.strictEqual(proAccess.allowed, true);
    assert.strictEqual(proAccess.locked, false);

    // Super Admin explicit per-agency lock overrides Pro package
    const adminLocked = SaaS.checkModuleAccess(
      'customer_portal',
      { packageId: 'starter_single', subscriptionExpiry: '2099-12-31', permissions: { customer_portal: false } },
      'owner',
      null
    );
    assert.strictEqual(adminLocked.allowed, false);
    assert.strictEqual(adminLocked.reason, 'admin_locked');

    // Super Admin role always allowed
    const superAccess = SaaS.checkModuleAccess('customer_portal', { packageId: 'free' }, 'super-admin', null);
    assert.strictEqual(superAccess.allowed, true);
  });

  await test('22. Phase 5 Super Admin panel, Sidebar & Portal Admin page enforce customer_portal SaaS gating', () => {
    const adminHtml = fs.readFileSync(path.join(ROOT, 'public/admin.html'), 'utf8');
    const sidebarJs = fs.readFileSync(path.join(ROOT, 'public/sidebar.js'), 'utf8');
    const portalAdminHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.html'), 'utf8');
    const portalAdminJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.js'), 'utf8');

    assert.ok(adminHtml.includes("id: 'customer_portal'"), 'admin.html package builder must expose customer_portal');
    assert.ok(adminHtml.includes('id="permCustomerPortal"'), 'admin.html per-agency modal must expose permCustomerPortal');
    assert.ok(sidebarJs.includes("url.includes('customer-portal-admin.html')) return 'customer_portal'"));
    assert.ok(portalAdminHtml.includes('src="saas-modules.js"'), 'customer-portal-admin.html must load saas-modules.js');
    assert.ok(portalAdminJs.includes("enforcePagePaywall(\n        'customer_portal'") || portalAdminJs.includes("enforcePagePaywall('customer_portal'"));
  });

  await test('23. Phase 5 PWA offline precaching, In-App Install Prompt, Offline Banner & Theme/Mobile polish verified', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
    const portalHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal.html'), 'utf8');
    const portalJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal.js'), 'utf8');
    const portalAdminHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.html'), 'utf8');

    for (const asset of [
      'customer-portal.html',
      'customer-portal.js',
      'customer-portal-admin.html',
      'customer-portal-admin.js',
      'customer-portal-engine.js'
    ]) {
      assert.ok(sw.includes(`'${asset}'`), `sw.js must precache ${asset}`);
    }

    assert.ok(portalHtml.includes('apple-touch-icon.png'), 'customer-portal.html must include iOS apple-touch-icon PNG');
    assert.ok(portalHtml.includes('id="sfOfflineBanner"'), 'customer-portal.html must include offline indicator banner');
    assert.ok(portalHtml.includes('id="btnInstallPortalPwa"'), 'customer-portal.html must include in-app PWA install button');
    assert.ok(portalHtml.includes('[data-theme="dark"]'), 'customer-portal.html must support full dark theme selectors');
    assert.ok(portalAdminHtml.includes('[data-theme="dark"]'), 'customer-portal-admin.html must support full dark theme selectors');
    assert.ok(portalHtml.includes('min-height: 44px'), 'customer-portal.html must enforce >= 44px mobile touch targets');
    assert.ok(portalJs.includes('initPortalPwaAndOffline'));
    assert.ok(portalJs.includes("serviceWorker.register('sw.js')"));
    assert.ok(portalJs.includes('beforeinstallprompt'));
  });

  await test('24. Google Drive HD link auto-converter & XSS sanitizer match 100% between core and browser mirror', () => {
    const fileId = '1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvW';
    const variants = [
      `https://drive.google.com/file/d/${fileId}/view?usp=sharing`,
      `https://drive.google.com/open?id=${fileId}`,
      `https://drive.google.com/uc?export=view&id=${fileId}`,
      `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`,
      `https://lh3.googleusercontent.com/d/${fileId}=w600`
    ];
    for (const url of variants) {
      assert.strictEqual(core.extractGoogleDriveFileId(url), fileId);
      assert.strictEqual(browserEngine.extractGoogleDriveFileId(url), fileId);

      const cNorm = core.normalizeExternalImageUrl(url);
      const bNorm = browserEngine.normalizeExternalImageUrl(url);
      assert.deepStrictEqual(JSON.parse(JSON.stringify(bNorm)), JSON.parse(JSON.stringify(cNorm)));
      assert.strictEqual(cNorm.isGoogleDrive, true);
      assert.strictEqual(cNorm.url, `https://lh3.googleusercontent.com/d/${fileId}=w1000`);
      assert.strictEqual(cNorm.fallbackUrl, `https://drive.google.com/thumbnail?id=${fileId}&sz=w1000`);
      assert.strictEqual(core.sanitizeSafeImageUrl(url), `https://lh3.googleusercontent.com/d/${fileId}=w1000`);
      assert.strictEqual(browserEngine.sanitizeSafeImageUrl(url), `https://lh3.googleusercontent.com/d/${fileId}=w1000`);
    }

    // XSS vectors still strictly rejected
    assert.strictEqual(core.sanitizeSafeImageUrl('javascript:alert(1)'), '');
    assert.strictEqual(browserEngine.sanitizeSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
  });

  await test('25. buildCatalogRollbackSnapshot strips private cost/margin fields & pushSnapshotRingBuffer caps at 5', () => {
    const input = {
      agencyId: 'shop_rb_01',
      reason: 'Before Bulk Price Edit',
      nowIso: '2026-12-13T10:00:00.000Z',
      orderingEnabled: true,
      portalConfig: {
        shopName: 'Al-Noor Mart',
        shopLogoUrl: 'https://drive.google.com/file/d/1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvW/view?usp=drive_link',
        defaultViewMode: 'catalog'
      },
      stockItems: [
        {
          id: 'item_1',
          name: 'Dalda Oil 1L',
          salePrice: 540,
          purchasePrice: 460,
          costRate: 455,
          profitMargin: 85,
          supplierName: 'Secret Distributor',
          qty: 20,
          imageUrl: 'https://drive.google.com/open?id=1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvW',
          portalFeatured: true
        }
      ]
    };

    const cSnap = core.buildCatalogRollbackSnapshot(input);
    const bSnap = browserEngine.buildCatalogRollbackSnapshot(input);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(bSnap)), JSON.parse(JSON.stringify(cSnap)));
    assert.strictEqual(cSnap.itemCount, 1);
    assert.strictEqual(cSnap.items[0].salePrice, 540);
    assert.strictEqual(cSnap.items[0].purchasePrice, undefined);
    assert.strictEqual(cSnap.items[0].costRate, undefined);
    assert.strictEqual(cSnap.items[0].profitMargin, undefined);
    assert.strictEqual(cSnap.items[0].supplierName, undefined);
    assert.ok(cSnap.items[0].imageUrl.startsWith('https://lh3.googleusercontent.com/d/1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvW=w1000'));
    assert.ok(cSnap.portalConfig.shopLogoUrl.startsWith('https://lh3.googleusercontent.com/d/1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvW=w1000'));

    // Ring buffer keeps newest 5 and dedupes by ID
    let buf = [];
    for (let i = 1; i <= 7; i++) {
      buf = core.pushSnapshotRingBuffer(buf, { id: `snap_${i}`, seq: i }, 5);
    }
    assert.strictEqual(buf.length, 5);
    assert.strictEqual(buf[0].id, 'snap_7');
    assert.strictEqual(buf[4].id, 'snap_3');

    const bBuf = browserEngine.pushSnapshotRingBuffer(buf, { id: 'snap_7', seq: 77 }, 5);
    assert.strictEqual(bBuf.length, 5);
    assert.strictEqual(bBuf[0].seq, 77);
  });

  await test('26. Customer Portal Admin & Storefront wire Google Drive preview, fallback & Catalog History Rollback safely', () => {
    const adminHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.html'), 'utf8');
    const adminJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal-admin.js'), 'utf8');
    const portalJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal.js'), 'utf8');

    assert.ok(adminHtml.includes('id="btnPreviewImageUrl"'));
    assert.ok(adminHtml.includes('id="editItemDriveHint"'));
    assert.ok(adminHtml.includes('id="cfgShopLogoUrl"'));
    assert.ok(adminHtml.includes('id="btnOpenCatalogHistory"'));
    assert.ok(adminHtml.includes('id="catalogHistoryModal"'));
    assert.ok(adminJs.includes('previewAndConvertItemImageUrl'));
    assert.ok(adminJs.includes('rollbackCatalogToSnapshot'));
    assert.ok(adminJs.includes('saveCatalogRollbackSnapshot'));
    assert.ok(adminJs.includes('data-fallback-src'));
    assert.ok(portalJs.includes('buildStorefrontImgHtml'));
    assert.ok(portalJs.includes('data-fallback-src'));
    assert.strictEqual(adminJs.includes('window.open('), false);
    assert.strictEqual(adminJs.includes('window.alert('), false);
    assert.strictEqual(portalJs.includes('window.open('), false);
    assert.strictEqual(portalJs.includes('window.alert('), false);
  });

  await test('27. Backup & Restore page wires local IndexedDB Auto-Safety Checkpoints & 1-Click Rollback cleanly', () => {
    const backupHtml = fs.readFileSync(path.join(ROOT, 'public/backup.html'), 'utf8');
    const backupJs = fs.readFileSync(path.join(ROOT, 'public/backup.js'), 'utf8');

    assert.ok(backupHtml.includes('id="rollbackCheckpointsCard"'));
    assert.ok(backupHtml.includes('id="btnCreateManualCheckpoint"'));
    assert.ok(backupHtml.includes('id="rollbackCheckpointsList"'));
    assert.ok(backupJs.includes('NHPOS_Backup_Rollback_Vault_v1'));
    assert.ok(backupJs.includes('saveRollbackCheckpoint'));
    assert.ok(backupJs.includes('handleRollbackToCheckpoint'));
    assert.ok(backupJs.includes('downloadRollbackCheckpoint'));
    assert.ok(backupJs.includes('Before ${mode === \'clean\' ? \'Clean Overwrite\' : \'Merge\'}'));
    assert.strictEqual(backupJs.includes('window.open('), false);
    assert.strictEqual(backupJs.includes('window.alert('), false);
  });

  await test('28. Customer Portal fixes login/signup auth race, hides Login CTA when signed in & exposes Avatar + Password Profile controls', () => {
    const portalHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal.html'), 'utf8');
    const portalJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal.js'), 'utf8');

    // Profile Identity Hero, Avatar Picker, Staff Preview & Change Password UI
    assert.ok(portalHtml.includes('id="sfProfileDisplayName"'));
    assert.ok(portalHtml.includes('id="profAvatarPreview"'));
    assert.ok(portalHtml.includes('id="btnPickProfileAvatar"'));
    assert.ok(portalHtml.includes('id="profAvatarUrl"'));
    assert.ok(portalHtml.includes('id="sfAvatarPresets"'));
    assert.ok(portalHtml.includes('id="sfChangePasswordForm"'));
    assert.ok(portalHtml.includes('id="profCurrentPassword"'));
    assert.ok(portalHtml.includes('id="profNewPassword"'));
    assert.ok(portalHtml.includes('id="sfProfileStaffBox"'));
    assert.ok(portalHtml.includes('sf-account-pill'));

    // Race-condition fix & logged-in state wiring
    assert.ok(portalJs.includes('state.isAuthSubmitting = true'));
    assert.ok(portalJs.includes('renderAuthHeaderBadge'));
    assert.ok(portalJs.includes('persistCustomerAvatarInstant'));
    assert.ok(portalJs.includes('reauthenticateWithCredential'));
    assert.ok(portalJs.includes('updatePassword'));
    assert.strictEqual(portalJs.includes('window.open('), false);
    assert.strictEqual(portalJs.includes('window.alert('), false);
  });

  await test('29. Store Templates registry, normalizeStoreTemplate & sanitizePromoBanners match 100% between core & browser mirror', () => {
    assert.ok(Array.isArray(core.STORE_TEMPLATES) && core.STORE_TEMPLATES.length >= 2);
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(browserEngine.STORE_TEMPLATES)),
      JSON.parse(JSON.stringify(core.STORE_TEMPLATES))
    );
    assert.strictEqual(core.normalizeStoreTemplate('classic_clean'), 'classic_clean');
    assert.strictEqual(browserEngine.normalizeStoreTemplate('FRESH_MARKET_PRO'), 'fresh_market_pro');
    assert.strictEqual(core.normalizeStoreTemplate('unknown_tpl'), 'fresh_market_pro');
    assert.strictEqual(browserEngine.normalizeStoreTemplate('unknown_tpl', 'classic_clean'), 'classic_clean');

    const tpl = core.getStoreTemplateById('fresh_market_pro');
    assert.strictEqual(tpl.code, 'TPL-01');
    assert.strictEqual(browserEngine.getStoreTemplateById('classic_clean').code, 'TPL-02');

    const rawBanners = [
      {
        title: 'Fresh Veg 20% Off',
        subtitle: 'Daily organic produce',
        badgeText: '20% OFF',
        imageUrl: 'https://drive.google.com/file/d/1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvW/view?usp=sharing',
        themeColor: 'emerald',
        targetCategory: 'Vegetables'
      },
      { title: 'XSS Banner', imageUrl: 'javascript:alert(1)', themeColor: 'evil' },
      { title: 'B3' }, { title: 'B4' }, { title: 'B5' }, { title: 'B6_ignored' }
    ];
    const cBanners = core.sanitizePromoBanners(rawBanners);
    const bBanners = browserEngine.sanitizePromoBanners(rawBanners);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(bBanners)), JSON.parse(JSON.stringify(cBanners)));
    assert.strictEqual(cBanners.length, 5);
    assert.ok(cBanners[0].imageUrl.startsWith('https://lh3.googleusercontent.com/d/1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvW=w1000'));
    assert.strictEqual(cBanners[1].imageUrl, '');
    assert.strictEqual(cBanners[1].themeColor, 'emerald');

    const cat = core.buildPublicShopCatalog(
      { id: 'shop_tpl_01', name: 'Fresh Mart', portalConfig: { storeTemplate: 'fresh_market_pro', heroTitle: 'Find Your Daily Grocery', promoBanners: rawBanners } },
      [{ id: 'i1', name: 'Apples 1kg', salePrice: 280, mrp: 320, qty: 15, category: 'Fruits' }],
      { nowIso: '2026-12-13T10:00:00.000Z' }
    );
    const bCat = browserEngine.buildPublicShopCatalog(
      { id: 'shop_tpl_01', name: 'Fresh Mart', portalConfig: { storeTemplate: 'fresh_market_pro', heroTitle: 'Find Your Daily Grocery', promoBanners: rawBanners } },
      [{ id: 'i1', name: 'Apples 1kg', salePrice: 280, mrp: 320, qty: 15, category: 'Fruits' }],
      { nowIso: '2026-12-13T10:00:00.000Z' }
    );
    assert.deepStrictEqual(JSON.parse(JSON.stringify(bCat)), JSON.parse(JSON.stringify(cat)));
    assert.strictEqual(cat.storefrontConfig.storeTemplate, 'fresh_market_pro');
    assert.strictEqual(cat.storefrontConfig.heroTitle, 'Find Your Daily Grocery');
    assert.strictEqual(cat.storefrontConfig.promoBanners.length, 5);
  });

  await test('30. Storefront 1st Screen Redesign & Super Admin Store Templates Studio are fully wired without unsafe popups', () => {
    const portalHtml = fs.readFileSync(path.join(ROOT, 'public/customer-portal.html'), 'utf8');
    const portalJs = fs.readFileSync(path.join(ROOT, 'public/customer-portal.js'), 'utf8');
    const adminHtml = fs.readFileSync(path.join(ROOT, 'public/admin.html'), 'utf8');
    const sidebarJs = fs.readFileSync(path.join(ROOT, 'public/sidebar.js'), 'utf8');

    // Customer Storefront 1st Screen (Categories, Banners, Deals, Bulk Select, Template switcher)
    assert.ok(portalHtml.includes('id="sfHeroHeadline"'));
    assert.ok(portalHtml.includes('id="sfCategoryTilesGrid"'));
    assert.ok(portalHtml.includes('id="sfBannersTrack"'));
    assert.ok(portalHtml.includes('id="sfDealsTrack"'));
    assert.ok(portalHtml.includes('id="btnFilterDealsOnly"'));
    assert.ok(portalHtml.includes('id="btnToggleBulkSelect"'));
    assert.ok(portalHtml.includes('id="btnSelectAllVisible"'));
    assert.ok(portalHtml.includes('id="btnAddBulkToCart"'));
    assert.ok(portalHtml.includes('data-store-template="classic_clean"'));
    assert.ok(portalJs.includes('resolveActiveStoreTemplate'));
    assert.ok(portalJs.includes('renderCategoryTiles'));
    assert.ok(portalJs.includes('renderPromoBanners'));
    assert.ok(portalJs.includes('renderHotDealsStrip'));
    assert.ok(portalJs.includes('preview_template'));

    // Super Admin Store Templates Studio
    assert.ok(adminHtml.includes('src="customer-portal-engine.js"'));
    assert.ok(adminHtml.includes('data-tab="tabStoreTemplates"'));
    assert.ok(adminHtml.includes('id="tabStoreTemplates"'));
    assert.ok(adminHtml.includes('id="saStoreTemplatesGrid"'));
    assert.ok(adminHtml.includes('id="saDefaultTemplateSelect"'));
    assert.ok(adminHtml.includes('id="saTemplateStoresBody"'));
    assert.ok(adminHtml.includes('assignStoreTemplateToAgency'));
    assert.ok(adminHtml.includes('applySelectedTemplateToAllStores'));
    assert.ok(adminHtml.includes('previewStoreTemplateLive'));
    assert.ok(sidebarJs.includes('admin.html#tabStoreTemplates'));
    assert.strictEqual(portalJs.includes('window.open('), false);
    assert.strictEqual(portalJs.includes('window.alert('), false);
  });

  console.log(`\n📊 Customer Portal Test Summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
