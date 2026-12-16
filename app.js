const API_BASE = "https://grocery.dhyeyp254.workers.dev";
const PAGE_LIMIT = 20;
const STORAGE_CART_KEY = "freshcart_items_v2";
const STORAGE_STATS_CACHE = "freshcart_stats_cache_v1";
const STORAGE_CATS_CACHE = "freshcart_cats_cache_v1";
const CACHE_TTL_MS = 15 * 60 * 1000;

const {
  COMMON_PRODUCTS_PRESET,
  slugifyStoreName,
  parseCoordsFromMapsUrl,
  haversineKm,
  loadStores,
  saveStores,
  loadOrders,
  saveOrders,
  buildUpiPayUrl,
} = window.StoreRegistry;

const FALLBACK_STATS = {
  total_products: 11400,
  total_brands: 1439,
  total_categories: 104,
};

const FALLBACK_CATEGORIES = [
  { l0_cat: "16", l1_cat: "1161", category_slug: "rice", product_count: 140 },
  { l0_cat: "16", l1_cat: "1160", category_slug: "atta-flours", product_count: 95 },
  { l0_cat: "16", l1_cat: "1163", category_slug: "edible-oil", product_count: 110 },
  { l0_cat: "16", l1_cat: "1162", category_slug: "pulses-dals", product_count: 130 },
  { l0_cat: "14", l1_cat: "120", category_slug: "milk-dairy", product_count: 160 },
  { l0_cat: "12", l1_cat: "90", category_slug: "tea-coffee", product_count: 120 },
  { l0_cat: "9", l1_cat: "1930", category_slug: "candies-gum", product_count: 180 },
  { l0_cat: "15", l1_cat: "962", category_slug: "noodles", product_count: 196 },
  { l0_cat: "9", l1_cat: "945", category_slug: "biscuits-cookies", product_count: 175 },
];

const state = {
  view: "storefront", // storefront | stores | portal | admin
  apiMode: false,
  adminPin: sessionStorage.getItem("freshcart_admin_pin") || "",
  settings: { platform_name: "FreshCart", announcement: "", support_whatsapp: "918866697016" },
  orders: loadOrders(),
  stores: loadStores(),
  activeStoreSlug: "",
  portalStoreSlug: "",
  userCoords: null,
  products: [],
  cachedProducts: new Map(),
  categories: [],
  page: 1,
  total: 0,
  query: "",
  l0_cat: "",
  l1_cat: "",
  categorySlug: "",
  brand: "",
  min_price: "",
  max_price: "",
  in_stock: false,
  fulfillment: "delivery", // delivery | takeaway
  cart: loadCart(),
  loading: false,
};

// Seed master cache with common essentials immediately
for (const item of COMMON_PRODUCTS_PRESET) {
  state.cachedProducts.set(String(item.product_id), item);
}

const els = {
  navTabs: document.querySelectorAll(".nav-tab"),
  mobNavBtns: document.querySelectorAll(".mob-nav-btn[data-view]"),
  mobCartNavBtn: document.getElementById("mobCartNavBtn"),
  mobCartCount: document.getElementById("mobCartCount"),
  mobileCategoryStrip: document.getElementById("mobileCategoryStrip"),
  views: {
    storefront: document.getElementById("view-storefront"),
    stores: document.getElementById("view-stores"),
    portal: document.getElementById("view-portal"),
    admin: document.getElementById("view-admin"),
  },
  announcementBar: document.getElementById("announcementBar"),
  adminLockCard: document.getElementById("adminLockCard"),
  adminLoginForm: document.getElementById("adminLoginForm"),
  adminPinInput: document.getElementById("adminPinInput"),
  adminAuthError: document.getElementById("adminAuthError"),
  adminDashboard: document.getElementById("adminDashboard"),
  adminDbStatus: document.getElementById("adminDbStatus"),
  adminReseedBtn: document.getElementById("adminReseedBtn"),
  adminLockBtn: document.getElementById("adminLockBtn"),
  adminStatsGrid: document.getElementById("adminStatsGrid"),
  adminSettingsForm: document.getElementById("adminSettingsForm"),
  setPlatformName: document.getElementById("setPlatformName"),
  setAnnouncement: document.getElementById("setAnnouncement"),
  setSupportWa: document.getElementById("setSupportWa"),
  adminProdFormTitle: document.getElementById("adminProdFormTitle"),
  adminProductForm: document.getElementById("adminProductForm"),
  admProdId: document.getElementById("admProdId"),
  admProdName: document.getElementById("admProdName"),
  admProdBrand: document.getElementById("admProdBrand"),
  admProdVariant: document.getElementById("admProdVariant"),
  admProdPrice: document.getElementById("admProdPrice"),
  admProdMrp: document.getElementById("admProdMrp"),
  admProdInventory: document.getElementById("admProdInventory"),
  admProdCat: document.getElementById("admProdCat"),
  admProdImg: document.getElementById("admProdImg"),
  admProdSoldOut: document.getElementById("admProdSoldOut"),
  admProdCommon: document.getElementById("admProdCommon"),
  admProdResetBtn: document.getElementById("admProdResetBtn"),
  admProdCount: document.getElementById("admProdCount"),
  admProdSearch: document.getElementById("admProdSearch"),
  adminProductsList: document.getElementById("adminProductsList"),
  admStoreCount: document.getElementById("admStoreCount"),
  adminStoresList: document.getElementById("adminStoresList"),
  admOrderCount: document.getElementById("admOrderCount"),
  adminOrdersList: document.getElementById("adminOrdersList"),
  headerStats: document.getElementById("headerStats"),
  statProducts: document.getElementById("statProducts"),
  statBrands: document.getElementById("statBrands"),
  statCategories: document.getElementById("statCategories"),
  statStores: document.getElementById("statStores"),
  activeStoreName: document.getElementById("activeStoreName"),
  activeStoreMeta: document.getElementById("activeStoreMeta"),
  storeDeliveryBadge: document.getElementById("storeDeliveryBadge"),
  storeTakeawayBadge: document.getElementById("storeTakeawayBadge"),
  storeSwitcherSelect: document.getElementById("storeSwitcherSelect"),
  activeStoreMapsLink: document.getElementById("activeStoreMapsLink"),
  copyStoreLinkBtn: document.getElementById("copyStoreLinkBtn"),
  heroRegisterStoreBtn: document.getElementById("heroRegisterStoreBtn"),
  dirRegisterStoreBtn: document.getElementById("dirRegisterStoreBtn"),
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  headerCartBtn: document.getElementById("headerCartBtn"),
  headerCartCount: document.getElementById("headerCartCount"),
  filtersSidebar: document.getElementById("filtersSidebar"),
  mobileFilterToggle: document.getElementById("mobileFilterToggle"),
  clearFiltersBtn: document.getElementById("clearFiltersBtn"),
  inStockOnly: document.getElementById("inStockOnly"),
  brandFilter: document.getElementById("brandFilter"),
  minPriceInput: document.getElementById("minPriceInput"),
  maxPriceInput: document.getElementById("maxPriceInput"),
  applyFiltersBtn: document.getElementById("applyFiltersBtn"),
  categoryList: document.getElementById("categoryList"),
  catalogueTitle: document.getElementById("catalogueTitle"),
  resultsCount: document.getElementById("resultsCount"),
  activeFilterChips: document.getElementById("activeFilterChips"),
  crossStoreBanner: document.getElementById("crossStoreBanner"),
  statusBanner: document.getElementById("statusBanner"),
  statusBannerText: document.getElementById("statusBannerText"),
  retryBtn: document.getElementById("retryBtn"),
  productGrid: document.getElementById("productGrid"),
  paginationBar: document.getElementById("paginationBar"),
  prevPageBtn: document.getElementById("prevPageBtn"),
  nextPageBtn: document.getElementById("nextPageBtn"),
  pageIndicator: document.getElementById("pageIndicator"),
  detectLocationBtn: document.getElementById("detectLocationBtn"),
  locationStatusText: document.getElementById("locationStatusText"),
  storesDirectoryGrid: document.getElementById("storesDirectoryGrid"),
  registerStoreForm: document.getElementById("registerStoreForm"),
  regStoreName: document.getElementById("regStoreName"),
  regStoreHandle: document.getElementById("regStoreHandle"),
  regStoreArea: document.getElementById("regStoreArea"),
  regStoreWhatsapp: document.getElementById("regStoreWhatsapp"),
  regStoreUpi: document.getElementById("regStoreUpi"),
  regStoreMaps: document.getElementById("regStoreMaps"),
  regSupportsDelivery: document.getElementById("regSupportsDelivery"),
  regSupportsTakeaway: document.getElementById("regSupportsTakeaway"),
  regIncludeCommon: document.getElementById("regIncludeCommon"),
  regSuccessBox: document.getElementById("regSuccessBox"),
  portalStoreSelect: document.getElementById("portalStoreSelect"),
  portalSupportsDelivery: document.getElementById("portalSupportsDelivery"),
  portalSupportsTakeaway: document.getElementById("portalSupportsTakeaway"),
  portalOrdersList: document.getElementById("portalOrdersList"),
  addCommonPresetBtn: document.getElementById("addCommonPresetBtn"),
  portalCatalogueSearch: document.getElementById("portalCatalogueSearch"),
  portalSelectedCount: document.getElementById("portalSelectedCount"),
  portalInventoryList: document.getElementById("portalInventoryList"),
  floatingCartBar: document.getElementById("floatingCartBar"),
  floatingCartItems: document.getElementById("floatingCartItems"),
  floatingCartTotal: document.getElementById("floatingCartTotal"),
  floatingViewCartBtn: document.getElementById("floatingViewCartBtn"),
  productModal: document.getElementById("productModal"),
  productModalBody: document.getElementById("productModalBody"),
  closeProductModal: document.getElementById("closeProductModal"),
  cartDrawerBackdrop: document.getElementById("cartDrawerBackdrop"),
  closeCartDrawer: document.getElementById("closeCartDrawer"),
  cartDrawerSubtitle: document.getElementById("cartDrawerSubtitle"),
  cartItemsList: document.getElementById("cartItemsList"),
  cartFooter: document.getElementById("cartFooter"),
  fulfillmentToggle: document.getElementById("fulfillmentToggle"),
  fulfillDeliveryBtn: document.getElementById("fulfillDeliveryBtn"),
  fulfillTakeawayBtn: document.getElementById("fulfillTakeawayBtn"),
  fulfillBtns: document.querySelectorAll(".fulfill-btn"),
  customerPhoneInput: document.getElementById("customerPhoneInput"),
  pickupSlotWrap: document.getElementById("pickupSlotWrap"),
  pickupTimeSelect: document.getElementById("pickupTimeSelect"),
  orderNoteLabel: document.getElementById("orderNoteLabel"),
  orderNoteInput: document.getElementById("orderNoteInput"),
  cartTotalAmount: document.getElementById("cartTotalAmount"),
  cartSavingsRow: document.getElementById("cartSavingsRow"),
  upiPaidCheckbox: document.getElementById("upiPaidCheckbox"),
  upiTxnWrap: document.getElementById("upiTxnWrap"),
  upiTxnInput: document.getElementById("upiTxnInput"),
  cartValidationMsg: document.getElementById("cartValidationMsg"),
  upiPayBtn: document.getElementById("upiPayBtn"),
  upiPayLabel: document.getElementById("upiPayLabel"),
  clearCartBtn: document.getElementById("clearCartBtn"),
  whatsappCheckoutBtn: document.getElementById("whatsappCheckoutBtn"),
  resetHomeBtn: document.getElementById("resetHomeBtn"),
};

function loadCart() {
  try {
    const raw = localStorage.getItem(STORAGE_CART_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveCart() {
  localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(state.cart));
}

function formatINR(amount) {
  return `₹${(Number(amount) || 0).toLocaleString("en-IN")}`;
}

function formatSlug(slug) {
  if (!slug) return "";
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getActiveStore() {
  return (
    state.stores.find((s) => s.slug === state.activeStoreSlug) ||
    state.stores[0]
  );
}

function getStoreShareUrl(slug) {
  return `${window.location.origin}/${encodeURIComponent(slug)}`;
}

async function copyTextSilently(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea copy
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

function readCache(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // ignore
  }
}

async function fetchJson(path, options = {}) {
  const isLocalApi = path.startsWith("/api/");
  const url = isLocalApi ? path : `${API_BASE}${path}`;
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(data.detail || data.error || `HTTP ${res.status}`);
  }
  return data;
}

async function apiAdmin(path, options = {}) {
  return fetchJson(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Pin": state.adminPin,
      ...(options.headers || {}),
    },
  });
}

function applySiteSettings(settings) {
  state.settings = { ...state.settings, ...(settings || {}) };
  const name = state.settings.platform_name || "FreshCart";
  const titleEl = document.querySelector(".logo-title");
  if (titleEl) {
    const mid = Math.ceil(name.length / 2);
    titleEl.innerHTML = `${escapeHtml(name.slice(0, mid))}<span class="accent">${escapeHtml(name.slice(mid))}</span>`;
  }
  document.title = `${name} — Local Stores & Grocery Catalogue`;
  if (els.announcementBar) {
    if (state.settings.announcement) {
      els.announcementBar.textContent = state.settings.announcement;
      els.announcementBar.classList.remove("hidden");
    } else {
      els.announcementBar.classList.add("hidden");
    }
  }
}

function cacheProducts(list) {
  for (const p of list) {
    if (p && p.product_id) {
      state.cachedProducts.set(String(p.product_id), p);
    }
  }
}

// View Routing
function switchView(viewName) {
  state.view = viewName;
  els.navTabs.forEach((t) => {
    t.classList.toggle("active", t.dataset.view === viewName);
  });
  els.mobNavBtns.forEach((b) => {
    b.classList.toggle("active", b.dataset.view === viewName);
  });
  Object.entries(els.views).forEach(([k, el]) => {
    el.classList.toggle("hidden", k !== viewName);
  });

  if (viewName === "stores") renderStoresDirectory();
  if (viewName === "portal") renderPortalInventory();
  if (viewName === "admin") initAdminView();
}

function syncStoreSelectors() {
  const optionsHtml = state.stores
    .map((s) => `<option value="${escapeHtml(s.slug)}">${escapeHtml(s.name)}</option>`)
    .join("");
  els.storeSwitcherSelect.innerHTML = optionsHtml;
  els.storeSwitcherSelect.value = getActiveStore().slug;

  els.portalStoreSelect.innerHTML = optionsHtml;
  if (!state.portalStoreSlug || !state.stores.some((s) => s.slug === state.portalStoreSlug)) {
    state.portalStoreSlug = getActiveStore().slug;
  }
  els.portalStoreSelect.value = state.portalStoreSlug;
  els.statStores.textContent = String(state.stores.length);
}

function renderActiveStoreBanner() {
  const store = getActiveStore();
  state.activeStoreSlug = store.slug;
  els.activeStoreName.textContent = store.name;
  els.activeStoreMeta.textContent = `${store.area} • ${store.productIds.length} products available • UPI: ${store.upiId}`;
  els.activeStoreMapsLink.href = store.mapsUrl || "#";
  els.storeDeliveryBadge.classList.toggle("hidden", !store.supportsDelivery);
  els.storeTakeawayBadge.classList.toggle("hidden", !store.supportsTakeaway);
  syncStoreSelectors();
}

function selectStore(slug) {
  const found = state.stores.find((s) => s.slug === slug);
  if (!found) return;
  if (state.activeStoreSlug && state.activeStoreSlug !== slug && Object.keys(state.cart).length > 0) {
    // Clear cart when switching stores so checkout always goes to one store
    state.cart = {};
    saveCart();
    renderCartUI();
  }
  state.activeStoreSlug = found.slug;
  if (window.history && window.history.replaceState) {
    window.history.replaceState(null, "", `/${encodeURIComponent(found.slug)}`);
  }
  state.page = 1;
  renderActiveStoreBanner();
  switchView("storefront");
  loadProducts();
}

// Stats & Categories
async function loadStats() {
  if (state.apiMode) {
    try {
      const stats = await fetchJson("/api/stats");
      els.statProducts.textContent = Number(stats.total_products || 0).toLocaleString("en-IN");
      els.statBrands.textContent = Number(stats.total_brands || 0).toLocaleString("en-IN");
      els.statCategories.textContent = Number(stats.total_categories || 0).toLocaleString("en-IN");
      els.headerStats.textContent = `${Number(stats.total_products || 0).toLocaleString("en-IN")} catalogue items`;
      return;
    } catch {
      // fall through
    }
  }
  let stats = readCache(STORAGE_STATS_CACHE);
  if (!stats) {
    try {
      stats = await fetchJson("/stats");
      writeCache(STORAGE_STATS_CACHE, stats);
    } catch {
      stats = FALLBACK_STATS;
    }
  }
  els.statProducts.textContent = Number(stats.total_products || 0).toLocaleString("en-IN");
  els.statBrands.textContent = Number(stats.total_brands || 0).toLocaleString("en-IN");
  els.statCategories.textContent = Number(stats.total_categories || 0).toLocaleString("en-IN");
  els.headerStats.textContent = `${Number(stats.total_products || 0).toLocaleString("en-IN")} catalogue items`;
}

async function loadCategories() {
  if (state.apiMode) {
    try {
      const data = await fetchJson("/api/categories");
      state.categories = Array.isArray(data.categories) ? data.categories : [];
      renderCategories();
      return;
    } catch {
      // fall through
    }
  }
  let categories = readCache(STORAGE_CATS_CACHE);
  if (!categories) {
    try {
      const data = await fetchJson("/categories");
      categories = Array.isArray(data.categories) ? data.categories : [];
      if (categories.length) writeCache(STORAGE_CATS_CACHE, categories);
    } catch {
      categories = FALLBACK_CATEGORIES;
    }
  }
  state.categories = categories;
  renderCategories();
}

function renderCategories() {
  const allActive = !state.l0_cat && !state.l1_cat;
  const items = [
    `<button type="button" class="cat-item ${allActive ? "active" : ""}" data-l0="" data-l1="" data-slug="">
      <span>All Categories</span>
    </button>`,
  ];
  for (const cat of state.categories) {
    const active = state.l0_cat === cat.l0_cat && state.l1_cat === cat.l1_cat;
    items.push(`
      <button type="button" class="cat-item ${active ? "active" : ""}"
        data-l0="${escapeHtml(cat.l0_cat)}"
        data-l1="${escapeHtml(cat.l1_cat)}"
        data-slug="${escapeHtml(cat.category_slug)}">
        <span>${escapeHtml(formatSlug(cat.category_slug))}</span>
        <span class="cat-count">${cat.product_count}</span>
      </button>
    `);
  }
  els.categoryList.innerHTML = items.join("");

  if (els.mobileCategoryStrip) {
    const pills = [
      `<button type="button" class="mob-cat-pill ${allActive ? "active" : ""}" data-l0="" data-l1="" data-slug="">All</button>`,
    ];
    for (const cat of state.categories) {
      const active = state.l0_cat === cat.l0_cat && state.l1_cat === cat.l1_cat;
      pills.push(`
        <button type="button" class="mob-cat-pill ${active ? "active" : ""}"
          data-l0="${escapeHtml(cat.l0_cat)}"
          data-l1="${escapeHtml(cat.l1_cat)}"
          data-slug="${escapeHtml(cat.category_slug)}">
          ${escapeHtml(formatSlug(cat.category_slug))}
        </button>
      `);
    }
    els.mobileCategoryStrip.innerHTML = pills.join("");
  }
}

function matchesFilters(p, ignoreStore = false) {
  const store = getActiveStore();
  if (!ignoreStore && !store.productIds.includes(String(p.product_id))) {
    return false;
  }
  const q = state.query.trim().toLowerCase();
  if (q) {
    const hay = `${p.product_name || ""} ${p.brand || ""} ${p.category_slug || ""}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (state.l0_cat && String(p.l0_cat) !== String(state.l0_cat)) return false;
  if (state.l1_cat && String(p.l1_cat) !== String(state.l1_cat)) return false;
  if (state.brand.trim() && !(p.brand || "").toLowerCase().includes(state.brand.trim().toLowerCase())) return false;
  if (state.min_price !== "" && Number(p.price) < Number(state.min_price)) return false;
  if (state.max_price !== "" && Number(p.price) > Number(state.max_price)) return false;
  if (state.in_stock && (p.is_sold_out || Number(p.inventory) <= 0)) return false;
  return true;
}

async function warmMasterCatalogue() {
  if (state.apiMode) {
    try {
      const data = await fetchJson("/api/products?page=1&limit=200");
      if (Array.isArray(data.products)) {
        state.cachedProducts.clear();
        cacheProducts(data.products);
        return;
      }
    } catch {
      // fall through
    }
  }
  try {
    const data = await fetchJson("/products?page=1&limit=20");
    if (Array.isArray(data.products)) {
      cacheProducts(data.products);
    }
  } catch {
    // Fallback preset is already seeded in state.cachedProducts
  }
}

async function loadProducts() {
  state.loading = true;
  els.statusBanner.classList.add("hidden");
  updateTitleAndChips();

  // Attempt live search if query is present to enrich cache
  if (state.query.trim()) {
    try {
      const data = await fetchJson(`/search?q=${encodeURIComponent(state.query.trim())}&page=1&limit=20`);
      if (Array.isArray(data.products)) cacheProducts(data.products);
    } catch {
      // Live API may be at read limit; continue with cached + common catalogue
    }
  }

  const allCached = Array.from(state.cachedProducts.values());
  const storeMatches = allCached.filter((p) => matchesFilters(p, false));

  state.total = storeMatches.length;
  const start = (state.page - 1) * PAGE_LIMIT;
  state.products = storeMatches.slice(start, start + PAGE_LIMIT);
  state.loading = false;

  renderProducts();
  renderPagination();
  renderCrossStoreAvailability(storeMatches);
}

function renderCrossStoreAvailability(storeMatches) {
  const q = state.query.trim().toLowerCase();
  if (!q || storeMatches.length > 0) {
    els.crossStoreBanner.classList.add("hidden");
    return;
  }

  const activeStore = getActiveStore();
  const allProducts = Array.from(state.cachedProducts.values());
  const otherMatches = [];

  for (const store of state.stores) {
    if (store.slug === activeStore.slug) continue;
    const foundProducts = allProducts.filter(
      (p) =>
        store.productIds.includes(String(p.product_id)) &&
        `${p.product_name || ""} ${p.brand || ""} ${p.category_slug || ""}`.toLowerCase().includes(q)
    );
    if (foundProducts.length > 0) {
      otherMatches.push({ store, products: foundProducts });
    }
  }

  if (otherMatches.length === 0) {
    els.crossStoreBanner.classList.add("hidden");
    return;
  }

  els.crossStoreBanner.innerHTML = `
    <h3>Not available in ${escapeHtml(activeStore.name)} — Found in other nearby stores:</h3>
    <div class="cross-store-list">
      ${otherMatches
        .map(
          ({ store, products }) => `
        <div class="cross-store-match">
          <div>
            <strong>${escapeHtml(store.name)}</strong> (${escapeHtml(store.area)}) —
            ${products.length} matching item(s): <em>${escapeHtml(products[0].product_name)}</em>
          </div>
          <div style="display:flex; gap:8px;">
            <a href="${escapeHtml(store.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn-outline" style="height:32px; font-size:0.78rem;">Maps</a>
            <button type="button" class="btn-secondary" data-switch-store="${escapeHtml(store.slug)}" style="height:32px; font-size:0.78rem;">Switch to Store</button>
          </div>
        </div>
      `
        )
        .join("")}
    </div>
  `;
  els.crossStoreBanner.classList.remove("hidden");
}

function updateTitleAndChips() {
  if (state.query.trim()) {
    els.catalogueTitle.textContent = `Search: "${state.query.trim()}"`;
  } else if (state.categorySlug) {
    els.catalogueTitle.textContent = formatSlug(state.categorySlug);
  } else {
    els.catalogueTitle.textContent = "Store Inventory";
  }

  const chips = [];
  if (state.categorySlug) chips.push({ label: formatSlug(state.categorySlug), key: "category" });
  if (state.brand.trim()) chips.push({ label: `Brand: ${state.brand.trim()}`, key: "brand" });
  if (state.min_price !== "" || state.max_price !== "") {
    chips.push({ label: `Price: ₹${state.min_price || 0} – ₹${state.max_price || "∞"}`, key: "price" });
  }
  if (state.in_stock) chips.push({ label: "In Stock", key: "stock" });

  els.activeFilterChips.innerHTML = chips
    .map(
      (c) => `
      <span class="filter-chip">
        ${escapeHtml(c.label)}
        <button type="button" data-clear-chip="${c.key}">&times;</button>
      </span>
    `
    )
    .join("");
}

function renderActionControl(product) {
  const id = String(product.product_id);
  const outOfStock = Boolean(product.is_sold_out) || Number(product.inventory) <= 0;
  const qty = state.cart[id]?.qty || 0;

  if (outOfStock) return `<button type="button" class="add-btn" disabled>OUT OF STOCK</button>`;
  if (qty > 0) {
    return `
      <div class="qty-stepper" data-id="${escapeHtml(id)}">
        <button type="button" data-action="dec" aria-label="Decrease quantity">−</button>
        <span>${qty}</span>
        <button type="button" data-action="inc" aria-label="Increase quantity">+</button>
      </div>
    `;
  }
  return `<button type="button" class="add-btn" data-action="add" data-id="${escapeHtml(id)}">ADD</button>`;
}

const FALLBACK_IMG_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" rx="16" fill="#eef8f0"/><path d="M52 60h56l-6 58H58l-6-58z" fill="#0c831f" opacity="0.18" stroke="#0c831f" stroke-width="3"/><path d="M64 60V48a16 16 0 0 1 32 0v12" fill="none" stroke="#0c831f" stroke-width="3" stroke-linecap="round"/></svg>'
  );

function renderProducts() {
  els.resultsCount.textContent = `${state.total} items`;
  if (state.products.length === 0) {
    els.productGrid.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 42px 16px; background: #fff; border: 1px solid var(--border); border-radius: 12px;">
        <p style="margin: 0 0 8px; font-weight: 700;">No matching products in this store</p>
        <p style="margin: 0; color: var(--text-muted); font-size: 0.88rem;">Try searching above to check other stores, or add items in the Shopkeeper Portal.</p>
      </div>
    `;
    return;
  }

  els.productGrid.innerHTML = state.products
    .map((p) => {
      const price = Number(p.price) || 0;
      const mrp = Number(p.mrp) || price;
      const discount = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
      const rating = p.rating ? Number(p.rating).toFixed(1) : null;
      return `
        <article class="product-card">
          ${discount > 0 ? `<span class="discount-badge">${discount}% OFF</span>` : ""}
          <div class="product-img-wrap" data-open-detail="${escapeHtml(p.product_id)}">
            <img src="${escapeHtml(p.image_url)}" onerror="this.onerror=null;this.src='${FALLBACK_IMG_SVG}'" alt="${escapeHtml(p.product_name)}" loading="lazy" />
          </div>
          <div class="product-meta-top">
            <span class="product-brand">${escapeHtml(p.brand || "Fresh")}</span>
            ${rating ? `<span class="product-rating"><span class="star">&#9733;</span> ${rating}</span>` : ""}
          </div>
          <h3 class="product-title" data-open-detail="${escapeHtml(p.product_id)}">${escapeHtml(p.product_name)}</h3>
          <div class="product-variant">${escapeHtml(p.variant || "")}</div>
          <div class="product-footer">
            <div class="price-block">
              <span class="price-now">${formatINR(price)}</span>
              ${mrp > price ? `<span class="price-mrp">${formatINR(mrp)}</span>` : ""}
            </div>
            <div class="card-action-slot" data-slot-id="${escapeHtml(p.product_id)}">
              ${renderActionControl(p)}
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderPagination() {
  const totalPages = Math.max(1, Math.ceil(state.total / PAGE_LIMIT));
  if (state.total <= PAGE_LIMIT) {
    els.paginationBar.classList.add("hidden");
    return;
  }
  els.paginationBar.classList.remove("hidden");
  els.pageIndicator.textContent = `Page ${state.page} of ${totalPages}`;
  els.prevPageBtn.disabled = state.page <= 1;
  els.nextPageBtn.disabled = state.page >= totalPages;
}

// Cart & Checkout (UPI + WhatsApp)
function updateCartItem(productId, delta) {
  const id = String(productId);
  const existing = state.cart[id];
  const product = existing?.product || state.cachedProducts.get(id);
  if (!product) return;

  const nextQty = (existing?.qty || 0) + delta;
  if (nextQty <= 0) delete state.cart[id];
  else state.cart[id] = { qty: nextQty, product };

  saveCart();
  const slot = els.productGrid.querySelector(`[data-slot-id="${CSS.escape(id)}"]`);
  if (slot) slot.innerHTML = renderActionControl(product);
  const modalSlot = els.productModalBody.querySelector(`[data-slot-id="${CSS.escape(id)}"]`);
  if (modalSlot) modalSlot.innerHTML = renderActionControl(product);
  renderCartUI();
}

function getCartTotals() {
  let itemCount = 0;
  let totalAmount = 0;
  let totalMrp = 0;
  for (const entry of Object.values(state.cart)) {
    const qty = entry.qty || 0;
    const price = Number(entry.product?.price) || 0;
    const mrp = Number(entry.product?.mrp) || price;
    itemCount += qty;
    totalAmount += price * qty;
    totalMrp += mrp * qty;
  }
  return { itemCount, totalAmount, savings: Math.max(0, totalMrp - totalAmount) };
}

function syncFulfillmentOptionsUI(store) {
  const canDeliver = Boolean(store.supportsDelivery);
  const canTakeaway = Boolean(store.supportsTakeaway);

  els.fulfillDeliveryBtn.classList.toggle("hidden", !canDeliver);
  els.fulfillTakeawayBtn.classList.toggle("hidden", !canTakeaway);

  if (canDeliver && !canTakeaway) {
    state.fulfillment = "delivery";
  } else if (!canDeliver && canTakeaway) {
    state.fulfillment = "takeaway";
  }

  els.fulfillDeliveryBtn.classList.toggle("active", state.fulfillment === "delivery");
  els.fulfillTakeawayBtn.classList.toggle("active", state.fulfillment === "takeaway");
  els.pickupSlotWrap.classList.toggle("hidden", state.fulfillment !== "takeaway");

  if (state.fulfillment === "takeaway") {
    els.orderNoteLabel.textContent = "Pickup Note (optional)";
    els.orderNoteInput.placeholder = "e.g. Call me 5 mins before ready";
  } else {
    els.orderNoteLabel.textContent = "Delivery Address / Note";
    els.orderNoteInput.placeholder = "e.g. Flat 402, Green Park";
  }
}

function buildWhatsAppUrl() {
  const store = getActiveStore();
  const phone = String(store.whatsapp || "918866697016").replace(/\D/g, "");
  const entries = Object.values(state.cart);
  const { itemCount, totalAmount } = getCartTotals();
  const modeLabel = state.fulfillment === "takeaway" ? "Self Takeaway (Pick up when ready)" : "Home Delivery";
  const customerPhone = els.customerPhoneInput.value.replace(/\D/g, "");

  const lines = [
    `Hello *${store.name}*! I would like to place an order:`,
    `Mode: ${modeLabel}`,
  ];
  if (customerPhone) {
    lines.push(`Customer Phone: +${customerPhone}`);
  }
  if (state.fulfillment === "takeaway") {
    lines.push(`Preferred Pickup Time: ${els.pickupTimeSelect.value}`);
  }
  lines.push("");

  entries.forEach((entry, idx) => {
    const p = entry.product;
    const lineTotal = (Number(p.price) || 0) * entry.qty;
    const variant = p.variant ? ` (${p.variant})` : "";
    lines.push(`${idx + 1}. ${p.product_name}${variant} x ${entry.qty} — ${formatINR(lineTotal)}`);
  });

  lines.push("");
  lines.push(`Total Items: ${itemCount}`);
  lines.push(`Total Amount: ${formatINR(totalAmount)}`);

  if (els.upiPaidCheckbox.checked) {
    const txn = els.upiTxnInput.value.trim();
    lines.push(`UPI Pre-Payment (${store.upiId}): Paid${txn ? ` (Txn ID: ${txn})` : " (Screenshot attached)"}`);
  } else {
    lines.push(`UPI Pre-Payment (${store.upiId}): Pay on delivery / pending`);
  }

  const note = els.orderNoteInput.value.trim();
  if (note) {
    lines.push(`${state.fulfillment === "takeaway" ? "Pickup Note" : "Delivery Address"}: ${note}`);
  }

  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function renderCartUI() {
  const store = getActiveStore();
  const entries = Object.values(state.cart);
  const { itemCount, totalAmount, savings } = getCartTotals();

  els.headerCartCount.textContent = String(itemCount);
  if (els.mobCartCount) els.mobCartCount.textContent = String(itemCount);
  if (itemCount > 0) {
    els.floatingCartBar.classList.remove("hidden");
    els.floatingCartItems.textContent = `${itemCount} ${itemCount === 1 ? "item" : "items"}`;
    els.floatingCartTotal.textContent = formatINR(totalAmount);
  } else {
    els.floatingCartBar.classList.add("hidden");
  }

  els.cartDrawerSubtitle.textContent = `${store.name} • ${itemCount} ${itemCount === 1 ? "item" : "items"}`;

  if (entries.length === 0) {
    els.cartItemsList.innerHTML = `
      <div class="cart-empty">
        <p style="font-weight: 700; margin-bottom: 6px;">Your cart is empty</p>
        <p style="font-size: 0.85rem;">Tap <strong>ADD</strong> on any product to build your order.</p>
      </div>
    `;
    els.cartFooter.classList.add("hidden");
    return;
  }

  els.cartFooter.classList.remove("hidden");
  syncFulfillmentOptionsUI(store);
  els.upiTxnWrap.classList.toggle("hidden", !els.upiPaidCheckbox.checked);
  els.cartItemsList.innerHTML = entries
    .map(({ qty, product }) => `
      <div class="cart-item-row">
        <img src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.product_name)}" />
        <div class="cart-item-info">
          <div class="cart-item-name">${escapeHtml(product.product_name)}</div>
          <div class="cart-item-meta">${escapeHtml(product.variant || "")} • ${formatINR(product.price)} each</div>
          <div class="cart-item-meta"><strong>${formatINR((Number(product.price) || 0) * qty)}</strong></div>
        </div>
        <div class="qty-stepper" data-id="${escapeHtml(product.product_id)}">
          <button type="button" data-action="dec">−</button>
          <span>${qty}</span>
          <button type="button" data-action="inc">+</button>
        </div>
      </div>
    `)
    .join("");

  els.cartTotalAmount.textContent = formatINR(totalAmount);
  els.upiPayLabel.textContent = formatINR(totalAmount);
  els.upiPayBtn.href = buildUpiPayUrl(store.upiId, totalAmount);

  if (savings > 0) {
    els.cartSavingsRow.textContent = `You save ${formatINR(savings)} on this order`;
    els.cartSavingsRow.classList.remove("hidden");
  } else {
    els.cartSavingsRow.classList.add("hidden");
  }

  els.whatsappCheckoutBtn.href = buildWhatsAppUrl();
}

// Nearby Stores Directory
function renderStoresDirectory() {
  const enriched = state.stores.map((s) => {
    const km =
      state.userCoords && typeof s.lat === "number" && typeof s.lng === "number"
        ? haversineKm(state.userCoords.lat, state.userCoords.lng, s.lat, s.lng)
        : null;
    return { store: s, km };
  });

  if (state.userCoords) {
    enriched.sort((a, b) => (a.km ?? 99999) - (b.km ?? 99999));
  }

  els.storesDirectoryGrid.innerHTML = enriched
    .map(
      ({ store, km }) => `
      <article class="store-dir-card">
        <div style="display:flex; justify-content:space-between; align-items:start; gap:8px;">
          <h3>${escapeHtml(store.name)}</h3>
          ${km !== null ? `<span class="store-mode-pill">${km.toFixed(1)} km away</span>` : ""}
        </div>
        <div class="store-dir-meta">${escapeHtml(store.area)}</div>
        <div class="store-dir-meta">${store.productIds.length} products • UPI: ${escapeHtml(store.upiId)}</div>
        <div class="store-dir-actions">
          <a href="${escapeHtml(store.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn-outline">Google Maps</a>
          <button type="button" class="btn-secondary" data-switch-store="${escapeHtml(store.slug)}">Visit Store</button>
        </div>
      </article>
    `
    )
    .join("");
}

// Shopkeeper Portal
function renderPortalOrders(store) {
  const orders = loadOrders().filter((o) => o.storeSlug === store.slug);
  if (orders.length === 0) {
    els.portalOrdersList.innerHTML = `<div style="font-size:0.8rem; color:var(--text-muted);">No orders placed yet for ${escapeHtml(store.name)}.</div>`;
    return;
  }

  els.portalOrdersList.innerHTML = orders
    .slice()
    .reverse()
    .map((o) => {
      const readyMsg = `Hello! Your order from *${store.name}* (${formatINR(o.totalAmount)}) is READY for ${o.fulfillment === "takeaway" ? "pickup" : "delivery"}!`;
      const waNotifyUrl = `https://wa.me/${String(o.customerPhone).replace(/\D/g, "")}?text=${encodeURIComponent(readyMsg)}`;
      return `
        <div class="portal-order-card">
          <div>
            <strong>+${escapeHtml(o.customerPhone)}</strong> • ${o.fulfillment === "takeaway" ? "Self Takeaway" : "Home Delivery"} • <strong>${formatINR(o.totalAmount)}</strong>
            <div style="font-size:0.74rem; color:var(--text-muted);">
              ${escapeHtml(o.summary)}${o.upiTxn ? ` • UPI Ref: ${escapeHtml(o.upiTxn)}` : ""}
            </div>
          </div>
          <a href="${escapeHtml(waNotifyUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary" style="text-decoration:none; display:inline-flex; align-items:center; height:32px; font-size:0.78rem;">
            Notify Ready on WhatsApp
          </a>
        </div>
      `;
    })
    .join("");
}

function renderPortalInventory() {
  const store =
    state.stores.find((s) => s.slug === els.portalStoreSelect.value) ||
    getActiveStore();
  state.portalStoreSlug = store.slug;

  els.portalSupportsDelivery.checked = Boolean(store.supportsDelivery);
  els.portalSupportsTakeaway.checked = Boolean(store.supportsTakeaway);
  renderPortalOrders(store);

  const q = els.portalCatalogueSearch.value.trim().toLowerCase();
  const allProducts = Array.from(state.cachedProducts.values());
  const filtered = q
    ? allProducts.filter((p) =>
        `${p.product_name || ""} ${p.brand || ""} ${p.category_slug || ""}`.toLowerCase().includes(q)
      )
    : allProducts;

  els.portalSelectedCount.textContent = `${store.productIds.length} items in ${store.name}`;

  els.portalInventoryList.innerHTML = filtered
    .slice(0, 80)
    .map((p) => {
      const id = String(p.product_id);
      const inStore = store.productIds.includes(id);
      return `
        <div class="portal-inv-item">
          <img src="${escapeHtml(p.image_url)}" alt="" />
          <div class="portal-inv-info">
            <div class="portal-inv-title">${escapeHtml(p.product_name)}</div>
            <div class="portal-inv-meta">${escapeHtml(p.brand || "")} • ${escapeHtml(p.variant || "")} • ${formatINR(p.price)}</div>
          </div>
          <button type="button" class="${inStore ? "btn-secondary" : "btn-outline"}" data-toggle-inv="${escapeHtml(id)}">
            ${inStore ? "In Store ✓" : "+ Add"}
          </button>
        </div>
      `;
    })
    .join("");
}

// Product Detail Modal
async function openProductDetail(productId) {
  els.productModal.classList.remove("hidden");
  const cached = state.cachedProducts.get(String(productId));
  let p = cached;
  try {
    p = await fetchJson(`/products/${encodeURIComponent(productId)}`);
    cacheProducts([p]);
  } catch {
    if (!p) {
      els.productModalBody.innerHTML = `<p style="padding:24px;">Product details unavailable.</p>`;
      return;
    }
  }

  const images = Array.isArray(p.images) && p.images.length ? p.images : [p.image_url];
  const price = Number(p.price) || 0;
  const mrp = Number(p.mrp) || price;
  els.productModalBody.innerHTML = `
    <div class="product-modal-grid">
      <div class="modal-gallery">
        <img class="modal-main-img" src="${escapeHtml(images[0])}" alt="${escapeHtml(p.product_name)}" />
      </div>
      <div class="modal-info">
        <span class="product-brand">${escapeHtml(p.brand || "")}</span>
        <h2 id="modalTitle">${escapeHtml(p.product_name)}</h2>
        <div class="product-variant">${escapeHtml(p.variant || "")}</div>
        <div style="display:flex; align-items:center; justify-content:space-between; margin: 16px 0; padding: 12px; background: var(--surface-muted); border-radius: 10px;">
          <div class="price-block">
            <span class="price-now" style="font-size: 1.25rem;">${formatINR(price)}</span>
            ${mrp > price ? `<span class="price-mrp">${formatINR(mrp)}</span>` : ""}
          </div>
          <div data-slot-id="${escapeHtml(p.product_id)}">
            ${renderActionControl(p)}
          </div>
        </div>
        ${p.description ? `<p class="modal-desc">${escapeHtml(p.description)}</p>` : ""}
      </div>
    </div>
  `;
}

// Event Listeners
els.navTabs.forEach((tab) => {
  tab.addEventListener("click", () => switchView(tab.dataset.view));
});
els.mobNavBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    switchView(btn.dataset.view);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});
if (els.mobCartNavBtn) {
  els.mobCartNavBtn.addEventListener("click", openCartDrawer);
}
if (els.mobileCategoryStrip) {
  els.mobileCategoryStrip.addEventListener("click", (e) => {
    const pill = e.target.closest(".mob-cat-pill");
    if (!pill) return;
    state.l0_cat = pill.dataset.l0 || "";
    state.l1_cat = pill.dataset.l1 || "";
    state.categorySlug = pill.dataset.slug || "";
    state.page = 1;
    renderCategories();
    loadProducts();
  });
}

els.storeSwitcherSelect.addEventListener("change", () => {
  selectStore(els.storeSwitcherSelect.value);
});

function goToRegisterStore() {
  switchView("portal");
  els.regStoreName.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

els.heroRegisterStoreBtn.addEventListener("click", goToRegisterStore);
els.dirRegisterStoreBtn.addEventListener("click", goToRegisterStore);

els.retryBtn.addEventListener("click", () => {
  warmMasterCatalogue().then(() => loadProducts());
});

[els.brandFilter, els.minPriceInput, els.maxPriceInput].forEach((input) => {
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      els.applyFiltersBtn.click();
    }
  });
});
els.copyStoreLinkBtn.addEventListener("click", async () => {
  const url = getStoreShareUrl(getActiveStore().slug);
  await copyTextSilently(url);
  els.copyStoreLinkBtn.textContent = "Copied ✓";
  setTimeout(() => (els.copyStoreLinkBtn.textContent = "Copy Store Link"), 1800);
});

let searchTimer = null;
els.searchInput.addEventListener("input", () => {
  const val = els.searchInput.value;
  els.clearSearchBtn.classList.toggle("hidden", !val);
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = val;
    state.page = 1;
    if (state.view !== "storefront") switchView("storefront");
    loadProducts();
  }, 260);
});

els.clearSearchBtn.addEventListener("click", () => {
  els.searchInput.value = "";
  els.clearSearchBtn.classList.add("hidden");
  state.query = "";
  state.page = 1;
  loadProducts();
});

els.categoryList.addEventListener("click", (e) => {
  const btn = e.target.closest(".cat-item");
  if (!btn) return;
  state.l0_cat = btn.dataset.l0 || "";
  state.l1_cat = btn.dataset.l1 || "";
  state.categorySlug = btn.dataset.slug || "";
  state.page = 1;
  renderCategories();
  loadProducts();
});

els.inStockOnly.addEventListener("change", () => {
  state.in_stock = els.inStockOnly.checked;
  state.page = 1;
  loadProducts();
});

els.applyFiltersBtn.addEventListener("click", () => {
  state.brand = els.brandFilter.value;
  state.min_price = els.minPriceInput.value;
  state.max_price = els.maxPriceInput.value;
  state.page = 1;
  loadProducts();
});

els.clearFiltersBtn.addEventListener("click", () => {
  state.l0_cat = "";
  state.l1_cat = "";
  state.categorySlug = "";
  state.brand = "";
  state.min_price = "";
  state.max_price = "";
  state.in_stock = false;
  state.query = "";
  state.page = 1;
  els.searchInput.value = "";
  els.clearSearchBtn.classList.add("hidden");
  els.brandFilter.value = "";
  els.minPriceInput.value = "";
  els.maxPriceInput.value = "";
  els.inStockOnly.checked = false;
  renderCategories();
  loadProducts();
});

els.resetHomeBtn.addEventListener("click", (e) => {
  e.preventDefault();
  switchView("storefront");
});

els.activeFilterChips.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-clear-chip]");
  if (!btn) return;
  const key = btn.dataset.clearChip;
  if (key === "category") {
    state.l0_cat = "";
    state.l1_cat = "";
    state.categorySlug = "";
    renderCategories();
  } else if (key === "brand") {
    state.brand = "";
    els.brandFilter.value = "";
  } else if (key === "price") {
    state.min_price = "";
    state.max_price = "";
    els.minPriceInput.value = "";
    els.maxPriceInput.value = "";
  } else if (key === "stock") {
    state.in_stock = false;
    els.inStockOnly.checked = false;
  }
  state.page = 1;
  loadProducts();
});

els.mobileFilterToggle.addEventListener("click", () => {
  els.filtersSidebar.classList.toggle("open");
});

els.prevPageBtn.addEventListener("click", () => {
  if (state.page > 1) {
    state.page -= 1;
    loadProducts();
  }
});

els.nextPageBtn.addEventListener("click", () => {
  state.page += 1;
  loadProducts();
});

document.addEventListener("click", (e) => {
  const switchBtn = e.target.closest("[data-switch-store]");
  if (switchBtn) {
    selectStore(switchBtn.dataset.switchStore);
  }
});

function handleProductActionClicks(e) {
  const actionBtn = e.target.closest("[data-action]");
  if (actionBtn) {
    const action = actionBtn.dataset.action;
    const holder = actionBtn.closest("[data-id]") || actionBtn;
    const id = holder.dataset.id;
    if (action === "add" || action === "inc") updateCartItem(id, 1);
    if (action === "dec") updateCartItem(id, -1);
    return;
  }
  const detailTrigger = e.target.closest("[data-open-detail]");
  if (detailTrigger) {
    openProductDetail(detailTrigger.dataset.openDetail);
  }
}

els.productGrid.addEventListener("click", handleProductActionClicks);
els.productModalBody.addEventListener("click", handleProductActionClicks);
els.cartItemsList.addEventListener("click", handleProductActionClicks);

// Nearby location detection
els.detectLocationBtn.addEventListener("click", () => {
  if (!navigator.geolocation) {
    els.locationStatusText.textContent = "Geolocation is not supported by your browser.";
    return;
  }
  els.locationStatusText.textContent = "Detecting your location...";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      state.userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      els.locationStatusText.textContent = "Sorted by nearest stores to your location.";
      renderStoresDirectory();
    },
    () => {
      els.locationStatusText.textContent = "Location permission denied. Showing all registered stores.";
    }
  );
});

// Shopkeeper Portal: Register Store
els.registerStoreForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = els.regStoreName.value.trim();
  const customHandle = els.regStoreHandle.value.trim();
  const area = els.regStoreArea.value.trim();
  const whatsapp = els.regStoreWhatsapp.value.replace(/\D/g, "");
  const upiId = els.regStoreUpi.value.trim();
  const mapsUrl = els.regStoreMaps.value.trim();
  if (!name || !area || !whatsapp || !upiId || !mapsUrl) return;

  const productIds = els.regIncludeCommon.checked
    ? Array.from(state.cachedProducts.values())
        .filter((p) => p.is_common || COMMON_PRODUCTS_PRESET.some((c) => c.product_id === p.product_id))
        .map((p) => String(p.product_id))
    : [];

  let newStore;
  if (state.apiMode) {
    try {
      newStore = await fetchJson("/api/stores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          handle: customHandle,
          area,
          whatsapp,
          upiId,
          mapsUrl,
          supportsDelivery: els.regSupportsDelivery.checked,
          supportsTakeaway: els.regSupportsTakeaway.checked,
          productIds,
        }),
      });
    } catch (err) {
      alert(`Failed to register store: ${err.message}`);
      return;
    }
  } else {
    let slug = slugifyStoreName(customHandle || name) || `store-${Date.now()}`;
    if (state.stores.some((s) => s.slug === slug)) {
      slug = `${slug}-${Math.floor(100 + Math.random() * 900)}`;
    }
    const { lat, lng } = parseCoordsFromMapsUrl(mapsUrl);
    newStore = {
      slug,
      name,
      area,
      whatsapp,
      upiId,
      mapsUrl,
      lat,
      lng,
      supportsDelivery: els.regSupportsDelivery.checked,
      supportsTakeaway: els.regSupportsTakeaway.checked,
      isActive: true,
      productIds,
    };
  }

  state.stores.push(newStore);
  saveStores(state.stores);
  state.portalStoreSlug = newStore.slug;
  syncStoreSelectors();
  renderPortalInventory();

  const shareUrl = getStoreShareUrl(newStore.slug);
  els.regSuccessBox.innerHTML = `
    <strong>${escapeHtml(name)}</strong> is now registered! Share this storefront link with customers:
    <code>${escapeHtml(shareUrl)}</code>
    <button type="button" class="btn-secondary" data-switch-store="${escapeHtml(newStore.slug)}">Open Storefront</button>
  `;
  els.regSuccessBox.classList.remove("hidden");
  els.registerStoreForm.reset();
  els.regSupportsDelivery.checked = true;
  els.regSupportsTakeaway.checked = true;
  els.regIncludeCommon.checked = true;
});

async function persistStorePatch(store, patch) {
  Object.assign(store, patch);
  saveStores(state.stores);
  if (state.apiMode) {
    try {
      await fetchJson(`/api/stores/${encodeURIComponent(store.slug)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
    } catch {
      // keep local state
    }
  }
}

els.portalStoreSelect.addEventListener("change", renderPortalInventory);
els.portalCatalogueSearch.addEventListener("input", renderPortalInventory);

async function updatePortalStoreFulfillment() {
  const store = state.stores.find((s) => s.slug === els.portalStoreSelect.value);
  if (!store) return;
  let supportsDelivery = els.portalSupportsDelivery.checked;
  let supportsTakeaway = els.portalSupportsTakeaway.checked;
  if (!supportsDelivery && !supportsTakeaway) {
    supportsTakeaway = true;
    els.portalSupportsTakeaway.checked = true;
  }
  await persistStorePatch(store, { supportsDelivery, supportsTakeaway });
  if (store.slug === getActiveStore().slug) {
    renderActiveStoreBanner();
    renderCartUI();
  }
}

els.portalSupportsDelivery.addEventListener("change", updatePortalStoreFulfillment);
els.portalSupportsTakeaway.addEventListener("change", updatePortalStoreFulfillment);

els.addCommonPresetBtn.addEventListener("click", async () => {
  const store = state.stores.find((s) => s.slug === els.portalStoreSelect.value);
  if (!store) return;
  const set = new Set(store.productIds.map(String));
  for (const p of state.cachedProducts.values()) {
    if (p.is_common || COMMON_PRODUCTS_PRESET.some((c) => c.product_id === p.product_id)) {
      set.add(String(p.product_id));
    }
  }
  await persistStorePatch(store, { productIds: Array.from(set) });
  renderPortalInventory();
  if (store.slug === getActiveStore().slug) {
    renderActiveStoreBanner();
    loadProducts();
  }
});

els.portalInventoryList.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-toggle-inv]");
  if (!btn) return;
  const id = String(btn.dataset.toggleInv);
  const store = state.stores.find((s) => s.slug === els.portalStoreSelect.value);
  if (!store) return;

  const nextIds = [...store.productIds];
  const idx = nextIds.indexOf(id);
  if (idx >= 0) nextIds.splice(idx, 1);
  else nextIds.push(id);

  await persistStorePatch(store, { productIds: nextIds });
  renderPortalInventory();
  if (store.slug === getActiveStore().slug) {
    renderActiveStoreBanner();
    loadProducts();
  }
});

// Cart Drawer & Modal
els.closeProductModal.addEventListener("click", () => els.productModal.classList.add("hidden"));
els.productModal.addEventListener("click", (e) => {
  if (e.target === els.productModal) els.productModal.classList.add("hidden");
});

function openCartDrawer() {
  renderCartUI();
  els.cartDrawerBackdrop.classList.remove("hidden");
}

function closeCartDrawer() {
  els.cartDrawerBackdrop.classList.add("hidden");
}

els.headerCartBtn.addEventListener("click", openCartDrawer);
els.floatingViewCartBtn.addEventListener("click", openCartDrawer);
els.closeCartDrawer.addEventListener("click", closeCartDrawer);
els.cartDrawerBackdrop.addEventListener("click", (e) => {
  if (e.target === els.cartDrawerBackdrop) closeCartDrawer();
});

els.fulfillBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    state.fulfillment = btn.dataset.fulfill;
    syncFulfillmentOptionsUI(getActiveStore());
    els.whatsappCheckoutBtn.href = buildWhatsAppUrl();
  });
});

els.customerPhoneInput.addEventListener("input", () => {
  els.cartValidationMsg.classList.add("hidden");
  els.whatsappCheckoutBtn.href = buildWhatsAppUrl();
});

els.pickupTimeSelect.addEventListener("change", () => {
  els.whatsappCheckoutBtn.href = buildWhatsAppUrl();
});

els.orderNoteInput.addEventListener("input", () => {
  els.whatsappCheckoutBtn.href = buildWhatsAppUrl();
});

els.upiPaidCheckbox.addEventListener("change", () => {
  els.upiTxnWrap.classList.toggle("hidden", !els.upiPaidCheckbox.checked);
  els.whatsappCheckoutBtn.href = buildWhatsAppUrl();
});

els.upiTxnInput.addEventListener("input", () => {
  els.whatsappCheckoutBtn.href = buildWhatsAppUrl();
});

els.whatsappCheckoutBtn.addEventListener("click", (e) => {
  const customerPhone = els.customerPhoneInput.value.replace(/\D/g, "");
  if (customerPhone.length < 10) {
    e.preventDefault();
    els.cartValidationMsg.textContent = "Please enter your 10+ digit WhatsApp / phone number before ordering.";
    els.cartValidationMsg.classList.remove("hidden");
    els.customerPhoneInput.focus();
    return;
  }

  els.cartValidationMsg.classList.add("hidden");
  els.whatsappCheckoutBtn.href = buildWhatsAppUrl();

  const store = getActiveStore();
  const { itemCount, totalAmount } = getCartTotals();
  const orderPayload = {
    storeSlug: store.slug,
    customerPhone,
    fulfillment: state.fulfillment,
    totalAmount,
    summary: `${itemCount} item(s)${state.fulfillment === "takeaway" ? ` • Pickup: ${els.pickupTimeSelect.value}` : ""}`,
    upiTxn: els.upiPaidCheckbox.checked ? els.upiTxnInput.value.trim() : "",
    note: els.orderNoteInput.value.trim(),
    items: Object.values(state.cart).map((x) => ({
      product_id: x.product.product_id,
      product_name: x.product.product_name,
      qty: x.qty,
      price: x.product.price,
    })),
  };

  if (state.apiMode) {
    fetchJson("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderPayload),
    }).catch(() => {});
  }

  const orders = loadOrders();
  orders.push({
    id: `ord-${Date.now()}`,
    ...orderPayload,
    status: "pending",
    createdAt: new Date().toISOString(),
  });
  saveOrders(orders);
});

els.clearCartBtn.addEventListener("click", () => {
  state.cart = {};
  saveCart();
  renderProducts();
  renderCartUI();
});

// --- Admin Panel ---
async function initAdminView() {
  if (!state.adminPin) {
    els.adminLockCard.classList.remove("hidden");
    els.adminDashboard.classList.add("hidden");
    return;
  }
  await loadAdminDashboard();
}

async function loadAdminDashboard() {
  if (state.apiMode) {
    try {
      const overview = await apiAdmin("/api/admin/overview");
      els.adminAuthError.classList.add("hidden");
      els.adminLockCard.classList.add("hidden");
      els.adminDashboard.classList.remove("hidden");

      const dbLabel =
        overview.db.mode === "mongodb_atlas"
          ? `Connected to MongoDB Atlas (${overview.db.database})`
          : `Local JSON Fallback (${overview.db.database})${overview.db.error ? ` — ${overview.db.error}` : ""}`;
      els.adminDbStatus.textContent = dbLabel;
      els.adminStatsGrid.innerHTML = `
        <div class="admin-stat-card"><span>Products</span><strong>${overview.total_products}</strong></div>
        <div class="admin-stat-card"><span>Stores</span><strong>${overview.total_stores}</strong></div>
        <div class="admin-stat-card"><span>Orders</span><strong>${overview.total_orders}</strong></div>
        <div class="admin-stat-card"><span>Order Volume</span><strong>${formatINR(overview.total_revenue)}</strong></div>
      `;

      els.setPlatformName.value = overview.settings.platform_name || "FreshCart";
      els.setAnnouncement.value = overview.settings.announcement || "";
      els.setSupportWa.value = overview.settings.support_whatsapp || "";

      const [storesRes, ordersRes] = await Promise.all([
        fetchJson("/api/stores?include_inactive=true"),
        fetchJson("/api/orders"),
      ]);
      state.stores = storesRes.stores || [];
      state.orders = ordersRes.orders || [];
      await warmMasterCatalogue();
      renderAdminLists();
      return;
    } catch (err) {
      state.adminPin = "";
      sessionStorage.removeItem("freshcart_admin_pin");
      els.adminAuthError.textContent = err.message || "Invalid PIN";
      els.adminAuthError.classList.remove("hidden");
      els.adminLockCard.classList.remove("hidden");
      els.adminDashboard.classList.add("hidden");
      return;
    }
  }

  if (state.adminPin !== "1234") {
    state.adminPin = "";
    els.adminAuthError.textContent = "Invalid PIN (default: 1234)";
    els.adminAuthError.classList.remove("hidden");
    return;
  }
  els.adminLockCard.classList.add("hidden");
  els.adminDashboard.classList.remove("hidden");
  els.adminDbStatus.textContent = "Static Browser Mode (run Python FastAPI backend for MongoDB Atlas)";
  const orders = loadOrders();
  const rev = orders.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
  els.adminStatsGrid.innerHTML = `
    <div class="admin-stat-card"><span>Products</span><strong>${state.cachedProducts.size}</strong></div>
    <div class="admin-stat-card"><span>Stores</span><strong>${state.stores.length}</strong></div>
    <div class="admin-stat-card"><span>Orders</span><strong>${orders.length}</strong></div>
    <div class="admin-stat-card"><span>Order Volume</span><strong>${formatINR(rev)}</strong></div>
  `;
  state.orders = orders;
  renderAdminLists();
}

function renderAdminLists() {
  const q = (els.admProdSearch.value || "").trim().toLowerCase();
  const allProds = Array.from(state.cachedProducts.values());
  const prods = q
    ? allProds.filter((p) =>
        `${p.product_name || ""} ${p.brand || ""} ${p.category_slug || ""}`.toLowerCase().includes(q)
      )
    : allProds;

  els.admProdCount.textContent = String(allProds.length);
  els.adminProductsList.innerHTML = prods
    .map(
      (p) => `
      <div class="portal-inv-item">
        <img src="${escapeHtml(p.image_url)}" onerror="this.onerror=null;this.src='${FALLBACK_IMG_SVG}'" alt="" />
        <div class="portal-inv-info">
          <div class="portal-inv-title">${escapeHtml(p.product_name)}</div>
          <div class="portal-inv-meta">${escapeHtml(p.category_slug || "general")} • ${formatINR(p.price)} • Stock: ${p.inventory ?? 0} ${p.is_sold_out ? "(Sold Out)" : ""}</div>
        </div>
        <button type="button" class="btn-outline" style="height:30px; font-size:0.75rem;" data-adm-edit-prod="${escapeHtml(p.product_id)}">Edit</button>
        <button type="button" class="btn-outline" style="height:30px; font-size:0.75rem; color:var(--danger);" data-adm-del-prod="${escapeHtml(p.product_id)}">Delete</button>
      </div>
    `
    )
    .join("");

  els.admStoreCount.textContent = String(state.stores.length);
  els.adminStoresList.innerHTML = state.stores
    .map(
      (s) => `
      <div class="portal-inv-item">
        <div class="portal-inv-info">
          <div class="portal-inv-title">${escapeHtml(s.name)} (${escapeHtml(s.slug)})</div>
          <div class="portal-inv-meta">${escapeHtml(s.area)} • UPI: ${escapeHtml(s.upiId)} • ${s.productIds.length} items</div>
        </div>
        <button type="button" class="btn-secondary" style="height:30px; font-size:0.75rem;" data-switch-store="${escapeHtml(s.slug)}">Open</button>
        <button type="button" class="btn-outline" style="height:30px; font-size:0.75rem;" data-adm-toggle-store="${escapeHtml(s.slug)}">${s.isActive === false ? "Enable" : "Disable"}</button>
        <button type="button" class="btn-outline" style="height:30px; font-size:0.75rem; color:var(--danger);" data-adm-del-store="${escapeHtml(s.slug)}">Delete</button>
      </div>
    `
    )
    .join("");

  els.admOrderCount.textContent = String(state.orders.length);
  els.adminOrdersList.innerHTML = state.orders.length
    ? state.orders
        .slice()
        .reverse()
        .map(
          (o) => `
          <div class="portal-order-card">
            <div>
              <strong>${escapeHtml(o.storeSlug)}</strong> • +${escapeHtml(o.customerPhone)} • <strong>${formatINR(o.totalAmount)}</strong>
              <div style="font-size:0.74rem; color:var(--text-muted);">${escapeHtml(o.summary || "")} • Status: <b>${escapeHtml(o.status || "pending")}</b></div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <select class="filter-input" style="height:30px; width:auto; font-size:0.76rem;" data-adm-order-status="${escapeHtml(o.id)}">
                <option value="pending" ${o.status === "pending" ? "selected" : ""}>Pending</option>
                <option value="ready" ${o.status === "ready" ? "selected" : ""}>Ready</option>
                <option value="completed" ${o.status === "completed" ? "selected" : ""}>Completed</option>
              </select>
            </div>
          </div>
        `
        )
        .join("")
    : `<div style="font-size:0.82rem; color:var(--text-muted);">No orders yet.</div>`;
}

els.adminLoginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  state.adminPin = els.adminPinInput.value.trim();
  sessionStorage.setItem("freshcart_admin_pin", state.adminPin);
  await loadAdminDashboard();
});

els.adminLockBtn.addEventListener("click", () => {
  state.adminPin = "";
  sessionStorage.removeItem("freshcart_admin_pin");
  els.adminPinInput.value = "";
  initAdminView();
});

els.adminReseedBtn.addEventListener("click", async () => {
  if (!state.apiMode) return;
  await apiAdmin("/api/admin/seed", { method: "POST" });
  await bootApp();
  await loadAdminDashboard();
});

els.adminSettingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const patch = {
    platform_name: els.setPlatformName.value.trim() || "FreshCart",
    announcement: els.setAnnouncement.value.trim(),
    support_whatsapp: els.setSupportWa.value.replace(/\D/g, ""),
  };
  if (state.apiMode) {
    const updated = await apiAdmin("/api/admin/settings", {
      method: "PUT",
      body: JSON.stringify(patch),
    });
    applySiteSettings(updated);
  } else {
    applySiteSettings(patch);
  }
});

els.adminProductForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    product_id: els.admProdId.value || undefined,
    product_name: els.admProdName.value.trim(),
    brand: els.admProdBrand.value.trim(),
    variant: els.admProdVariant.value.trim(),
    price: Number(els.admProdPrice.value) || 0,
    mrp: els.admProdMrp.value ? Number(els.admProdMrp.value) : Number(els.admProdPrice.value) || 0,
    inventory: Number(els.admProdInventory.value) || 0,
    category_slug: els.admProdCat.value.trim() || "general",
    image_url: els.admProdImg.value.trim(),
    is_sold_out: els.admProdSoldOut.checked,
    is_common: els.admProdCommon.checked,
  };
  if (state.apiMode) {
    const saved = await apiAdmin("/api/admin/products", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.cachedProducts.set(String(saved.product_id), saved);
  } else {
    const pid = payload.product_id || `prod-${Date.now()}`;
    state.cachedProducts.set(pid, { ...payload, product_id: pid });
  }
  els.adminProductForm.reset();
  els.admProdId.value = "";
  renderAdminLists();
  loadProducts();
});

els.admProdResetBtn.addEventListener("click", () => {
  els.adminProductForm.reset();
  els.admProdId.value = "";
});

els.admProdSearch.addEventListener("input", renderAdminLists);

els.adminProductsList.addEventListener("click", async (e) => {
  const editBtn = e.target.closest("[data-adm-edit-prod]");
  if (editBtn) {
    const p = state.cachedProducts.get(String(editBtn.dataset.admEditProd));
    if (!p) return;
    els.admProdId.value = p.product_id;
    els.admProdName.value = p.product_name || "";
    els.admProdBrand.value = p.brand || "";
    els.admProdVariant.value = p.variant || "";
    els.admProdPrice.value = p.price ?? "";
    els.admProdMrp.value = p.mrp ?? "";
    els.admProdInventory.value = p.inventory ?? 0;
    els.admProdCat.value = p.category_slug || "";
    els.admProdImg.value = p.image_url || "";
    els.admProdSoldOut.checked = Boolean(p.is_sold_out);
    els.admProdCommon.checked = Boolean(p.is_common);
    els.admProdName.focus();
    return;
  }
  const delBtn = e.target.closest("[data-adm-del-prod]");
  if (delBtn) {
    const pid = String(delBtn.dataset.admDelProd);
    if (state.apiMode) {
      await apiAdmin(`/api/admin/products/${encodeURIComponent(pid)}`, { method: "DELETE" });
    }
    state.cachedProducts.delete(pid);
    renderAdminLists();
    loadProducts();
  }
});

els.adminStoresList.addEventListener("click", async (e) => {
  const toggleBtn = e.target.closest("[data-adm-toggle-store]");
  if (toggleBtn) {
    const s = state.stores.find((x) => x.slug === toggleBtn.dataset.admToggleStore);
    if (!s) return;
    await persistStorePatch(s, { isActive: s.isActive === false });
    renderAdminLists();
    return;
  }
  const delBtn = e.target.closest("[data-adm-del-store]");
  if (delBtn) {
    const slug = delBtn.dataset.admDelStore;
    if (state.apiMode) {
      await apiAdmin(`/api/admin/stores/${encodeURIComponent(slug)}`, { method: "DELETE" });
    }
    state.stores = state.stores.filter((s) => s.slug !== slug);
    saveStores(state.stores);
    syncStoreSelectors();
    renderAdminLists();
  }
});

els.adminOrdersList.addEventListener("change", async (e) => {
  const sel = e.target.closest("[data-adm-order-status]");
  if (!sel) return;
  const oid = sel.dataset.admOrderStatus;
  const status = sel.value;
  if (state.apiMode) {
    await fetchJson(`/api/orders/${encodeURIComponent(oid)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
  }
  const ord = state.orders.find((o) => o.id === oid);
  if (ord) ord.status = status;
  saveOrders(state.orders);
});

// Boot
function initFromPathOrHash() {
  const pathSlug = decodeURIComponent(window.location.pathname.replace(/^\/+|\/+$/g, ""));
  if (pathSlug && state.stores.some((s) => s.slug === pathSlug)) {
    state.activeStoreSlug = pathSlug;
    return;
  }
  const hash = window.location.hash || "";
  const storeMatch = hash.match(/store=([^&]+)/);
  if (storeMatch) {
    const slug = decodeURIComponent(storeMatch[1]);
    if (state.stores.some((s) => s.slug === slug)) {
      state.activeStoreSlug = slug;
    }
  }
  if (!state.activeStoreSlug && state.stores.length) {
    state.activeStoreSlug = state.stores[0].slug;
  }
}

async function bootApp() {
  try {
    const health = await fetchJson("/api/health");
    if (health && health.ok) {
      state.apiMode = true;
      const [storesRes, settingsRes] = await Promise.all([
        fetchJson("/api/stores"),
        fetchJson("/api/settings"),
      ]);
      if (Array.isArray(storesRes.stores) && storesRes.stores.length) {
        state.stores = storesRes.stores;
      }
      applySiteSettings(settingsRes);
    }
  } catch {
    state.apiMode = false;
  }

  initFromPathOrHash();
  renderActiveStoreBanner();
  renderCartUI();
  await warmMasterCatalogue();
  loadProducts();
  loadStats();
  loadCategories();
}

bootApp();
