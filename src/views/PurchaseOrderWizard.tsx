import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, FileText, Loader2, Mail,
  MessageCircle, Search, Send, Star,
} from "lucide-react";
import { SKUS, locById, skuById } from "../lib/data";
import { useFlow } from "../lib/store";
import { cls, dateLabel, fm, inTime, money, num, timeAgo } from "../lib/format";
import type { PO, POLine } from "../lib/types";
import { Badge, Bar, Btn, Card, EmptyBox, Modal, SectionHead, StatusPill } from "../components/ui";

const TABS = [
  { id: "pos", label: "Purchase Orders" },
  { id: "wizard", label: "PO Wizard" },
  { id: "vendors", label: "Vendor Directory" },
] as const;

export function PurchaseOrderWizard() {
  const tab = useFlow((s) => s.procTab);
  const setTab = useFlow((s) => s.setProcTab);

  return (
    <div className="space-y-3.5 max-w-[1500px] mx-auto">
      <div className="flex items-center gap-1.5 border-b hairline pb-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cls(
              "relative px-4 h-10 text-[12.5px] font-semibold transition-colors cursor-pointer",
              tab === t.id ? "text-fog" : "text-dim hover:text-mist",
            )}
          >
            {t.label}
            {tab === t.id && <motion.span layoutId="proc-tab" className="absolute left-2 right-2 -bottom-px h-[2.5px] rounded-full bg-brand" />}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
        >
          {tab === "pos" && <POLedger />}
          {tab === "wizard" && <Wizard />}
          {tab === "vendors" && <Vendors />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

const poValue = (po: PO) => po.lines.reduce((a, l) => a + l.qty * l.unitCost, 0);

/* ---------------- PO ledger ---------------- */
function POLedger() {
  const pos = useFlow((s) => s.pos);
  const vendors = useFlow((s) => s.vendors);
  const receivePO = useFlow((s) => s.receivePO);
  const toast = useFlow((s) => s.toast);
  const log = useFlow((s) => s.log);
  const [grnPo, setGrnPo] = useState<PO | null>(null);

  const openValue = pos.filter((p) => p.status !== "RECEIVED").reduce((a, p) => a + poValue(p), 0);
  const pendingGrn = pos.filter((p) => p.status === "IN_TRANSIT").length;

  return (
    <div className="grid xl:grid-cols-12 gap-3.5">
      <Card className="xl:col-span-8 overflow-hidden">
        <SectionHead
          title="Purchase Order Ledger"
          sub="Engine-raised and manual POs · supplier dispatch simulated over SSE"
          right={
            <>
              <Badge tone="amber">{fm(openValue)} OPEN</Badge>
              <Badge tone="blue">{pendingGrn} AWAITING GRN</Badge>
            </>
          }
        />
        <div className="divide-y divide-[var(--color-line)]">
          {pos.map((po) => {
            const v = vendors.find((x) => x.id === po.vendorId);
            const overdue = po.status === "IN_TRANSIT" && Date.now() > po.eta;
            return (
              <div key={po.id} className="px-4 py-3 hover:bg-raise/25 transition-colors">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num text-[12.5px] font-bold text-fog">{po.code}</span>
                  <StatusPill status={po.status} />
                  {po.channel === "EMAIL" ? <Mail size={12} className="text-dim" /> : <MessageCircle size={12} className="text-live" />}
                  {po.grnCode && <Badge tone="teal">{po.grnCode}</Badge>}
                  <span className="text-[11.5px] text-mist ml-1">{v?.name}</span>
                  <span className="ml-auto num text-[12.5px] font-bold text-fog">{fm(poValue(po))}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-[10.5px] text-dim num">
                  <span>{po.lines.length} lines · {num(po.lines.reduce((a, l) => a + l.qty, 0))} units</span>
                  <span>raised {timeAgo(po.createdAt)}</span>
                  {po.status !== "RECEIVED" && (
                    <span className={cls("font-semibold", overdue ? "text-danger" : "text-info")}>
                      ETA {overdue ? "overdue — " : ""}{inTime(po.eta)}
                    </span>
                  )}
                  <span className="ml-auto flex gap-1.5">
                    {po.status === "IN_TRANSIT" && (
                      <Btn size="sm" variant="live" onClick={() => setGrnPo(po)}>
                        <ClipboardCheck size={12} /> Receive & QC
                      </Btn>
                    )}
                    {po.status === "SENT" && (
                      <Btn size="sm" variant="outline" onClick={() => {
                        log("po", `${po.code} nudged — reminder sent to ${v?.email}`);
                        toast("info", `Reminder sent to ${v?.name} (${po.channel === "EMAIL" ? "email" : "WhatsApp"})`);
                      }}>
                        <Send size={12} /> Nudge
                      </Btn>
                    )}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {po.lines.map((l) => (
                    <span key={l.skuId} className="text-[10px] num bg-abyss/60 border hairline rounded px-1.5 py-0.5 text-mist">
                      {num(l.qty)} × {skuById(l.skuId)?.code}
                      {l.receivedQty !== undefined && <span className={l.rejectedQty ? "text-danger" : "text-live"}> · recv {num(l.receivedQty)}{l.rejectedQty ? ` / rej ${num(l.rejectedQty)}` : ""}</span>}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="xl:col-span-4 space-y-3.5">
        <Card>
          <SectionHead title="GRN Pipeline" sub="Goods received notes pending at CW-01 dock" />
          <div className="p-3.5 space-y-2">
            {pos.filter((p) => p.status === "IN_TRANSIT").map((po) => (
              <div key={po.id} className="border hairline rounded-lg p-3 bg-abyss/40">
                <div className="flex items-center justify-between">
                  <span className="num text-[12px] font-bold">{po.code}</span>
                  <span className={cls("text-[10px] num font-semibold", Date.now() > po.eta ? "text-danger animate-blinker" : "text-dim")}>{inTime(po.eta)}</span>
                </div>
                <p className="text-[11px] text-mist mt-1">{vendors.find((v) => v.id === po.vendorId)?.name} · {num(po.lines.reduce((a, l) => a + l.qty, 0))} units inbound</p>
                <Btn size="sm" variant="live" className="mt-2 w-full" onClick={() => setGrnPo(po)}>
                  <ClipboardCheck size={12} /> Start GRN verification
                </Btn>
              </div>
            ))}
            {pendingGrn === 0 && <p className="text-[11px] text-dim">Dock clear — no inbound awaiting verification.</p>}
          </div>
        </Card>
        <Card>
          <SectionHead title="Procurement Cycle" sub="Period metrics" />
          <div className="p-3.5 space-y-2.5 text-[11.5px]">
            {[
              ["Avg approval time", "3.1 h"],
              ["Auto-PO share", "46% of raised orders"],
              ["Avg supplier lead time", "6.2 days"],
              ["QC rejection rate", "0.7% of received units"],
            ].map(([a, b]) => (
              <div key={a} className="flex justify-between border-b hairline-soft pb-2 last:border-0">
                <span className="text-dim">{a}</span><span className="num font-bold text-fog">{b}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <GrnModal po={grnPo} onClose={() => setGrnPo(null)} receivePO={receivePO} />
    </div>
  );
}

/* ---------------- GRN modal ---------------- */
function GrnModal({ po, onClose, receivePO }: {
  po: PO | null; onClose: () => void;
  receivePO: (poId: string, r: { skuId: string; received: number; rejected: number }[]) => string;
}) {
  const vendors = useFlow((s) => s.vendors);
  const [recv, setRecv] = useState<Record<string, { received: number; rejected: number }>>({});

  useEffect(() => {
    if (po) {
      const init: Record<string, { received: number; rejected: number }> = {};
      for (const l of po.lines) init[l.skuId] = { received: l.qty, rejected: 0 };
      setRecv(init);
    }
  }, [po]);

  if (!po) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const vendor = vendors.find((v) => v.id === po.vendorId);

  const confirm = () => {
    const receipts = po.lines.map((l) => ({ skuId: l.skuId, ...recv[l.skuId] }));
    receivePO(po.id, receipts);
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={`GRN Verification — ${po.code}`} sub={`${vendor?.name} · quality check at CW-01 receiving dock`} wide>
      <div className="space-y-2.5">
        <div className="grid grid-cols-[1fr_90px_110px_110px_90px] gap-2 text-[10px] uppercase tracking-wider text-dim font-bold px-1">
          <span>SKU</span><span>Ordered</span><span>Received</span><span>Rejected (QC)</span><span>Value</span>
        </div>
        {po.lines.map((l) => {
          const sku = skuById(l.skuId)!;
          const r = recv[l.skuId];
          return (
            <div key={l.skuId} className="grid grid-cols-[1fr_90px_110px_110px_90px] gap-2 items-center border hairline rounded-lg p-2.5 bg-abyss/40">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold truncate">{sku.name}</div>
                <div className="num text-[10px] text-dim">{sku.code} · {money(l.unitCost)}/{sku.unit}</div>
              </div>
              <span className="num text-[12.5px] text-mist">{num(l.qty)}</span>
              <input
                type="number" min={0} max={l.qty} value={r.received}
                onChange={(e) => setRecv((s) => ({ ...s, [l.skuId]: { ...s[l.skuId], received: Math.min(l.qty, Math.max(0, parseInt(e.target.value) || 0)) } }))}
                className="h-8 px-2 rounded-md bg-panel border hairline num text-[12px] outline-none focus:border-live/60"
              />
              <input
                type="number" min={0} value={r.rejected}
                onChange={(e) => setRecv((s) => ({ ...s, [l.skuId]: { ...s[l.skuId], rejected: Math.min(r.received, Math.max(0, parseInt(e.target.value) || 0)) } }))}
                className="h-8 px-2 rounded-md bg-panel border hairline num text-[12px] outline-none focus:border-danger/60"
              />
              <span className="num text-[12px] font-bold text-fog">{fm(r.received * l.unitCost)}</span>
            </div>
          );
        })}
        <div className="flex items-center justify-between rounded-lg border border-live/30 bg-live/6 px-3 py-2.5 text-[11.5px]">
          <span className="text-live font-semibold flex items-center gap-1.5"><ClipboardCheck size={13} /> QC plan: AQL 2.5 · vendor defect history {vendor?.defectRate.toFixed(1)}%</span>
          <span className="num text-mist">
            accepted {num(Object.values(recv).reduce((a, r) => a + r.received - r.rejected, 0))} ·
            rejected <b className="text-danger">{num(Object.values(recv).reduce((a, r) => a + r.rejected, 0))}</b>
          </span>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn variant="live" onClick={confirm}><FileText size={13} /> Generate GRN & book stock</Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- wizard ---------------- */
const STEPS = ["Vendor", "Line items", "Review & send", "Confirmation"];

function Wizard() {
  const vendors = useFlow((s) => s.vendors);
  const poDraft = useFlow((s) => s.poDraft);
  const createPO = useFlow((s) => s.createPO);
  const setTab = useFlow((s) => s.setProcTab);
  const toast = useFlow((s) => s.toast);

  const [step, setStep] = useState(0);
  const [vendorId, setVendorId] = useState<string | null>(poDraft?.vendorId ?? null);
  const [lines, setLines] = useState<POLine[]>(poDraft?.lines ?? []);
  const [channel, setChannel] = useState<PO["channel"]>("EMAIL");
  const [sending, setSending] = useState(false);
  const [doneCode, setDoneCode] = useState<string | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (poDraft) {
      setVendorId(poDraft.vendorId ?? null);
      setLines(poDraft.lines);
      setStep(poDraft.vendorId && poDraft.lines.length ? 1 : poDraft.vendorId ? 1 : 0);
      setDoneCode(null);
    }
  }, [poDraft]);

  const vendor = vendors.find((v) => v.id === vendorId) ?? null;
  const subtotal = lines.reduce((a, l) => a + l.qty * l.unitCost, 0);
  const freight = subtotal * 0.045;
  const total = subtotal + freight;

  const skus = SKUS.filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.code.toLowerCase().includes(q));

  const setQty = (skuId: string, qty: number) =>
    setLines((ls) => ls.map((l) => (l.skuId === skuId ? { ...l, qty: Math.max(skuById(skuId)!.moq, qty) } : l)));

  const toggleLine = (skuId: string) => {
    const sku = skuById(skuId)!;
    setLines((ls) =>
      ls.some((l) => l.skuId === skuId)
        ? ls.filter((l) => l.skuId !== skuId)
        : [...ls, { skuId, qty: sku.moq, unitCost: sku.unitCost }],
    );
  };

  const send = () => {
    if (!vendorId) return;
    setSending(true);
    setTimeout(() => {
      const code = createPO(vendorId, lines, channel);
      setDoneCode(code);
      setSending(false);
      setStep(3);
    }, 1400);
  };

  const reset = () => {
    setStep(0); setVendorId(null); setLines([]); setDoneCode(null); setChannel("EMAIL");
  };

  return (
    <div className="grid xl:grid-cols-12 gap-3.5">
      <Card className="xl:col-span-8 overflow-hidden">
        {/* stepper */}
        <div className="flex items-center gap-0 border-b hairline px-4 py-3">
          {STEPS.map((label, i) => (
            <div key={label} className="flex items-center">
              <div className={cls("flex items-center gap-2", i <= step ? "text-fog" : "text-dim")}>
                <span className={cls(
                  "w-6 h-6 rounded-full flex items-center justify-center text-[10.5px] font-bold num border",
                  i < step ? "bg-live/15 border-live/50 text-live" : i === step ? "bg-brand text-abyss border-brand" : "border-line2",
                )}>
                  {i < step ? "✓" : i + 1}
                </span>
                <span className="text-[11.5px] font-semibold hidden sm:block">{label}</span>
              </div>
              {i < STEPS.length - 1 && <div className={cls("w-8 sm:w-14 h-px mx-2", i < step ? "bg-live/50" : "bg-line")} />}
            </div>
          ))}
        </div>

        <div className="p-4 min-h-[430px]">
          <AnimatePresence mode="wait">
            {/* STEP 0 · vendor */}
            {step === 0 && (
              <motion.div key="s0" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className="grid sm:grid-cols-2 gap-2.5">
                {vendors.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setVendorId(v.id)}
                    className={cls(
                      "text-left rounded-xl border p-3.5 transition-all cursor-pointer",
                      vendorId === v.id ? "border-brand/70 bg-brand/6 shadow-[0_0_0_1px_var(--color-brand)]" : "hairline bg-abyss/40 hover:border-line2",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-semibold text-[13.5px]">{v.name}</span>
                      <span className="flex items-center gap-1 text-[10.5px] num text-brand font-bold"><Star size={10} fill="currentColor" /> {(v.onTimeRate / 20).toFixed(1)}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-2.5 text-center">
                      <div className="rounded-md bg-panel border hairline py-1.5">
                        <div className="num text-[12.5px] font-bold text-live">{v.onTimeRate.toFixed(1)}%</div>
                        <div className="text-[8.5px] uppercase tracking-wider text-dim">on-time</div>
                      </div>
                      <div className="rounded-md bg-panel border hairline py-1.5">
                        <div className="num text-[12.5px] font-bold text-danger">{v.defectRate.toFixed(1)}%</div>
                        <div className="text-[8.5px] uppercase tracking-wider text-dim">defect</div>
                      </div>
                      <div className="rounded-md bg-panel border hairline py-1.5">
                        <div className="num text-[12.5px] font-bold text-info">{v.leadTimeDays}d</div>
                        <div className="text-[8.5px] uppercase tracking-wider text-dim">lead</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-2.5">
                      {v.categories.map((c) => <Badge key={c} tone="slate">{c}</Badge>)}
                    </div>
                  </button>
                ))}
              </motion.div>
            )}

            {/* STEP 1 · items */}
            {step === 1 && (
              <motion.div key="s1" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}>
                <div className="relative mb-3">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter catalogue…"
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60 placeholder:text-dim" />
                </div>
                <div className="max-h-[330px] overflow-y-auto space-y-1.5 pr-1">
                  {skus.map((s) => {
                    const line = lines.find((l) => l.skuId === s.id);
                    const eligible = vendor?.categories.includes(s.category);
                    return (
                      <div key={s.id} className={cls("flex items-center gap-3 border rounded-lg px-3 py-2 transition-colors", line ? "border-brand/50 bg-brand/5" : "hairline bg-abyss/40", !eligible && "opacity-55")}>
                        <button
                          onClick={() => toggleLine(s.id)}
                          className={cls("w-4.5 h-4.5 w-[18px] h-[18px] rounded border flex items-center justify-center text-[10px] cursor-pointer shrink-0", line ? "bg-brand border-brand text-abyss font-bold" : "border-line2 text-transparent hover:border-brand")}
                          aria-label={`Toggle ${s.name}`}
                        >
                          ✓
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="text-[12px] font-semibold truncate">{s.name}</div>
                          <div className="num text-[10px] text-dim">{s.code} · MOQ {s.moq} · lead {s.leadTimeDays}d {!eligible && "· outside vendor scope"}</div>
                        </div>
                        {line ? (
                          <div className="flex items-center gap-1.5">
                            <button onClick={() => setQty(s.id, line.qty - s.moq)} className="w-7 h-7 rounded-md border hairline hover:bg-raise cursor-pointer font-bold text-mist">−</button>
                            <span className="num text-[12.5px] font-bold w-12 text-center">{num(line.qty)}</span>
                            <button onClick={() => setQty(s.id, line.qty + s.moq)} className="w-7 h-7 rounded-md border hairline hover:bg-raise cursor-pointer font-bold text-mist">+</button>
                            <span className="num text-[11.5px] text-fog font-semibold w-[70px] text-right">{fm(line.qty * line.unitCost)}</span>
                          </div>
                        ) : (
                          <span className="num text-[11px] text-dim w-[70px] text-right">{money(s.unitCost)}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between mt-3 border-t hairline pt-3">
                  <span className="text-[11px] text-dim">{lines.length} lines · {num(lines.reduce((a, l) => a + l.qty, 0))} units</span>
                  <span className="num text-[14px] font-bold text-fog">{fm(subtotal)}</span>
                </div>
              </motion.div>
            )}

            {/* STEP 2 · review */}
            {step === 2 && (
              <motion.div key="s2" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} className="space-y-3">
                <div className="rounded-xl border hairline bg-abyss/40 overflow-hidden">
                  {lines.map((l) => (
                    <div key={l.skuId} className="flex items-center gap-3 px-3.5 py-2.5 border-b hairline-soft last:border-0">
                      <span className="num text-[11px] text-brand font-bold">{skuById(l.skuId)?.code}</span>
                      <span className="text-[12px] flex-1 truncate">{skuById(l.skuId)?.name}</span>
                      <span className="num text-[11px] text-dim">{num(l.qty)} × {money(l.unitCost)}</span>
                      <span className="num text-[12px] font-bold w-[74px] text-right">{fm(l.qty * l.unitCost)}</span>
                    </div>
                  ))}
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border hairline bg-abyss/40 p-3.5 text-[11.5px] space-y-1.5">
                    <div className="flex justify-between"><span className="text-dim">Vendor</span><b>{vendor?.name}</b></div>
                    <div className="flex justify-between"><span className="text-dim">Delivery point</span><b>CW-01 · Harbor Gateway</b></div>
                    <div className="flex justify-between"><span className="text-dim">Supplier lead time</span><b className="num">{vendor?.leadTimeDays} days</b></div>
                    <div className="flex justify-between"><span className="text-dim">Expected arrival</span><b className="num text-info">{dateLabel(Date.now() + (vendor?.leadTimeDays ?? 0) * 86_400_000)}</b></div>
                  </div>
                  <div className="rounded-xl border hairline bg-abyss/40 p-3.5">
                    <div className="text-[10.5px] uppercase tracking-wider text-dim font-semibold mb-2">Transmission channel</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(["EMAIL", "WHATSAPP"] as const).map((c) => (
                        <button key={c} onClick={() => setChannel(c)} className={cls("h-12 rounded-lg border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all", channel === c ? "border-live/60 bg-live/8 text-live" : "hairline text-mist hover:text-fog")}>
                          {c === "EMAIL" ? <Mail size={15} /> : <MessageCircle size={15} />}
                          <span className="text-[10px] font-bold">{c === "EMAIL" ? "Email PDF" : "WhatsApp"}</span>
                        </button>
                      ))}
                    </div>
                    <div className="flex justify-between text-[11.5px] mt-3"><span className="text-dim">Freight & handling (4.5%)</span><span className="num">{fm(freight)}</span></div>
                    <div className="flex justify-between text-[13px] mt-1 font-bold"><span>Total committed</span><span className="num text-brand">{fm(total)}</span></div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* STEP 3 · done */}
            {step === 3 && doneCode && (
              <motion.div key="s3" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center justify-center py-14 text-center">
                <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.1 }}>
                  <CheckCircle2 size={52} className="text-live" />
                </motion.div>
                <h3 className="font-display font-bold text-[22px] mt-4 tracking-tight">{doneCode} transmitted</h3>
                <p className="text-[12.5px] text-mist mt-1.5 max-w-[380px]">
                  Sent to <b className="text-fog">{vendor?.name}</b> via {channel === "EMAIL" ? "email (PDF attachment)" : "WhatsApp Business"}.
                  ETA at CW-01 dock: <b className="text-info num">{dateLabel(Date.now() + (vendor?.leadTimeDays ?? 0) * 86_400_000)}</b>. The PO engine will track dispatch and prompt GRN on arrival.
                </p>
                <div className="flex gap-2 mt-6">
                  <Btn variant="outline" onClick={reset}>Raise another PO</Btn>
                  <Btn variant="primary" onClick={() => setTab("pos")}>Track in ledger <ArrowRight size={13} /></Btn>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* wizard footer */}
        {step < 3 && (
          <div className="flex items-center justify-between border-t hairline px-4 py-3">
            <Btn variant="ghost" onClick={() => (step === 0 ? null : setStep(step - 1))} disabled={step === 0}>
              <ArrowLeft size={13} /> Back
            </Btn>
            <div className="flex items-center gap-3">
              {step > 0 && <span className="num text-[11.5px] text-dim">{lines.length} lines · {fm(total)}</span>}
              {step < 2 ? (
                <Btn variant="primary" disabled={(step === 0 && !vendorId) || (step === 1 && lines.length === 0)} onClick={() => setStep(step + 1)}>
                  Continue <ArrowRight size={13} />
                </Btn>
              ) : (
                <Btn variant="primary" onClick={send} disabled={sending}>
                  {sending ? <><Loader2 size={13} className="animate-spin" /> Transmitting…</> : <><Send size={13} /> Approve & send</>}
                </Btn>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* scorecard rail */}
      <div className="xl:col-span-4 space-y-3.5">
        <Card>
          <SectionHead title="Vendor Scorecard" sub={vendor ? vendor.name : "Select a vendor to preview"} />
          <div className="p-4">
            {vendor ? (
              <div className="space-y-3.5">
                <div>
                  <div className="flex justify-between text-[11px] mb-1"><span className="text-dim">On-time delivery</span><span className="num font-bold text-live">{vendor.onTimeRate.toFixed(1)}%</span></div>
                  <Bar value={vendor.onTimeRate} tone="bg-live" />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-1"><span className="text-dim">Defect rate (target &lt; 1.5%)</span><span className="num font-bold text-danger">{vendor.defectRate.toFixed(1)}%</span></div>
                  <Bar value={Math.min(100, vendor.defectRate * 20)} tone="bg-danger" />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] mb-1"><span className="text-dim">Lead-time adherence</span><span className="num font-bold text-info">±{vendor.ltVariance.toFixed(1)}d</span></div>
                  <Bar value={Math.max(8, 100 - vendor.ltVariance * 30)} tone="bg-info" />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-lg bg-abyss/50 border hairline p-2.5 text-center">
                    <div className="num text-[15px] font-bold">{vendor.orders}</div>
                    <div className="text-[9px] uppercase tracking-wider text-dim">orders YTD</div>
                  </div>
                  <div className="rounded-lg bg-abyss/50 border hairline p-2.5 text-center">
                    <div className="num text-[15px] font-bold">{vendor.leadTimeDays}d</div>
                    <div className="text-[9px] uppercase tracking-wider text-dim">std lead</div>
                  </div>
                </div>
                <p className="text-[10.5px] text-dim border-t hairline pt-2.5">
                  {vendor.contact} · {vendor.email} · {vendor.phone}
                </p>
              </div>
            ) : (
              <EmptyBox msg="Scorecards cover on-time delivery, defect rate and lead-time variance per vendor." />
            )}
          </div>
        </Card>
        <Card>
          <SectionHead title="Draft Basket" sub="Lines staged for this order" />
          <div className="p-3.5 space-y-1.5">
            {lines.length === 0 && <p className="text-[11px] text-dim">Basket empty — add SKUs in step 2.</p>}
            {lines.map((l) => (
              <div key={l.skuId} className="flex items-center justify-between text-[11.5px] border hairline rounded-md px-2.5 py-1.5 bg-abyss/40">
                <span className="truncate text-mist">{skuById(l.skuId)?.name}</span>
                <span className="num font-bold ml-2">{num(l.qty)} · {fm(l.qty * l.unitCost)}</span>
              </div>
            ))}
            {lines.length > 0 && (
              <div className="flex justify-between text-[12.5px] font-bold border-t hairline pt-2 mt-2">
                <span>Total</span><span className="num text-brand">{fm(total)}</span>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ---------------- vendor directory ---------------- */
function Vendors() {
  const vendors = useFlow((s) => s.vendors);
  const pos = useFlow((s) => s.pos);
  const setPoDraft = useFlow((s) => s.setPoDraft);
  const setTab = useFlow((s) => s.setProcTab);

  return (
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
      {vendors.map((v) => {
        const open = pos.filter((p) => p.vendorId === v.id && p.status !== "RECEIVED").length;
        return (
          <Card key={v.id} className="p-4 flex flex-col hover:border-line2 transition-colors">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display font-semibold text-[14.5px] tracking-tight">{v.name}</h3>
                <p className="text-[10.5px] text-dim mt-0.5">{v.contact} · {v.email}</p>
              </div>
              <span className="flex items-center gap-1 text-[11px] num text-brand font-bold"><Star size={11} fill="currentColor" /> {(v.onTimeRate / 20).toFixed(1)}</span>
            </div>
            <div className="space-y-2.5 mt-3.5">
              <div>
                <div className="flex justify-between text-[10.5px] mb-1"><span className="text-dim">On-time delivery</span><span className="num font-bold text-live">{v.onTimeRate.toFixed(1)}%</span></div>
                <Bar value={v.onTimeRate} tone="bg-live" />
              </div>
              <div>
                <div className="flex justify-between text-[10.5px] mb-1"><span className="text-dim">Defect rate</span><span className="num font-bold text-danger">{v.defectRate.toFixed(1)}%</span></div>
                <Bar value={Math.min(100, v.defectRate * 20)} tone="bg-danger" />
              </div>
            </div>
            <div className="flex flex-wrap gap-1 mt-3">
              {v.categories.map((c) => <Badge key={c} tone="slate">{c}</Badge>)}
              <Badge tone="blue">{v.leadTimeDays}D LEAD</Badge>
              {open > 0 && <Badge tone="amber">{open} OPEN PO{open > 1 ? "S" : ""}</Badge>}
            </div>
            <div className="flex items-center justify-between mt-auto pt-3.5">
              <span className="num text-[10.5px] text-dim">{v.orders} orders · LT var ±{v.ltVariance.toFixed(1)}d</span>
              <Btn size="sm" variant="primary" onClick={() => { setPoDraft({ vendorId: v.id, lines: [] }); setTab("wizard"); }}>
                Start PO <ArrowRight size={11} />
              </Btn>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
