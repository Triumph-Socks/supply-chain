import type {
  Activity, Batch, Driver, Location, PO, Shipment, SKU, Vendor, Vehicle,
} from "./types";
import { DAY } from "./format";

/* ---------- deterministic rng ---------- */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let counter = 4200;
export const uid = (p: string) => `${p}-${(counter++).toString().padStart(4, "0")}`;

const NOW = Date.now();

/* ---------- network topology (SVG coords on 1000x560) ---------- */
export const LOCATIONS: Location[] = [
  { id: "CW-01", name: "Harbor Gateway Central DC", short: "CW-01", type: "CW", city: "Port District", x: 92, y: 282 },
  { id: "RDC-N", name: "Northgate Regional DC", short: "RDC-N", type: "RDC", city: "North Zone", x: 352, y: 112, rdcId: undefined },
  { id: "RDC-C", name: "Midlands Regional DC", short: "RDC-C", type: "RDC", city: "Central Zone", x: 368, y: 288 },
  { id: "RDC-S", name: "Southport Regional DC", short: "RDC-S", type: "RDC", city: "South Zone", x: 344, y: 462 },
  { id: "S-01", name: "Riverside Mall", short: "S-01", type: "STORE", city: "Riverside", x: 655, y: 62, rdcId: "RDC-N" },
  { id: "S-02", name: "Northgate Plaza", short: "S-02", type: "STORE", city: "Northgate", x: 838, y: 96, rdcId: "RDC-N" },
  { id: "S-03", name: "Old Town Market", short: "S-03", type: "STORE", city: "Old Town", x: 700, y: 170, rdcId: "RDC-N" },
  { id: "S-04", name: "Central Station Store", short: "S-04", type: "STORE", city: "City Centre", x: 632, y: 248, rdcId: "RDC-C" },
  { id: "S-05", name: "Maple Heights", short: "S-05", type: "STORE", city: "Maple Heights", x: 824, y: 228, rdcId: "RDC-C" },
  { id: "S-06", name: "Eastfield Square", short: "S-06", type: "STORE", city: "Eastfield", x: 908, y: 306, rdcId: "RDC-C" },
  { id: "S-07", name: "University Row", short: "S-07", type: "STORE", city: "Campus District", x: 690, y: 338, rdcId: "RDC-C" },
  { id: "S-08", name: "Harbor Point", short: "S-08", type: "STORE", city: "Harbor Point", x: 652, y: 428, rdcId: "RDC-S" },
  { id: "S-09", name: "Southbay Retail Park", short: "S-09", type: "STORE", city: "Southbay", x: 836, y: 468, rdcId: "RDC-S" },
  { id: "S-10", name: "Lakeview Outlet", short: "S-10", type: "STORE", city: "Lakeview", x: 736, y: 522, rdcId: "RDC-S" },
];

export const locById = (id: string) => LOCATIONS.find((l) => l.id === id);

/* ---------- FMCG catalogue (25 SKUs) ---------- */
const sku = (
  id: string, name: string, category: string, unit: string, unitCost: number,
  price: number, moq: number, leadTimeDays: number, shelfLifeDays: number,
  velocity: number, safety: number, ean: string,
): SKU => ({ id, code: id, ean, name, category, unit, unitCost, price, moq, leadTimeDays, shelfLifeDays, velocity, safety });

export const SKUS: SKU[] = [
  sku("SKU-0101", "Cola Classic 330ml ×24", "Beverages", "ctn", 8.4, 12.9, 40, 5, 270, 46, 30, "5410001100101"),
  sku("SKU-0102", "Bottled Water 1.5L ×6", "Beverages", "pk", 2.1, 3.6, 80, 4, 365, 74, 40, "5410001100102"),
  sku("SKU-0103", "Orange Juice 1L", "Beverages", "ea", 1.45, 2.4, 60, 4, 120, 38, 24, "5410001100103"),
  sku("SKU-0104", "Energy Drink 250ml ×12", "Beverages", "ctn", 9.8, 14.5, 30, 6, 300, 22, 16, "5410001100104"),
  sku("SKU-0201", "Whole Milk 1L", "Dairy", "ea", 0.92, 1.5, 100, 2, 21, 88, 50, "5410001100201"),
  sku("SKU-0202", "Natural Yogurt 500g", "Dairy", "ea", 1.15, 1.95, 80, 2, 28, 41, 26, "5410001100202"),
  sku("SKU-0203", "Cheddar Slices 200g", "Dairy", "ea", 2.3, 3.8, 50, 3, 90, 27, 18, "5410001100203"),
  sku("SKU-0301", "Potato Chips 150g", "Snacks", "ea", 1.05, 1.85, 72, 5, 150, 52, 30, "5410001100301"),
  sku("SKU-0302", "Chocolate Bar 45g", "Snacks", "ea", 0.55, 1.0, 144, 6, 240, 63, 36, "5410001100302"),
  sku("SKU-0303", "Biscuits Family Pack", "Snacks", "ea", 1.7, 2.9, 48, 5, 180, 34, 20, "5410001100303"),
  sku("SKU-0304", "Salted Peanuts 200g", "Snacks", "ea", 1.25, 2.2, 60, 5, 200, 19, 12, "5410001100304"),
  sku("SKU-0401", "Basmati Rice 5kg", "Grains & Staples", "ea", 6.9, 9.9, 24, 9, 365, 24, 14, "5410001100401"),
  sku("SKU-0402", "Wheat Flour 10kg", "Grains & Staples", "ea", 7.6, 10.8, 20, 9, 270, 18, 12, "5410001100402"),
  sku("SKU-0403", "White Sugar 1kg", "Grains & Staples", "ea", 0.98, 1.6, 100, 7, 540, 57, 30, "5410001100403"),
  sku("SKU-0404", "Sunflower Oil 1L", "Grains & Staples", "ea", 2.05, 3.3, 48, 8, 365, 44, 24, "5410001100404"),
  sku("SKU-0405", "Instant Noodles 70g ×5", "Grains & Staples", "pk", 1.85, 3.1, 60, 6, 240, 66, 32, "5410001100405"),
  sku("SKU-0406", "Tomato Paste 400g", "Grains & Staples", "ea", 0.85, 1.45, 72, 7, 540, 3.2, 40, "5410001100406"),
  sku("SKU-0501", "Instant Coffee 200g", "Hot Drinks", "ea", 3.9, 6.2, 36, 10, 420, 21, 12, "5410001100501"),
  sku("SKU-0502", "Black Tea 250g", "Hot Drinks", "ea", 2.4, 4.0, 48, 8, 540, 29, 16, "5410001100502"),
  sku("SKU-0601", "Detergent Powder 2kg", "Home Care", "ea", 3.4, 5.5, 30, 7, 720, 25, 14, "5410001100601"),
  sku("SKU-0602", "Dishwash Liquid 750ml", "Home Care", "ea", 1.55, 2.6, 48, 6, 720, 31, 18, "5410001100602"),
  sku("SKU-0603", "Toilet Tissue 12pk", "Home Care", "pk", 4.1, 6.4, 24, 7, 900, 28, 16, "5410001100603"),
  sku("SKU-0701", "Shampoo 400ml", "Personal Care", "ea", 2.75, 4.6, 36, 8, 720, 17, 10, "5410001100701"),
  sku("SKU-0702", "Bar Soap 4pk", "Personal Care", "pk", 1.9, 3.2, 48, 6, 720, 33, 18, "5410001100702"),
  sku("SKU-0703", "Toothpaste 100ml", "Personal Care", "ea", 1.1, 1.9, 72, 6, 540, 37, 20, "5410001100703"),
];

export const skuById = (id: string) => SKUS.find((s) => s.id === id);
export const CATEGORIES = [...new Set(SKUS.map((s) => s.category))];

/* ---------- vendors ---------- */
export const VENDORS: Vendor[] = [
  { id: "V-01", name: "Meridian Foods Ltd.", contact: "A. Okafor", email: "orders@meridianfoods.co", phone: "+1 555-0141", leadTimeDays: 5, onTimeRate: 96.4, defectRate: 0.8, orders: 132, categories: ["Snacks", "Grains & Staples"], ltVariance: 0.6 },
  { id: "V-02", name: "AquaPure Beverages", contact: "L. Fontaine", email: "supply@aquapure.io", phone: "+1 555-0177", leadTimeDays: 4, onTimeRate: 98.1, defectRate: 0.3, orders: 164, categories: ["Beverages"], ltVariance: 0.4 },
  { id: "V-03", name: "GrainCore Mills", contact: "R. Castellanos", email: "sales@graincore.com", phone: "+1 555-0102", leadTimeDays: 9, onTimeRate: 91.2, defectRate: 1.4, orders: 87, categories: ["Grains & Staples"], ltVariance: 1.7 },
  { id: "V-04", name: "CarePlus Hygiene", contact: "M. Adeyemi", email: "po@careplus.co", phone: "+1 555-0166", leadTimeDays: 7, onTimeRate: 94.7, defectRate: 0.6, orders: 98, categories: ["Home Care", "Personal Care"], ltVariance: 0.9 },
  { id: "V-05", name: "SnackWave Industries", contact: "J. Petrov", email: "orders@snackwave.eu", phone: "+1 555-0129", leadTimeDays: 6, onTimeRate: 93.5, defectRate: 1.1, orders: 121, categories: ["Snacks", "Hot Drinks"], ltVariance: 1.2 },
  { id: "V-06", name: "LactoFresh Dairy Co-op", contact: "S. Haugen", email: "trade@lactofresh.no", phone: "+1 555-0193", leadTimeDays: 2, onTimeRate: 97.8, defectRate: 0.5, orders: 210, categories: ["Dairy"], ltVariance: 0.3 },
];
export const vendorById = (id: string) => VENDORS.find((v) => v.id === id);
export const vendorForCategory = (cat: string) =>
  VENDORS.filter((v) => v.categories.includes(cat)).sort((a, b) => b.onTimeRate - a.onTimeRate)[0] ?? VENDORS[0];

/* ---------- fleet ---------- */
export const DRIVERS: Driver[] = [
  { id: "D-1", name: "Marcus Webb", phone: "+1 555-2001", shift: "DAY" },
  { id: "D-2", name: "Priya Nair", phone: "+1 555-2002", shift: "DAY" },
  { id: "D-3", name: "Tomás Rivera", phone: "+1 555-2003", shift: "DAY" },
  { id: "D-4", name: "Aisha Diallo", phone: "+1 555-2004", shift: "DAY" },
  { id: "D-5", name: "Kenji Sato", phone: "+1 555-2005", shift: "NIGHT" },
  { id: "D-6", name: "Elena Marsh", phone: "+1 555-2006", shift: "NIGHT" },
  { id: "D-7", name: "Derek Boateng", phone: "+1 555-2007", shift: "DAY" },
  { id: "D-8", name: "Sofia Lindqvist", phone: "+1 555-2008", shift: "NIGHT" },
];

export const VEHICLES: Vehicle[] = [
  { id: "VH-11", plate: "RF-4821-T", kind: "TRUCK", capacityKg: 7500, status: "EN_ROUTE" },
  { id: "VH-12", plate: "RF-3377-T", kind: "TRUCK", capacityKg: 7500, status: "EN_ROUTE" },
  { id: "VH-14", plate: "RF-9012-V", kind: "VAN", capacityKg: 1800, status: "EN_ROUTE" },
  { id: "VH-15", plate: "RF-7745-V", kind: "VAN", capacityKg: 1800, status: "EN_ROUTE" },
  { id: "VH-16", plate: "RF-2108-V", kind: "VAN", capacityKg: 1800, status: "IDLE" },
  { id: "VH-17", plate: "RF-6630-T", kind: "TRUCK", capacityKg: 7500, status: "IDLE" },
  { id: "VH-18", plate: "RF-1294-V", kind: "VAN", capacityKg: 1800, status: "LOADING" },
  { id: "VH-19", plate: "RF-5561-V", kind: "VAN", capacityKg: 1800, status: "IDLE" },
];

/* ---------- seed batches (FEFO layers) ---------- */
export function seedBatches(): Batch[] {
  const rnd = mulberry32(20260214);
  const out: Batch[] = [];
  const push = (skuId: string, locId: string, qty: number, lifeFrac: number) => {
    const s = skuById(skuId)!;
    out.push({
      id: uid("LOT"),
      skuId, locId, qty: Math.max(1, Math.round(qty)),
      expiry: NOW + Math.max(2, Math.round(s.shelfLifeDays * lifeFrac)) * DAY,
      received: NOW - Math.round(rnd() * 20 + 2) * DAY,
    });
  };
  for (const s of SKUS) {
    // Central warehouse: two FEFO layers
    push(s.id, "CW-01", s.velocity * s.leadTimeDays * (1.6 + rnd() * 0.8), 0.55 + rnd() * 0.4);
    push(s.id, "CW-01", s.velocity * s.leadTimeDays * (0.7 + rnd() * 0.5), 0.2 + rnd() * 0.25);
    for (const rdc of ["RDC-N", "RDC-C", "RDC-S"]) {
      push(s.id, rdc, s.velocity * (3.4 + rnd() * 2.2), 0.4 + rnd() * 0.45);
      if (rnd() > 0.55) push(s.id, rdc, s.velocity * (1.2 + rnd()), 0.12 + rnd() * 0.1);
    }
    for (let i = 1; i <= 10; i++) {
      const sid = `S-${String(i).padStart(2, "0")}`;
      const storeVel = s.velocity / 10;
      push(s.id, sid, storeVel * (1.6 + rnd() * 2.6), 0.35 + rnd() * 0.5);
      if (rnd() > 0.7) push(s.id, sid, storeVel * (0.8 + rnd()), 0.1 + rnd() * 0.08);
    }
  }
  // engineered hotspots: short-dated dairy at RDC-N, one critical store stockout risk
  const milk = out.find((b) => b.skuId === "SKU-0201" && b.locId === "RDC-N");
  if (milk) { milk.qty = 210; milk.expiry = NOW + 5 * DAY; }
  // over-bought slow mover → deadstock exposure at the central hub
  const pasteLots = out.filter((b) => b.skuId === "SKU-0406" && b.locId === "CW-01");
  pasteLots.forEach((b, i) => { b.qty = i === 0 ? 1650 : 720; });
  return out;
}

/* ---------- historical sales (42 days, per store per sku) ---------- */
const histCache = new Map<string, number[]>();
export function histFor(storeId: string, skuId: string): number[] {
  const key = storeId + skuId;
  const hit = histCache.get(key);
  if (hit) return hit;
  const s = skuById(skuId)!;
  const idx = parseInt(storeId.split("-")[1], 10);
  const rnd = mulberry32(idx * 7919 + parseInt(skuId.slice(-2), 10) * 104729);
  const factor = 0.7 + ((idx * 37) % 70) / 100;
  const base = Math.max(0.4, (s.velocity / 10) * factor);
  const arr: number[] = [];
  for (let d = 41; d >= 0; d--) {
    const day = new Date(NOW - d * DAY);
    const dow = day.getDay();
    const wknd = dow === 5 || dow === 6 ? 1.38 : dow === 0 ? 1.12 : 1;
    const trend = 1 + (41 - d) * 0.0028;
    const promo = d >= 12 && d <= 16 && idx % 3 === 0 ? 1.55 : 1;
    arr.push(Math.max(0, Math.round(base * wknd * trend * promo * (0.62 + rnd() * 0.76))));
  }
  histCache.set(key, arr);
  return arr;
}

/* ---------- seed documents ---------- */
export function seedPOs(): PO[] {
  return [
    {
      id: "PO-2412", code: "PO-2412", vendorId: "V-03", status: "RECEIVED",
      lines: [
        { skuId: "SKU-0401", qty: 240, unitCost: 6.9, receivedQty: 240, rejectedQty: 4 },
        { skuId: "SKU-0403", qty: 600, unitCost: 0.98, receivedQty: 596, rejectedQty: 0 },
      ],
      createdAt: NOW - 12 * DAY, eta: NOW - 3 * DAY, channel: "EMAIL", grnCode: "GRN-8817",
    },
    {
      id: "PO-2414", code: "PO-2414", vendorId: "V-06", status: "RECEIVED",
      lines: [{ skuId: "SKU-0201", qty: 1600, unitCost: 0.92, receivedQty: 1600, rejectedQty: 12 }],
      createdAt: NOW - 6 * DAY, eta: NOW - 4 * DAY, channel: "WHATSAPP", grnCode: "GRN-8821",
    },
    {
      id: "PO-2417", code: "PO-2417", vendorId: "V-03", status: "IN_TRANSIT",
      lines: [
        { skuId: "SKU-0402", qty: 200, unitCost: 7.6 },
        { skuId: "SKU-0404", qty: 480, unitCost: 2.05 },
        { skuId: "SKU-0405", qty: 360, unitCost: 1.85 },
      ],
      createdAt: NOW - 5 * DAY, eta: NOW + 1 * DAY + 6 * 3_600_000, channel: "EMAIL",
    },
    {
      id: "PO-2418", code: "PO-2418", vendorId: "V-02", status: "IN_TRANSIT",
      lines: [
        { skuId: "SKU-0101", qty: 560, unitCost: 8.4 },
        { skuId: "SKU-0102", qty: 900, unitCost: 2.1 },
      ],
      createdAt: NOW - 3 * DAY, eta: NOW + 2 * DAY + 3 * 3_600_000, channel: "WHATSAPP",
    },
    {
      id: "PO-2419", code: "PO-2419", vendorId: "V-04", status: "SENT",
      lines: [
        { skuId: "SKU-0601", qty: 300, unitCost: 3.4 },
        { skuId: "SKU-0701", qty: 260, unitCost: 2.75 },
      ],
      createdAt: NOW - 1 * DAY, eta: NOW + 7 * DAY, channel: "EMAIL",
    },
  ];
}

const L = (skuId: string, qty: number) => ({ skuId, qty });
export function seedShipments(): Shipment[] {
  return [
    {
      id: "SHP-0917", code: "SHP-0917", kind: "TRANSFER", fromId: "CW-01", toId: "RDC-N",
      vehicleId: "VH-11", driverId: "D-1", status: "IN_TRANSIT", progress: 46,
      lines: [L("SKU-0201", 420), L("SKU-0202", 260), L("SKU-0103", 300)], value: 1284.6,
      createdAt: NOW - 9 * 3_600_000, eta: NOW + 2.5 * 3_600_000, ticksInStatus: 3,
    },
    {
      id: "SHP-0918", code: "SHP-0918", kind: "TRANSFER", fromId: "RDC-C", toId: "S-04",
      vehicleId: "VH-14", driverId: "D-2", status: "IN_TRANSIT", progress: 71,
      lines: [L("SKU-0101", 60), L("SKU-0301", 80), L("SKU-0403", 120)], value: 486.2,
      createdAt: NOW - 5 * 3_600_000, eta: NOW + 55 * 60_000, ticksInStatus: 5,
    },
    {
      id: "SHP-0919", code: "SHP-0919", kind: "TRANSFER", fromId: "RDC-S", toId: "S-09",
      vehicleId: "VH-15", driverId: "D-4", status: "DELIVERED", progress: 100,
      lines: [L("SKU-0602", 64), L("SKU-0702", 70)], value: 232.9,
      createdAt: NOW - 7 * 3_600_000, eta: NOW - 20 * 60_000, ticksInStatus: 2,
    },
    {
      id: "SHP-0920", code: "SHP-0920", kind: "TRANSFER", fromId: "RDC-N", toId: "S-02",
      vehicleId: "VH-18", driverId: "D-3", status: "PICKED", progress: 0,
      lines: [L("SKU-0102", 96), L("SKU-0104", 40)], value: 401.4,
      createdAt: NOW - 2 * 3_600_000, eta: NOW + 3.2 * 3_600_000, ticksInStatus: 1,
    },
    {
      id: "SHP-0921", code: "SHP-0921", kind: "TRANSFER", fromId: "CW-01", toId: "RDC-S",
      vehicleId: "VH-17", driverId: "D-7", status: "PLACED", progress: 0,
      lines: [L("SKU-0401", 160), L("SKU-0405", 240), L("SKU-0403", 400)], value: 2068.8,
      createdAt: NOW - 40 * 60_000, eta: NOW + 5.5 * 3_600_000, ticksInStatus: 1,
    },
    {
      id: "SHP-0922", code: "SHP-0922", kind: "TRANSFER", fromId: "RDC-C", toId: "S-06",
      vehicleId: "VH-12", driverId: "D-5", status: "IN_TRANSIT", progress: 22,
      lines: [L("SKU-0501", 48), L("SKU-0502", 60), L("SKU-0302", 150)], value: 421.5,
      createdAt: NOW - 3 * 3_600_000, eta: NOW + 1.8 * 3_600_000, ticksInStatus: 2,
    },
    {
      id: "SHP-0913", code: "SHP-0913", kind: "TRANSFER", fromId: "RDC-N", toId: "S-01",
      vehicleId: "VH-16", driverId: "D-6", status: "VERIFIED", progress: 100,
      lines: [L("SKU-0201", 130), L("SKU-0203", 90)], value: 346.4,
      createdAt: NOW - 26 * 3_600_000, eta: NOW - 21 * 3_600_000, ticksInStatus: 8,
    },
  ];
}

export function seedActivity(): Activity[] {
  const m = 60_000;
  const a = (mins: number, kind: Activity["kind"], msg: string): Activity => ({
    id: uid("EV"), ts: NOW - mins * m, kind, msg,
  });
  return [
    a(1, "ship", "SHP-0918 passed midpoint checkpoint — Midlands RDC → S-04"),
    a(4, "pos", "POS sync · S-04 sold 6 × Cola Classic 330ml ×24"),
    a(9, "alert", "FEFO risk · Whole Milk 1L lot at RDC-N expires in 5 days"),
    a(14, "po", "PO-2418 dispatched by AquaPure Beverages — ETA updated"),
    a(22, "scan", "Scan · 40 × Sunflower Oil 1L picked at CW-01 (wave 12)"),
    a(31, "ship", "SHP-0919 delivered at Southbay Retail Park — awaiting store verification"),
    a(48, "sys", "Cycle count at RDC-C completed · variance 0.4%"),
    a(75, "po", "GRN-8821 booked · LactoFresh Dairy 1,600 ea received (12 rejected)"),
  ];
}
