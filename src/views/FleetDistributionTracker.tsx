import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, CalendarClock, CheckCheck, MapPin, Phone, Plus, Truck } from "lucide-react";
import { DRIVERS, LOCATIONS, SKUS, locById, skuById } from "../lib/data";
import { onHand, useFlow } from "../lib/store";
import { cls, fm, inTime, num, timeAgo } from "../lib/format";
import type { ShipStatus, Shipment } from "../lib/types";
import { Badge, Bar, Btn, Card, EmptyBox, Modal, SectionHead, StatusPill } from "../components/ui";
import { NetworkMap } from "../components/NetworkMap";

const STATUSES: ("ALL" | ShipStatus)[] = ["ALL", "PLACED", "PICKED", "IN_TRANSIT", "DELIVERED", "VERIFIED"];

export function FleetDistributionTracker() {
  const shipments = useFlow((s) => s.shipments);
  const vehicles = useFlow((s) => s.vehicles);
  const verifyShipment = useFlow((s) => s.verifyShipment);
  const createTransfer = useFlow((s) => s.createTransfer);
  const batches = useFlow((s) => s.batches);

  const [filter, setFilter] = useState<(typeof STATUSES)[number]>("ALL");
  const [selId, setSelId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const list = useMemo(
    () => shipments.filter((s) => filter === "ALL" || s.status === filter),
    [shipments, filter],
  );
  const sel = shipments.find((s) => s.id === selId) ?? null;
  const active = shipments.filter((s) => s.status !== "VERIFIED");

  return (
    <div className="space-y-3.5 max-w-[1500px] mx-auto">
      {/* status rail */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUSES.map((st) => {
          const n = st === "ALL" ? shipments.length : shipments.filter((s) => s.status === st).length;
          return (
            <button
              key={st}
              onClick={() => setFilter(st)}
              className={cls(
                "h-8 px-3 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-all",
                filter === st ? "border-brand/60 bg-brand/10 text-brand" : "hairline text-mist hover:text-fog hover:bg-raise/40",
              )}
            >
              {st === "ALL" ? "All shipments" : st.replace("_", " ")}
              <span className="num text-[10.5px] px-1.5 py-0.5 rounded-full bg-raise text-fog">{n}</span>
            </button>
          );
        })}
        <Btn variant="primary" className="ml-auto" onClick={() => setModalOpen(true)}>
          <Plus size={14} /> New transfer order
        </Btn>
      </div>

      <div className="grid xl:grid-cols-12 gap-3.5">
        {/* shipment list */}
        <Card className="xl:col-span-4 overflow-hidden flex flex-col">
          <SectionHead title="Shipments" sub={`${list.length} shown · tap to trace on the route map`} />
          <div className="flex-1 overflow-y-auto max-h-[640px] p-2.5 space-y-2">
            {list.length === 0 && <EmptyBox msg="No shipments in this stage right now." />}
            {list.map((sh) => {
              const from = locById(sh.fromId);
              const to = locById(sh.toId);
              const veh = vehicles.find((v) => v.id === sh.vehicleId);
              const drv = DRIVERS.find((d) => d.id === sh.driverId);
              const isSel = selId === sh.id;
              return (
                <motion.button
                  layout
                  key={sh.id}
                  onClick={() => setSelId(isSel ? null : sh.id)}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cls(
                    "w-full text-left rounded-lg border p-3 transition-all cursor-pointer",
                    isSel ? "border-brand/60 bg-brand/5" : "hairline bg-abyss/40 hover:border-line2",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="num text-[12px] font-bold">{sh.code}</span>
                    <Badge tone={sh.kind === "TRANSFER" ? "blue" : "amber"}>{sh.kind === "TRANSFER" ? "TRANSFER" : "PO INBOUND"}</Badge>
                    <span className="ml-auto"><StatusPill status={sh.status} /></span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-2 text-[11.5px]">
                    <MapPin size={11} className="text-dim" />
                    <span className="font-semibold">{from?.short}</span>
                    <ArrowRight size={11} className="text-dim" />
                    <span className="font-semibold">{to?.short ?? "CW-01"}</span>
                    <span className="text-dim truncate">· {to?.name}</span>
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[10.5px] text-dim num">
                    <span>{veh?.plate} · {drv?.name}</span>
                    <span>{sh.lines.length} SKUs · {fm(sh.value)}</span>
                  </div>
                  {sh.status === "IN_TRANSIT" && (
                    <div className="mt-2 flex items-center gap-2">
                      <Bar value={sh.progress} tone="bg-brand" className="flex-1" />
                      <span className="num text-[10px] text-brand font-bold">{Math.round(sh.progress)}%</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between mt-2">
                    <span className="text-[10px] text-dim num">ETA {inTime(sh.eta)} · created {timeAgo(sh.createdAt)}</span>
                    {sh.status === "DELIVERED" && (
                      <Btn size="sm" variant="live" onClick={(e) => { e.stopPropagation(); verifyShipment(sh.id); }}>
                        <CheckCheck size={12} /> Verify at store
                      </Btn>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        </Card>

        {/* map + fleet */}
        <div className="xl:col-span-8 space-y-3.5">
          <Card>
            <SectionHead
              title="Route Optimisation View"
              sub={sel ? `Tracing ${sel.code} · ${locById(sel.fromId)?.short} → ${locById(sel.toId)?.short}` : "Live freight positions · dashed amber lanes carry active loads"}
              right={
                sel && (
                  <Badge tone="amber">
                    <Truck size={11} /> {sel.code} · {Math.round(sel.progress)}%
                  </Badge>
                )
              }
            />
            <div className="p-2">
              <NetworkMap height={360} selected={sel?.toId ?? null} />
            </div>
            {/* consolidation hint */}
            <div className="mx-3 mb-3 rounded-lg border border-info/30 bg-info/6 px-3 py-2 flex items-center gap-2 text-[11.5px] text-info">
              <CalendarClock size={13} className="shrink-0" />
              <span>
                <b>Solver hint:</b> {active.length >= 2
                  ? `Consolidating the ${locById(active[0].toId)?.short} and ${locById(active[1].toId)?.short} runs would reclaim ~${num(8 + active.length * 3)} km and ${(12 + active.length * 2)}% van capacity on the ${locById(active[0].fromId)?.short} lane.`
                  : "Low active volume — next consolidation window opens with the evening wave."}
              </span>
            </div>
          </Card>

          <div className="grid md:grid-cols-2 gap-3.5">
            <Card>
              <SectionHead title="Fleet Load" sub={`${vehicles.filter((v) => v.status === "EN_ROUTE").length} of ${vehicles.length} vehicles en route`} />
              <div className="p-3 space-y-2.5 max-h-[260px] overflow-y-auto">
                {vehicles.map((v) => {
                  const load = v.status === "EN_ROUTE" ? 42 + ((v.capacityKg + v.plate.charCodeAt(3)) % 46) : v.status === "LOADING" ? 24 : 0;
                  return (
                    <div key={v.id} className="border hairline rounded-lg p-2.5 bg-abyss/40">
                      <div className="flex items-center gap-2">
                        <Truck size={13} className={v.status === "EN_ROUTE" ? "text-brand" : "text-dim"} />
                        <span className="num text-[11.5px] font-bold">{v.plate}</span>
                        <Badge tone={v.kind === "TRUCK" ? "blue" : "slate"}>{v.kind}</Badge>
                        <span className={cls("ml-auto text-[10px] font-bold uppercase tracking-wider", v.status === "EN_ROUTE" ? "text-brand" : v.status === "LOADING" ? "text-info" : "text-dim")}>
                          {v.status.replace("_", " ")}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <Bar value={load} tone={v.status === "EN_ROUTE" ? "bg-brand" : "bg-info"} className="flex-1" />
                        <span className="num text-[10px] text-dim w-[74px] text-right">{num((v.capacityKg * load) / 100)} / {num(v.capacityKg)} kg</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card>
              <SectionHead title="Delivery Schedule" sub="Next arrivals across the network" />
              <div className="p-3 space-y-1.5 max-h-[260px] overflow-y-auto">
                {[...active].sort((a, b) => a.eta - b.eta).slice(0, 8).map((sh) => (
                  <button key={sh.id} onClick={() => setSelId(sh.id)} className="w-full flex items-center gap-2.5 border hairline rounded-lg px-2.5 py-2 bg-abyss/40 hover:border-line2 cursor-pointer text-left">
                    <span className="num text-[11px] font-bold text-brand w-[62px]">{new Date(sh.eta).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="num text-[11px] text-mist w-[68px]">{sh.code}</span>
                    <span className="text-[11px] truncate flex-1 text-fog/80">→ {locById(sh.toId)?.name}</span>
                    <span className="text-[9.5px] text-dim num shrink-0">{inTime(sh.eta)}</span>
                    <StatusPill status={sh.status} />
                  </button>
                ))}
                {active.length === 0 && <p className="text-[11px] text-dim px-2 py-3">All scheduled deliveries completed.</p>}
              </div>
            </Card>
          </div>
        </div>
      </div>

      <TransferModal open={modalOpen} onClose={() => setModalOpen(false)} createTransfer={createTransfer} batches={batches} />
    </div>
  );
}

function TransferModal({ open, onClose, createTransfer, batches }: {
  open: boolean; onClose: () => void;
  createTransfer: (a: { fromId: string; toId: string; skuId: string; qty: number }) => boolean;
  batches: ReturnType<typeof useFlow.getState>["batches"];
}) {
  const [fromId, setFromId] = useState("CW-01");
  const [toId, setToId] = useState("S-04");
  const [skuId, setSkuId] = useState("SKU-0101");
  const [qty, setQty] = useState(24);
  const avail = onHand(batches, fromId, skuId);
  const sku = skuById(skuId);

  const fromOpts = LOCATIONS.filter((l) => l.type !== "STORE");
  const toOpts = LOCATIONS.filter((l) => l.id !== fromId && l.type !== "CW");

  const submit = () => {
    const ok = createTransfer({ fromId, toId, skuId, qty });
    if (ok) onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="New Transfer Order" sub="Internal stock movement between echelons · FEFO picking on confirmation">
      <div className="space-y-3.5">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] uppercase tracking-wider text-dim font-semibold">From (source node)</label>
            <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="mt-1.5 w-full h-9 px-2.5 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60">
              {fromOpts.map((l) => <option key={l.id} value={l.id}>{l.short} — {l.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10.5px] uppercase tracking-wider text-dim font-semibold">To (destination)</label>
            <select value={toId} onChange={(e) => setToId(e.target.value)} className="mt-1.5 w-full h-9 px-2.5 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60">
              {toOpts.map((l) => <option key={l.id} value={l.id}>{l.short} — {l.name}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="text-[10.5px] uppercase tracking-wider text-dim font-semibold">SKU</label>
          <select value={skuId} onChange={(e) => { setSkuId(e.target.value); }} className="mt-1.5 w-full h-9 px-2.5 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60">
            {SKUS.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </select>
        </div>
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <label className="text-[10.5px] uppercase tracking-wider text-dim font-semibold">Quantity ({sku?.unit})</label>
            <input
              type="number" min={1} value={qty}
              onChange={(e) => setQty(Math.max(1, parseInt(e.target.value) || 1))}
              className="mt-1.5 w-full h-9 px-2.5 rounded-lg bg-abyss border hairline num text-[13px] outline-none focus:border-brand/60"
            />
          </div>
          <div className={cls("text-[11px] num pb-2.5", qty > avail ? "text-danger" : "text-dim")}>
            {num(avail)} available at {locById(fromId)?.short}
          </div>
        </div>
        <div className="flex items-center justify-between border-t hairline pt-3.5">
          <span className="text-[11px] text-dim flex items-center gap-1.5"><Phone size={11} /> Driver auto-assigned from the {locById(fromId)?.type === "CW" ? "linehaul" : "last-mile"} pool</span>
          <div className="flex gap-2">
            <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
            <Btn variant="primary" onClick={submit} disabled={qty > avail}>Create order</Btn>
          </div>
        </div>
      </div>
    </Modal>
  );
}
