import { useMemo, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle, Archive, ArrowRight, Container, FileText, Radio, RefreshCw,
  ScanBarcode, ShoppingBag, Target, Timer, Truck, Wallet, X,
} from "lucide-react";
import { useFlow, computeKpis, onHand, ropFor, stockStatus } from "../lib/store";
import { SKUS, locById, skuById } from "../lib/data";
import { cls, daysLeft, fm, inTime, num, pct, timeAgo } from "../lib/format";
import type { Activity, ShipStatus } from "../lib/types";
import { Badge, Bar, Btn, Card, Delta, EmptyBox, LiveDot, SectionHead, Spark, StatusPill } from "../components/ui";
import { NetworkMap } from "../components/NetworkMap";

const PIPE: ShipStatus[] = ["PLACED", "PICKED", "IN_TRANSIT", "DELIVERED", "VERIFIED"];

function Kpi({ label, value, sub, icon, spark, delta, invert, live }: {
  label: string; value: ReactNode; sub: string; icon: ReactNode; spark?: number[]; delta?: number; invert?: boolean; live?: boolean;
}) {
  return (
    <motion.div
      whileHover={{ y: -3 }}
      className="card p-3.5 relative overflow-hidden group"
    >
      <div className="absolute -right-4 -top-4 opacity-[0.06] group-hover:opacity-[0.12] transition-opacity">{icon}</div>
      <div className="flex items-center gap-1.5">
        <span className="text-[10.5px] uppercase tracking-[0.12em] text-dim font-bold">{label}</span>
        {live && <LiveDot className="ml-auto" />}
      </div>
      <div className="num text-[24px] font-semibold text-fog mt-2 leading-none tracking-tight">{value}</div>
      <div className="flex items-end justify-between mt-2.5 gap-2">
        <span className="text-[10.5px] text-dim leading-tight">{sub}</span>
        {spark && <Spark data={spark} w={72} h={26} />}
        {delta !== undefined && !spark && <Delta v={delta} invert={invert} />}
      </div>
    </motion.div>
  );
}

function FeedIcon({ kind }: { kind: Activity["kind"] }) {
  const map: Record<Activity["kind"], { icon: ReactNode; cls: string }> = {
    pos: { icon: <ShoppingBag size={12} />, cls: "text-live bg-live/12" },
    ship: { icon: <Truck size={12} />, cls: "text-brand bg-brand/12" },
    po: { icon: <FileText size={12} />, cls: "text-info bg-info/12" },
    alert: { icon: <AlertTriangle size={12} />, cls: "text-danger bg-danger/12" },
    scan: { icon: <ScanBarcode size={12} />, cls: "text-fog bg-raise" },
    sync: { icon: <RefreshCw size={12} />, cls: "text-info bg-info/12" },
    sys: { icon: <Radio size={12} />, cls: "text-dim bg-raise" },
  };
  const m = map[kind];
  return <span className={cls("w-6 h-6 rounded-md flex items-center justify-center shrink-0", m.cls)}>{m.icon}</span>;
}

export function SupplyChainDashboard() {
  const s = useFlow();
  const k = computeKpis(s);
  const movingCount = s.shipments.filter((x) => x.status === "IN_TRANSIT").length;

  const fefoWatch = useMemo(() => {
    return s.batches
      .filter((b) => b.qty > 0)
      .map((b) => ({ ...b, dl: daysLeft(b.expiry) }))
      .filter((b) => b.dl > 0 && b.dl <= 14)
      .sort((a, b) => a.dl - b.dl)
      .slice(0, 5);
  }, [s.batches]);

  const catHealth = useMemo(() => {
    const cats = new Map<string, { oh: number; vel: number }>();
    for (const sku of SKUS) {
      const oh = s.batches.reduce((a, b) => (b.skuId === sku.id ? a + b.qty : a), 0);
      const c = cats.get(sku.category) ?? { oh: 0, vel: 0 };
      c.oh += oh; c.vel += sku.velocity;
      cats.set(sku.category, c);
    }
    return [...cats.entries()].map(([cat, v]) => ({ cat, cover: v.vel > 0 ? v.oh / v.vel : 99 })).sort((a, b) => a.cover - b.cover);
  }, [s.batches]);

  return (
    <div className="space-y-3.5 max-w-[1500px] mx-auto">
      {/* live status strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11.5px] text-mist">
        <span className="flex items-center gap-2 font-semibold text-fog"><LiveDot /> LIVE NETWORK</span>
        <span>{num(k.invValue)} inventory value</span>
        <span className="text-dim">·</span>
        <span>{movingCount} loads on the road</span>
        <span className="text-dim">·</span>
        <span className="num text-live font-semibold">{fm(s.salesToday)}</span>
        <span className="text-dim">retail sales today</span>
        <span className="ml-auto num text-dim hidden md:block">{s.batches.length} live lots · 14 nodes · SSE stream</span>
      </div>

      {/* KPI wall */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Kpi label="Inv. Turnover" value={`${k.turnover.toFixed(1)}×`} sub="annualised · COGS ÷ stock" delta={0.4} icon={<RefreshCw size={64} />} />
        <Kpi label="Order Fill Rate" value={pct(k.fillRate)} sub={`${num(s.fill.filled)} / ${num(s.fill.lines)} lines`} spark={s.kpiHist} live icon={<Target size={64} />} />
        <Kpi label="LT Variance" value={`±${k.ltVar.toFixed(1)}d`} sub="weighted · 6 vendors" delta={-0.2} invert icon={<Timer size={64} />} />
        <Kpi label="Deadstock" value={fm(k.deadstock)} sub={`${k.deadSkus} slow-moving SKUs`} delta={-1.8} invert icon={<Archive size={64} />} />
        <Kpi label="Carrying Cost" value={fm(k.carrying)} sub="2.4% of stock · per month" delta={0.6} icon={<Wallet size={64} />} />
        <Kpi label="Goods in Transit" value={fm(k.git)} sub={`${movingCount} transfers + inbound POs`} delta={2.1} icon={<Container size={64} />} />
      </div>

      {/* network + replenishment */}
      <div className="grid xl:grid-cols-12 gap-3.5">
        <Card className="xl:col-span-8">
          <SectionHead
            title="Distribution Network"
            sub="Central DC → 3 regional DCs → 10 outlets · live freight markers · click a node to open its stock ledger"
            right={<Badge tone="amber"><Truck size={11} /> {movingCount} MOVING</Badge>}
          />
          <div className="p-2">
            <NetworkMap
              height={392}
              onSelectLoc={(id) => { s.setFocusLoc(id); s.setView("inventory"); }}
            />
          </div>
        </Card>

        <div className="xl:col-span-4 flex flex-col gap-3.5">
          {/* auto-PO + suggestions */}
          <Card className="flex-1">
            <SectionHead
              title="Replenishment Engine"
              sub="Reorder-point automation"
              right={
                <button
                  onClick={() => s.setAutoPO(!s.autoPO)}
                  className={cls("relative w-9 h-5 rounded-full transition-colors cursor-pointer", s.autoPO ? "bg-live/80" : "bg-raise")}
                  aria-label="Toggle auto-PO"
                >
                  <motion.span layout className="absolute top-0.5 w-4 h-4 rounded-full bg-fog shadow" style={{ left: s.autoPO ? 18 : 2 }} />
                </button>
              }
            />
            <div className="p-3 space-y-2 max-h-[228px] overflow-y-auto">
              {s.suggestions.length === 0 && <EmptyBox msg="All nodes above reorder points. The engine is watching live sales." />}
              {s.suggestions.map((sg) => {
                const loc = locById(sg.locId);
                const sku = skuById(sg.skuId);
                return (
                  <motion.div key={sg.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="border hairline rounded-lg p-2.5 bg-abyss/40 hover:border-line2 transition-colors">
                    <div className="flex items-center gap-2">
                      <Badge tone={sg.kind === "TRANSFER" ? "blue" : "amber"}>{sg.kind === "TRANSFER" ? "TRANSFER" : "RAISE PO"}</Badge>
                      <span className="num text-[10.5px] text-dim">{loc?.short}</span>
                      <span className="text-[10px] text-dim ml-auto">{timeAgo(sg.ts)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1.5">
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold truncate">{sku?.name}</p>
                        <p className="text-[10.5px] text-dim num">need {num(sg.need)} {sku?.unit} · via {locById(sg.sourceId)?.short ?? skuById(sg.skuId)?.category}</p>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <Btn size="sm" variant="primary" onClick={() => s.acceptSuggestion(sg.id)}>
                          {sg.kind === "TRANSFER" ? "Send" : "Draft"} <ArrowRight size={11} />
                        </Btn>
                        <Btn size="sm" variant="ghost" onClick={() => s.dismissSuggestion(sg.id)} aria-label="Dismiss"><X size={12} /></Btn>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </Card>

          {/* FEFO watch */}
          <Card>
            <SectionHead title="FEFO Expiry Watch" sub="First-Expired-First-Out risk window · ≤14 days" />
            <div className="p-3 space-y-1.5">
              {fefoWatch.map((b) => (
                <div key={b.id} className="flex items-center gap-2 text-[11.5px]">
                  <span className={cls("num w-10 shrink-0 text-center rounded px-1 py-0.5 text-[10px] font-bold", b.dl <= 5 ? "bg-danger/15 text-danger" : "bg-brand/15 text-brand")}>
                    {b.dl}d
                  </span>
                  <span className="truncate flex-1 text-mist">{skuById(b.skuId)?.name}</span>
                  <span className="num text-dim">{locById(b.locId)?.short}</span>
                  <span className="num text-fog font-semibold">{num(b.qty)}</span>
                </div>
              ))}
              {fefoWatch.length === 0 && <p className="text-[11px] text-dim">No short-dated lots in the risk window.</p>}
            </div>
          </Card>
        </div>
      </div>

      {/* pipeline + activity */}
      <div className="grid xl:grid-cols-12 gap-3.5">
        <Card className="xl:col-span-8">
          <SectionHead
            title="Transit Pipeline"
            sub="Order placed → picked → in transit → delivered → verified at store"
            right={<Btn size="sm" variant="outline" onClick={() => s.setView("fleet")}>Open fleet board <ArrowRight size={12} /></Btn>}
          />
          <div className="grid grid-cols-5 gap-2 p-3">
            {PIPE.map((st) => {
              const list = s.shipments.filter((x) => x.status === st);
              return (
                <div key={st} className="rounded-lg bg-abyss/40 border hairline min-h-[210px]">
                  <div className="px-2.5 py-2 border-b hairline flex items-center justify-between">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-dim">{st.replace("_", " ")}</span>
                    <span className={cls("num text-[10.5px] font-bold px-1.5 rounded-full", list.length ? "bg-raise text-fog" : "text-dim")}>{list.length}</span>
                  </div>
                  <div className="p-1.5 space-y-1.5">
                    {list.slice(0, 3).map((sh) => (
                      <motion.div key={sh.id} layout initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} className="rounded-md border hairline bg-panel px-2 py-1.5">
                        <div className="flex items-center justify-between">
                          <span className="num text-[10.5px] font-bold text-fog">{sh.code}</span>
                          <span className="num text-[9.5px] text-dim">{fm(sh.value)}</span>
                        </div>
                        <div className="text-[9.5px] text-dim mt-0.5 truncate">{locById(sh.fromId)?.short} → {locById(sh.toId)?.short}</div>
                        {st === "IN_TRANSIT" && <Bar value={sh.progress} tone="bg-brand" className="mt-1.5 h-1" />}
                        {st === "DELIVERED" && <span className="text-[9px] text-live font-semibold">{inTime(sh.eta)}</span>}
                      </motion.div>
                    ))}
                    {list.length > 3 && <p className="text-[9.5px] text-dim text-center">+{list.length - 3} more</p>}
                    {list.length === 0 && <p className="text-[9.5px] text-dim/60 text-center pt-4">—</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="xl:col-span-4">
          <SectionHead title="Live Activity" sub="Event stream · newest first" right={<LiveDot />} />
          <div className="max-h-[330px] overflow-y-auto">
            {s.activity.slice(0, 22).map((a) => (
              <div key={a.id} className="flex items-start gap-2.5 px-3.5 py-2 border-b hairline-soft animate-feedin">
                <FeedIcon kind={a.kind} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] leading-snug text-fog/90">{a.msg}</p>
                  <span className="num text-[9.5px] text-dim">{timeAgo(a.ts)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* category health + cost control */}
      <div className="grid xl:grid-cols-12 gap-3.5">
        <Card className="xl:col-span-7">
          <SectionHead title="Inventory Health by Category" sub="Network cover days vs 21-day demand target" />
          <div className="p-4 space-y-3">
            {catHealth.map((c) => {
              const tone = c.cover < 7 ? "bg-danger" : c.cover < 14 ? "bg-brand" : "bg-live";
              return (
                <div key={c.cat}>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="font-semibold text-mist">{c.cat}</span>
                    <span className={cls("num font-bold", c.cover < 7 ? "text-danger" : c.cover < 14 ? "text-brand" : "text-live")}>{c.cover.toFixed(1)}d cover</span>
                  </div>
                  <Bar value={(c.cover / 30) * 100} tone={tone} />
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="xl:col-span-5">
          <SectionHead title="Financial Control" sub="Cost accounting · period to date" />
          <div className="p-4">
            {[
              { label: "Goods in transit (GIT)", val: k.git, frac: k.git / (k.git + k.carrying + 9000 + 14600), note: `${fm(k.gitShip)} transfers · ${fm(k.gitPO)} inbound POs` },
              { label: "Carrying cost (monthly)", val: k.carrying, frac: k.carrying / (k.git + k.carrying + 9000 + 14600), note: "capital + storage + insurance" },
              { label: "Freight & handling YTD", val: 14600, frac: 14600 / (k.git + k.carrying + 9000 + 14600), note: "backhaul utilisation 71%" },
              { label: "Shrinkage & damage YTD", val: 9000, frac: 9000 / (k.git + k.carrying + 9000 + 14600), note: `${num(s.fill.lines - s.fill.filled)} short lines this period` },
            ].map((r) => (
              <div key={r.label} className="flex items-center gap-3 py-2.5 border-b hairline-soft last:border-0">
                <div className="flex-1 min-w-0">
                  <div className="text-[11.5px] font-semibold text-mist">{r.label}</div>
                  <div className="text-[10px] text-dim">{r.note}</div>
                </div>
                <Bar value={r.frac * 100} tone="bg-info" className="w-20" />
                <span className="num text-[13.5px] font-bold text-fog w-[76px] text-right">{fm(r.val)}</span>
              </div>
            ))}
            <div className="mt-3 flex items-center justify-between rounded-lg bg-abyss/50 border hairline px-3 py-2.5">
              <span className="text-[11px] text-dim">Deadstock exposure</span>
              <span className="num text-[13px] font-bold text-danger">{fm(k.deadstock)}</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}


