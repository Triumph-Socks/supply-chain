import { create } from "zustand";
import type {
  Activity, ActivityKind, Batch, PO, POLine, QueuedScan, ScanMode, Shipment,
  Suggestion, Toast, Vehicle, Vendor, ViewId,
} from "./types";
import {
  DRIVERS, LOCATIONS, SKUS, VENDORS, VEHICLES, locById, seedActivity, seedBatches,
  seedPOs, seedShipments, skuById, uid, vendorForCategory,
} from "./data";
import { DAY } from "./format";
import { drainScans, pendingScans, queueScan } from "./db";

/* ---------------- pure stock helpers ---------------- */

export const onHand = (batches: Batch[], locId: string, skuId?: string) =>
  batches.reduce((a, b) => (b.locId === locId && (!skuId || b.skuId === skuId) ? a + b.qty : a), 0);

export const networkOnHand = (batches: Batch[], skuId: string) =>
  batches.reduce((a, b) => (b.skuId === skuId ? a + b.qty : a), 0);

export const ropFor = (skuId: string, locType: "CW" | "RDC" | "STORE") => {
  const sku = skuById(skuId)!;
  if (locType === "STORE") return Math.ceil((sku.velocity / 10) * 3 + sku.safety / 2.5);
  if (locType === "RDC") return Math.ceil(sku.velocity * 1.9 + sku.safety);
  return Math.ceil(sku.velocity * sku.leadTimeDays * 0.85 + sku.safety * 2);
};

export type StockStatus = "OK" | "LOW" | "CRITICAL" | "OVER";
export const stockStatus = (oh: number, rop: number): StockStatus =>
  oh <= rop * 0.4 ? "CRITICAL" : oh < rop ? "LOW" : oh > rop * 4.2 ? "OVER" : "OK";

const consumeFEFO = (batches: Batch[], locId: string, skuId: string, qty: number) => {
  let remaining = qty;
  const order = batches
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b.locId === locId && b.skuId === skuId && b.qty > 0)
    .sort((x, y) => x.b.expiry - y.b.expiry);
  const next = [...batches];
  for (const { b, i } of order) {
    if (remaining <= 0) break;
    const take = Math.min(b.qty, remaining);
    next[i] = { ...b, qty: b.qty - take };
    remaining -= take;
  }
  return { next: next.filter((b) => b.qty > 0), short: Math.round(remaining) };
};

const addStock = (batches: Batch[], locId: string, skuId: string, qty: number, expiry: number): Batch[] => [
  ...batches,
  { id: uid("LOT"), skuId, locId, qty, expiry, received: Date.now() },
];

const routeHours = (fromId: string, toId: string) => {
  const a = locById(fromId); const b = locById(toId);
  if (!a || !b) return 2;
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  return Math.max(0.7, d / 150);
};

const lineValue = (lines: { skuId: string; qty: number }[]) =>
  lines.reduce((a, l) => a + l.qty * (skuById(l.skuId)?.unitCost ?? 0), 0);

/* ---------------- engine module state ---------------- */
const cooldown = new Map<string, number>();
let poSeq = 2420;
let shipSeq = 923;

/* ---------------- store ---------------- */

export interface FlowState {
  view: ViewId;
  scannerOpen: boolean;
  online: boolean;
  queuedCount: number;
  autoPO: boolean;
  poDraft: { vendorId?: string; lines: POLine[] } | null;
  procTab: "pos" | "wizard" | "vendors";
  focusLoc: string | null;

  batches: Batch[];
  pos: PO[];
  shipments: Shipment[];
  vehicles: Vehicle[];
  vendors: Vendor[];
  activity: Activity[];
  liveSales: { id: string; ts: number; storeId: string; skuId: string; qty: number; value: number }[];
  suggestions: Suggestion[];
  fill: { lines: number; filled: number };
  salesToday: number;
  kpiHist: number[];
  toasts: Toast[];

  setView: (v: ViewId) => void;
  setProcTab: (t: FlowState["procTab"]) => void;
  setFocusLoc: (id: string | null) => void;
  openScanner: (open: boolean) => void;
  setOnline: (on: boolean) => void;
  setAutoPO: (on: boolean) => void;
  setPoDraft: (d: FlowState["poDraft"]) => void;
  toast: (kind: Toast["kind"], msg: string) => void;
  dismissToast: (id: string) => void;
  log: (kind: ActivityKind, msg: string) => void;

  applyScan: (a: { mode: ScanMode; skuId: string; locId: string; qty: number }) => void;
  flushQueue: () => Promise<void>;
  createTransfer: (a: { fromId: string; toId: string; skuId: string; qty: number }) => boolean;
  verifyShipment: (id: string) => void;
  createPO: (vendorId: string, lines: POLine[], channel: PO["channel"]) => string;
  receivePO: (poId: string, receipts: { skuId: string; received: number; rejected: number }[]) => string;
  acceptSuggestion: (id: string) => void;
  dismissSuggestion: (id: string) => void;
  tick: () => void;
}

const logEntry = (kind: ActivityKind, msg: string): Activity => ({ id: uid("EV"), ts: Date.now(), kind, msg });

export const useFlow = create<FlowState>()((set, get) => ({
  view: "dashboard",
  scannerOpen: false,
  online: true,
  queuedCount: 0,
  autoPO: true,
  poDraft: null,
  procTab: "pos",
  focusLoc: null,

  batches: seedBatches(),
  pos: seedPOs(),
  shipments: seedShipments(),
  vehicles: VEHICLES.map((v) => ({ ...v })),
  vendors: VENDORS.map((v) => ({ ...v })),
  activity: seedActivity(),
  liveSales: [],
  suggestions: [
    { id: uid("SG"), locId: "S-04", skuId: "SKU-0101", need: 42, kind: "TRANSFER", sourceId: "RDC-C", ts: Date.now() - 480_000 },
    { id: uid("SG"), locId: "RDC-S", skuId: "SKU-0405", need: 180, kind: "PO", sourceId: "V-01", ts: Date.now() - 900_000 },
  ],
  fill: { lines: 1244, filled: 1197 },
  salesToday: 18_432,
  kpiHist: Array.from({ length: 36 }, (_, i) => 95.4 + Math.sin(i / 4.2) * 0.8 + (i % 5) * 0.12),
  toasts: [],

  setView: (v) => set({ view: v }),
  setProcTab: (t) => set({ procTab: t }),
  setFocusLoc: (id) => set({ focusLoc: id }),
  openScanner: (open) => set({ scannerOpen: open }),
  setAutoPO: (on) => {
    set({ autoPO: on });
    get().log("sys", `Auto-PO engine ${on ? "armed — reorder points will raise purchase orders" : "disarmed — suggestions will queue for review"}`);
  },
  setPoDraft: (d) => set({ poDraft: d }),

  setOnline: async (on) => {
    set({ online: on });
    if (on) {
      const pending = await pendingScans();
      get().log("sync", `Link restored · SSE channel re-established${pending ? ` · ${pending} scans awaiting sync` : ""}`);
      if (pending) get().toast("info", `Back online — ${pending} offline scan${pending > 1 ? "s" : ""} ready to sync`);
      else get().toast("success", "Back online · live telemetry resumed");
    } else {
      get().log("sync", "Link lost · offline mode armed — scans will queue locally (IndexedDB)");
      get().toast("warn", "Offline mode · scans will queue on this device");
    }
  },

  toast: (kind, msg) => {
    const t = { id: uid("T"), kind, msg };
    set((s) => ({ toasts: [...s.toasts, t].slice(-4) }));
    setTimeout(() => get().dismissToast(t.id), 4600);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  log: (kind, msg) => set((s) => ({ activity: [logEntry(kind, msg), ...s.activity].slice(0, 60) })),

  /* ---------- scanning ---------- */
  applyScan: ({ mode, skuId, locId, qty }) => {
    const s = get();
    const sku = skuById(skuId)!;
    const loc = locById(locId);
    const label = `${qty} × ${sku.name} @ ${loc?.short ?? locId}`;
    if (!s.online) {
      const scan: QueuedScan = { ts: Date.now(), mode, skuId, locId, qty };
      queueScan(scan).then((n) => set({ queuedCount: n }));
      get().log("scan", `Offline scan queued · ${mode} · ${label}`);
      get().toast("warn", `Queued offline — will sync on reconnect`);
      return;
    }
    if (mode === "RECEIVE") {
      set((st) => ({ batches: addStock(st.batches, locId, skuId, qty, Date.now() + sku.shelfLifeDays * 0.85 * DAY) }));
    } else if (mode === "PICK" || mode === "DISPATCH") {
      set((st) => {
        const r = consumeFEFO(st.batches, locId, skuId, qty);
        return { batches: r.next };
      });
    }
    get().log("scan", `Scan · ${mode} · ${label}`);
    get().toast("success", `${mode === "RECEIVE" ? "Received" : mode === "PACK" ? "Packed" : mode === "PICK" ? "Picked (FEFO)" : "Dispatched"} · ${label}`);
  },

  flushQueue: async () => {
    const drained = await drainScans();
    if (!drained.length) {
      get().toast("info", "Nothing to sync — offline queue is empty");
      return;
    }
    set({ online: true, queuedCount: 0 });
    for (const q of drained) {
      get().applyScan({ mode: q.mode as ScanMode, skuId: q.skuId, locId: q.locId, qty: q.qty });
    }
    get().log("sync", `Offline queue synced · ${drained.length} scan${drained.length > 1 ? "s" : ""} written to ledger`);
    get().toast("success", `Synced ${drained.length} offline scan${drained.length > 1 ? "s" : ""} to the ledger`);
  },

  /* ---------- transfers ---------- */
  createTransfer: ({ fromId, toId, skuId, qty }) => {
    const s = get();
    const avail = onHand(s.batches, fromId, skuId);
    if (qty <= 0) { get().toast("error", "Quantity must be greater than zero"); return false; }
    if (avail < qty) {
      get().toast("error", `Insufficient stock at ${locById(fromId)?.short} — only ${avail} on hand`);
      return false;
    }
    const vehicle = s.vehicles.find((v) => v.status === "IDLE") ?? s.vehicles.find((v) => v.status === "LOADING");
    const driver = DRIVERS[Math.floor(Math.random() * DRIVERS.length)];
    const sh: Shipment = {
      id: uid("SHP"), code: `SHP-0${shipSeq++}`, kind: "TRANSFER", fromId, toId,
      vehicleId: vehicle?.id ?? "VH-16", driverId: driver.id, status: "PLACED", progress: 0,
      lines: [{ skuId, qty }], value: lineValue([{ skuId, qty }]),
      createdAt: Date.now(), eta: Date.now() + routeHours(fromId, toId) * 3_600_000, ticksInStatus: 0,
    };
    set((st) => ({
      shipments: [sh, ...st.shipments],
      vehicles: st.vehicles.map((v) => (v.id === sh.vehicleId ? { ...v, status: "LOADING" } : v)),
    }));
    get().log("ship", `Transfer order ${sh.code} raised · ${locById(fromId)?.short} → ${locById(toId)?.short} · ${qty} × ${skuById(skuId)?.name}`);
    get().toast("success", `${sh.code} created — picking queue at ${locById(fromId)?.short}`);
    return true;
  },

  verifyShipment: (id) => {
    const s = get();
    const sh = s.shipments.find((x) => x.id === id);
    if (!sh || sh.status !== "DELIVERED") return;
    let batches = s.batches;
    for (const line of sh.lines) {
      const sku = skuById(line.skuId)!;
      batches = addStock(batches, sh.toId, line.skuId, line.qty, Date.now() + sku.shelfLifeDays * 0.7 * DAY);
    }
    const miss = Math.random() < 0.12 ? 1 : 0;
    set((st) => ({
      batches,
      shipments: st.shipments.map((x) => (x.id === id ? { ...x, status: "VERIFIED", progress: 100 } : x)),
      vehicles: st.vehicles.map((v) => (v.id === sh.vehicleId ? { ...v, status: "IDLE" } : v)),
      fill: { lines: st.fill.lines + sh.lines.length, filled: st.fill.filled + sh.lines.length - miss },
    }));
    get().log("ship", `${sh.code} verified at ${locById(sh.toId)?.short} — ${sh.lines.length} lines booked into store stock`);
    get().toast("success", `${sh.code} verified · stock now live at ${locById(sh.toId)?.short}`);
  },

  /* ---------- procurement ---------- */
  createPO: (vendorId, lines, channel) => {
    const vendor = get().vendors.find((v) => v.id === vendorId)!;
    const code = `PO-${poSeq++}`;
    const po: PO = {
      id: code, code, vendorId, status: "SENT", lines, createdAt: Date.now(),
      eta: Date.now() + vendor.leadTimeDays * DAY, channel,
    };
    set((st) => ({
      pos: [po, ...st.pos],
      poDraft: null,
      suggestions: st.suggestions.filter(
        (sg) => !(sg.kind === "PO" && lines.some((l) => l.skuId === sg.skuId)),
      ),
    }));
    get().log("po", `${code} sent to ${vendor.name} via ${channel === "EMAIL" ? "Email" : "WhatsApp"} · ${lines.length} lines · ETA ${vendor.leadTimeDays}d`);
    get().toast("success", `${code} approved & transmitted to ${vendor.name}`);
    return code;
  },

  receivePO: (poId, receipts) => {
    const s = get();
    const po = s.pos.find((p) => p.id === poId);
    if (!po) return "";
    const grnCode = `GRN-${8820 + Math.floor(Math.random() * 90)}`;
    let batches = s.batches;
    for (const r of receipts) {
      const sku = skuById(r.skuId)!;
      const good = Math.max(0, r.received - r.rejected);
      if (good > 0) batches = addStock(batches, "CW-01", r.skuId, good, Date.now() + sku.shelfLifeDays * 0.9 * DAY);
    }
    const onTimeHit = Date.now() <= po.eta + 12 * 3_600_000;
    const totalRecv = receipts.reduce((a, r) => a + r.received, 0);
    const totalRej = receipts.reduce((a, r) => a + r.rejected, 0);
    set((st) => ({
      batches,
      pos: st.pos.map((p) =>
        p.id === poId
          ? {
              ...p, status: "RECEIVED", grnCode,
              lines: p.lines.map((l) => {
                const r = receipts.find((x) => x.skuId === l.skuId);
                return r ? { ...l, receivedQty: r.received, rejectedQty: r.rejected } : l;
              }),
            }
          : p,
      ),
      vendors: st.vendors.map((v) =>
        v.id === po.vendorId
          ? {
              ...v,
              orders: v.orders + 1,
              onTimeRate: Math.min(99.6, Math.max(80, v.onTimeRate + (onTimeHit ? 0.15 : -0.5))),
              defectRate: Math.max(0.1, (v.defectRate * 3 + (totalRecv ? (totalRej / totalRecv) * 100 : 0)) / 4),
            }
          : v,
      ),
    }));
    get().log("po", `${grnCode} booked against ${po.code} · ${totalRecv} ea received, ${totalRej} rejected at QC`);
    get().toast("success", `${grnCode} generated · goods booked into CW-01`);
    return grnCode;
  },

  acceptSuggestion: (id) => {
    const s = get();
    const sg = s.suggestions.find((x) => x.id === id);
    if (!sg) return;
    if (sg.kind === "TRANSFER") {
      const avail = onHand(s.batches, sg.sourceId, sg.skuId);
      const qty = Math.min(sg.need, avail);
      if (qty <= 0) {
        get().toast("error", `${locById(sg.sourceId)?.short} has no stock to cover this transfer`);
        return;
      }
      const ok = get().createTransfer({ fromId: sg.sourceId, toId: sg.locId, skuId: sg.skuId, qty });
      if (ok) set((st) => ({ suggestions: st.suggestions.filter((x) => x.id !== id) }));
    } else {
      const sku = skuById(sg.skuId)!;
      const qty = Math.max(sku.moq, Math.ceil(sg.need / sku.moq) * sku.moq);
      set((st) => ({
        poDraft: {
          vendorId: sg.sourceId,
          lines: [{ skuId: sg.skuId, qty, unitCost: sku.unitCost }],
        },
        view: "procurement",
        procTab: "wizard",
        suggestions: st.suggestions.filter((x) => x.id !== id),
      }));
      get().toast("info", `Wizard pre-filled — ${qty} × ${sku.name} from ${get().vendors.find((v) => v.id === sg.sourceId)?.name ?? "vendor"}`);
    }
  },
  dismissSuggestion: (id) => set((st) => ({ suggestions: st.suggestions.filter((x) => x.id !== id) })),

  /* ---------------- LIVE ENGINE TICK ---------------- */
  tick: () => {
    const s = get();
    const now = Date.now();
    let { batches, fill, salesToday, suggestions, kpiHist } = s;
    let shipments = s.shipments.map((x) => ({ ...x }));
    let pos = [...s.pos];
    const vehicles = s.vehicles.map((v) => ({ ...v }));
    const logs: Activity[] = [];
    const sales = [...s.liveSales];
    const pushLog = (kind: ActivityKind, msg: string) => logs.push(logEntry(kind, msg));

    /* shipments pipeline */
    for (const sh of shipments) {
      sh.ticksInStatus += 1;
      if (sh.status === "PLACED" && sh.ticksInStatus >= 2) {
        sh.status = "PICKED"; sh.ticksInStatus = 0;
        for (const line of sh.lines) {
          const r = consumeFEFO(batches, sh.fromId, line.skuId, line.qty);
          batches = r.next;
        }
        const v = vehicles.find((x) => x.id === sh.vehicleId);
        if (v) v.status = "LOADING";
        pushLog("ship", `${sh.code} picked at ${locById(sh.fromId)?.short} — FEFO lots released to staging`);
      } else if (sh.status === "PICKED" && sh.ticksInStatus >= 2) {
        sh.status = "IN_TRANSIT"; sh.ticksInStatus = 0; sh.progress = 5;
        const v = vehicles.find((x) => x.id === sh.vehicleId);
        if (v) v.status = "EN_ROUTE";
        const d = DRIVERS.find((x) => x.id === sh.driverId);
        pushLog("ship", `${sh.code} departed ${locById(sh.fromId)?.short} → ${locById(sh.toId)?.short} · ${v?.plate ?? "—"} · ${d?.name ?? ""}`);
      } else if (sh.status === "IN_TRANSIT") {
        sh.progress = Math.min(100, sh.progress + 6 + Math.random() * 9);
        if (sh.progress >= 100) {
          sh.status = "DELIVERED"; sh.ticksInStatus = 0;
          pushLog("ship", `${sh.code} arrived at ${locById(sh.toId)?.short} — dock check-in complete, awaiting verification`);
        }
      } else if (sh.status === "DELIVERED" && sh.ticksInStatus >= 5) {
        for (const line of sh.lines) {
          const sku = skuById(line.skuId)!;
          batches = addStock(batches, sh.toId, line.skuId, line.qty, now + sku.shelfLifeDays * 0.7 * DAY);
        }
        const miss = Math.random() < 0.1 ? 1 : 0;
        fill = { lines: fill.lines + sh.lines.length, filled: fill.filled + sh.lines.length - miss };
        sh.status = "VERIFIED";
        const v = vehicles.find((x) => x.id === sh.vehicleId);
        if (v) v.status = "IDLE";
        pushLog("ship", `${sh.code} verified at ${locById(sh.toId)?.short} — receipt confirmed on handheld`);
      }
    }
    shipments = shipments.filter((sh) => !(sh.status === "VERIFIED" && now - sh.eta > 3_600_000));

    /* POS sales stream */
    const nSales = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < nSales; i++) {
      const store = LOCATIONS.filter((l) => l.type === "STORE")[Math.floor(Math.random() * 10)];
      const sku = SKUS[Math.floor(Math.random() * SKUS.length)];
      const qty = Math.max(1, Math.round((sku.velocity / 10) * (0.4 + Math.random() * 1.4)));
      const r = consumeFEFO(batches, store.id, sku.id, qty);
      batches = r.next;
      const sold = qty - r.short;
      if (sold > 0) {
        salesToday += sold * sku.price;
        sales.unshift({ id: uid("SL"), ts: now, storeId: store.id, skuId: sku.id, qty: sold, value: sold * sku.price });
        if (Math.random() > 0.55) pushLog("pos", `POS sync · ${store.short} sold ${sold} × ${sku.name}`);
      }
      const oh = onHand(batches, store.id, sku.id);
      const rop = ropFor(sku.id, "STORE");
      if (oh < rop) {
        const key = store.id + sku.id;
        if (!cooldown.has(key) || now - cooldown.get(key)! > 100_000) {
          cooldown.set(key, now);
          if (!suggestions.some((x) => x.locId === store.id && x.skuId === sku.id)) {
            suggestions = [
              { id: uid("SG"), locId: store.id, skuId: sku.id, need: Math.ceil(rop * 2.2 - oh), kind: "TRANSFER" as const, sourceId: store.rdcId ?? "RDC-C", ts: now },
              ...suggestions,
            ].slice(0, 8);
            pushLog("alert", `Reorder point hit · ${store.short} · ${sku.name} at ${oh}/${rop} units`);
          }
        }
      }
    }

    /* RDC sweep → auto-PO engine (every 3rd tick) */
    if (now % 3 < 2 && get().autoPO) {
      for (const rdc of LOCATIONS.filter((l) => l.type === "RDC")) {
        for (const sku of SKUS) {
          const oh = onHand(batches, rdc.id, sku.id);
          const rop = ropFor(sku.id, "RDC");
          if (oh >= rop) continue;
          const key = rdc.id + sku.id + "PO";
          if (cooldown.has(key) && now - cooldown.get(key)! < 300_000) continue;
          const openPO = pos.some((p) => (p.status === "SENT" || p.status === "IN_TRANSIT") && p.lines.some((l) => l.skuId === sku.id));
          if (openPO) continue;
          cooldown.set(key, now);
          const vendor = vendorForCategory(sku.category);
          const qty = Math.max(sku.moq, Math.ceil((rop * 2.4 - oh) / sku.moq) * sku.moq);
          const code = `PO-${poSeq++}`;
          pos = [{
            id: code, code, vendorId: vendor.id, status: "SENT",
            lines: [{ skuId: sku.id, qty, unitCost: sku.unitCost }],
            createdAt: now, eta: now + vendor.leadTimeDays * DAY, channel: vendor.leadTimeDays <= 4 ? "WHATSAPP" : "EMAIL",
          }, ...pos];
          suggestions = suggestions.filter((x) => !(x.locId === rdc.id && x.skuId === sku.id && x.kind === "PO"));
          pushLog("po", `Auto-PO ${code} raised → ${vendor.name} · ${qty} × ${sku.name} (${rdc.short} below ROP)`);
          break; // one auto-PO per tick keeps the feed readable
        }
      }
    }

    /* supplier dispatch simulation */
    pos = pos.map((p) => {
      if (p.status === "SENT" && Math.random() < 0.05) {
        pushLog("po", `${p.code} dispatched by ${get().vendors.find((v) => v.id === p.vendorId)?.name} — inbound to CW-01`);
        return { ...p, status: "IN_TRANSIT" as const };
      }
      if (p.status === "IN_TRANSIT" && now > p.eta) {
        const key = p.id + "DUE";
        if (!cooldown.has(key)) {
          cooldown.set(key, now);
          pushLog("alert", `${p.code} at dock — GRN verification pending at CW-01`);
        }
      }
      return p;
    });

    /* FEFO expiry watch */
    if (Math.random() < 0.1) {
      const risky = batches.find((b) => {
        const d = (b.expiry - now) / DAY;
        return d > 0 && d < 6 && b.qty > 20;
      });
      if (risky) {
        const key = "FEFO" + risky.id;
        if (!cooldown.has(key)) {
          cooldown.set(key, now);
          pushLog("alert", `FEFO watch · ${skuById(risky.skuId)?.name} lot at ${locById(risky.locId)?.short} expires in ${Math.ceil((risky.expiry - now) / DAY)}d — prioritize dispatch`);
        }
      }
    }

    kpiHist = [...kpiHist, (fill.filled / fill.lines) * 100].slice(-48);

    if (Math.random() < 0.05) {
      const msgs = [
        "Telemetry heartbeat · 14 nodes reporting · latency 42ms",
        "Replenishment solver re-ran · 3 transfer proposals refreshed",
        "Cold-chain sensor OK · RDC-N chiller 2 at 3.4°C",
        "EDI batch 118 acknowledged by carrier portal",
      ];
      pushLog("sys", msgs[Math.floor(Math.random() * msgs.length)]);
    }

    set({
      batches, shipments, pos, vehicles,
      activity: [...logs, ...s.activity].slice(0, 60),
      liveSales: sales.slice(0, 24),
      suggestions, fill, salesToday, kpiHist,
    });
  },
}));

/* ---------------- derived KPIs ---------------- */
export const computeKpis = (s: FlowState) => {
  const invValue = s.batches.reduce((a, b) => a + b.qty * (skuById(b.skuId)?.unitCost ?? 0), 0);
  const cogsDaily = SKUS.reduce((a, k) => a + k.velocity * k.unitCost, 0);
  const turnover = invValue > 0 ? (cogsDaily * 365) / invValue : 0;
  const fillRate = (s.fill.filled / s.fill.lines) * 100;
  const ltVar = s.vendors.reduce((a, v) => a + v.ltVariance * v.orders, 0) / s.vendors.reduce((a, v) => a + v.orders, 0);
  const deadstock = s.batches.reduce((a, b) => {
    const sku = skuById(b.skuId)!;
    return sku.velocity < 4 ? a + b.qty * sku.unitCost : a;
  }, 0);
  const deadSkus = new Set(
    s.batches.filter((b) => (skuById(b.skuId)?.velocity ?? 9) < 4).map((b) => b.skuId),
  ).size;
  const carrying = invValue * 0.024;
  const gitShip = s.shipments
    .filter((sh) => sh.status === "PICKED" || sh.status === "IN_TRANSIT" || sh.status === "DELIVERED")
    .reduce((a, sh) => a + sh.value, 0);
  const gitPO = s.pos.filter((p) => p.status === "IN_TRANSIT").reduce(
    (a, p) => a + p.lines.reduce((x, l) => x + l.qty * l.unitCost, 0), 0,
  );
  return { invValue, turnover, fillRate, ltVar, deadstock, deadSkus, carrying, git: gitShip + gitPO, gitShip, gitPO };
};
