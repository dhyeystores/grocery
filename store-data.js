// Store Registry, Geo-distance, UPI & WhatsApp helpers
(() => {
const STORAGE_STORES_KEY = "freshcart_stores_v2";
const STORAGE_ORDERS_KEY = "freshcart_orders_v1";

function slugifyStoreName(name) {
  return String(name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseCoordsFromMapsUrl(url) {
  if (!url) return { lat: null, lng: null };
  const match = String(url).match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (!match) return { lat: null, lng: null };
  return { lat: parseFloat(match[1]), lng: parseFloat(match[2]) };
}

function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((v) => typeof v !== "number" || Number.isNaN(v))) {
    return null;
  }
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function loadStores() {
  try {
    const raw = localStorage.getItem(STORAGE_STORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStores(stores) {
  localStorage.setItem(STORAGE_STORES_KEY, JSON.stringify(stores));
}

function loadOrders() {
  try {
    const raw = localStorage.getItem(STORAGE_ORDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOrders(orders) {
  localStorage.setItem(STORAGE_ORDERS_KEY, JSON.stringify(orders));
}

function buildUpiPayUrl(upiId, amount) {
  const cleanUpi = String(upiId || "").trim();
  const cleanAmount = Math.max(0, Math.round(Number(amount) || 0));
  if (!cleanUpi || cleanAmount <= 0) return "#";
  return `https://upi.dhyey.cc/upi_pay?upi=${encodeURIComponent(cleanUpi)}-${cleanAmount}`;
}

window.StoreRegistry = {
  slugifyStoreName,
  parseCoordsFromMapsUrl,
  haversineKm,
  loadStores,
  saveStores,
  loadOrders,
  saveOrders,
  buildUpiPayUrl,
};
})();
