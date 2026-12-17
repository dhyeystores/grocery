// Store Registry, Common Essentials Preset, Geo-distance, UPI & WhatsApp helpers
(() => {
const STORAGE_STORES_KEY = "freshcart_stores_v1";
const STORAGE_ORDERS_KEY = "freshcart_orders_v1";

// Curated "Most Common Products" preset so shopkeepers don't start from scratch
const COMMON_PRODUCTS_PRESET = [
  {
    product_id: "100633",
    product_name: "India Gate Mogra Delite Basmati Rice (Short Grain)",
    brand: "India Gate",
    variant: "5 kg",
    price: 373,
    mrp: 395,
    inventory: 20,
    is_sold_out: false,
    rating: 4.1,
    l0_cat: "16",
    l1_cat: "1161",
    category_slug: "rice",
    image_url: "https://cdn.grofers.com/da/cms-assets/cms/product/def9ac51-0ae3-47c4-bf3d-62a9d806b1b9.jpg",
    description: "Expertly aged short grain broken Basmati rice for everyday family cooking.",
  },
  {
    product_id: "101188",
    product_name: "Mentos Rainbow Chewy Assorted Toffee",
    brand: "Mentos",
    variant: "113.4 g",
    price: 48,
    mrp: 50,
    inventory: 30,
    is_sold_out: false,
    rating: 4.7,
    l0_cat: "9",
    l1_cat: "1930",
    category_slug: "candies-gum",
    image_url: "https://cdn.grofers.com/da/cms-assets/cms/product/rc-upload-1781593806718-862.jpg",
    description: "Fruity chewy assorted dragees in a convenient pocket roll.",
  },
  {
    product_id: "common-atta-5kg",
    product_name: "Aashirvaad Shudh Chakki Whole Wheat Atta",
    brand: "Aashirvaad",
    variant: "5 kg",
    price: 245,
    mrp: 275,
    inventory: 25,
    is_sold_out: false,
    rating: 4.6,
    l0_cat: "16",
    l1_cat: "1160",
    category_slug: "atta-flours",
    image_url: "https://cdn.grofers.com/app/images/products/sliding_image/10256a.jpg",
    description: "100% whole wheat chakki atta for soft rotis.",
  },
  {
    product_id: "common-oil-1l",
    product_name: "Fortune Sunlite Refined Sunflower Oil",
    brand: "Fortune",
    variant: "1 L",
    price: 142,
    mrp: 165,
    inventory: 18,
    is_sold_out: false,
    rating: 4.5,
    l0_cat: "16",
    l1_cat: "1163",
    category_slug: "edible-oil",
    image_url: "https://cdn.grofers.com/app/images/products/sliding_image/10085a.jpg",
    description: "Light and healthy refined sunflower cooking oil.",
  },
  {
    product_id: "common-dal-1kg",
    product_name: "Tata Sampann Unpolished Toor Dal",
    brand: "Tata Sampann",
    variant: "1 kg",
    price: 179,
    mrp: 199,
    inventory: 15,
    is_sold_out: false,
    rating: 4.5,
    l0_cat: "16",
    l1_cat: "1162",
    category_slug: "pulses-dals",
    image_url: "https://cdn.grofers.com/app/images/products/sliding_image/391306a.jpg",
    description: "Unpolished toor dal rich in protein and natural taste.",
  },
  {
    product_id: "common-salt-1kg",
    product_name: "Tata Salt Vacuum Evaporated Iodised Salt",
    brand: "Tata",
    variant: "1 kg",
    price: 28,
    mrp: 30,
    inventory: 50,
    is_sold_out: false,
    rating: 4.8,
    l0_cat: "16",
    l1_cat: "1165",
    category_slug: "salt-sugar",
    image_url: "https://cdn.grofers.com/app/images/products/sliding_image/10179a.jpg",
    description: "Desh ka namak — pure iodised everyday cooking salt.",
  },
  {
    product_id: "common-milk-500ml",
    product_name: "Amul Gold Full Cream Fresh Milk",
    brand: "Amul",
    variant: "500 ml",
    price: 33,
    mrp: 33,
    inventory: 40,
    is_sold_out: false,
    rating: 4.8,
    l0_cat: "14",
    l1_cat: "120",
    category_slug: "milk-dairy",
    image_url: "https://cdn.grofers.com/app/images/products/sliding_image/12872a.jpg",
    description: "Fresh pasteurized full cream milk.",
  },
  {
    product_id: "common-tea-250g",
    product_name: "Tata Tea Gold Leaf & Dust Tea",
    brand: "Tata Tea",
    variant: "250 g",
    price: 155,
    mrp: 170,
    inventory: 22,
    is_sold_out: false,
    rating: 4.6,
    l0_cat: "12",
    l1_cat: "90",
    category_slug: "tea-coffee",
    image_url: "https://cdn.grofers.com/app/images/products/sliding_image/10396a.jpg",
    description: "Rich aroma with 15% gently rolled long leaves.",
  },
  {
    product_id: "common-maggi-280g",
    product_name: "Maggi 2-Minute Masala Instant Noodles (Pack of 4)",
    brand: "Maggi",
    variant: "280 g",
    price: 56,
    mrp: 60,
    inventory: 35,
    is_sold_out: false,
    rating: 4.7,
    l0_cat: "15",
    l1_cat: "962",
    category_slug: "noodles",
    image_url: "https://cdn.grofers.com/app/images/products/sliding_image/10467a.jpg",
    description: "Classic masala instant noodles.",
  },
  {
    product_id: "common-biscuit-800g",
    product_name: "Parle-G Original Gluco Biscuits Family Pack",
    brand: "Parle",
    variant: "800 g",
    price: 85,
    mrp: 95,
    inventory: 28,
    is_sold_out: false,
    rating: 4.8,
    l0_cat: "9",
    l1_cat: "945",
    category_slug: "biscuits-cookies",
    image_url: "https://cdn.grofers.com/app/images/products/sliding_image/10514a.jpg",
    description: "India's favourite glucose biscuits.",
  },
];

const DEFAULT_STORES = [
  {
    slug: "jay-mataji-provision-store",
    name: "Jay Mataji Provision Store",
    area: "Navrangpura, Ahmedabad",
    whatsapp: "918866697016",
    upiId: "dhyeyp254@oksbi",
    mapsUrl: "https://maps.google.com/?q=23.0365,72.5611",
    lat: 23.0365,
    lng: 72.5611,
    supportsDelivery: true,
    supportsTakeaway: true,
    productIds: [
      "100633",
      "common-atta-5kg",
      "common-oil-1l",
      "common-dal-1kg",
      "common-salt-1kg",
      "common-milk-500ml",
      "common-tea-250g",
      "common-biscuit-800g",
    ],
  },
  {
    slug: "shree-ganesh-kirana",
    name: "Shree Ganesh Kirana & Mart",
    area: "Satellite, Ahmedabad",
    whatsapp: "919876543210",
    upiId: "ganeshmart@okicici",
    mapsUrl: "https://maps.google.com/?q=23.0258,72.5072",
    lat: 23.0258,
    lng: 72.5072,
    supportsDelivery: true,
    supportsTakeaway: true,
    productIds: [
      "101188",
      "common-maggi-280g",
      "common-milk-500ml",
      "common-tea-250g",
      "common-biscuit-800g",
    ],
  },
];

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
    if (!raw) {
      localStorage.setItem(STORAGE_STORES_KEY, JSON.stringify(DEFAULT_STORES));
      return structuredClone(DEFAULT_STORES);
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : structuredClone(DEFAULT_STORES);
  } catch {
    return structuredClone(DEFAULT_STORES);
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
  COMMON_PRODUCTS_PRESET,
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
