import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { PackageCheck, PackageOpen, ScanBarcode, Send, Truck, WifiOff, Zap } from "lucide-react";
import { LOCATIONS, SKUS, locById, skuById } from "../lib/data";
import { useFlow } from "../lib/store";
import { cls, hhmmss, num } from "../lib/format";
import type { ScanMode } from "../lib/types";
import { Badge, Btn, Modal } from "./ui";

const MODES: { id: ScanMode; label: string; icon: typeof Send; hint: string }[] = [
  { id: "RECEIVE", label: "Receive", icon: PackageOpen, hint: "Inbound GRN booking" },
  { id: "PICK", label: "Pick", icon: PackageCheck, hint: "FEFO wave picking" },
  { id: "PACK", label: "Pack", hint: "Carton consolidation", icon: ScanBarcode },
  { id: "DISPATCH", label: "Dispatch", icon: Truck, hint: "Dock-out confirmation" },
];

interface Hit { skuId: string; ean: string; ts: number }
interface LogItem { id: number; mode: ScanMode; skuId: string; locId: string; qty: number; ts: number; offline: boolean }

export function ScannerModal() {
  const open = useFlow((s) => s.scannerOpen);
  const setOpen = useFlow((s) => s.openScanner);
  const online = useFlow((s) => s.online);
  const applyScan = useFlow((s) => s.applyScan);
  const toast = useFlow((s) => s.toast);

  const [mode, setMode] = useState<ScanMode>("RECEIVE");
  const [locId, setLocId] = useState("CW-01");
  const [qty, setQty] = useState(12);
  const [hit, setHit] = useState<Hit | null>(null);
  const [flash, setFlash] = useState(0);
  const [manual, setManual] = useState("");
  const [log, setLog] = useState<LogItem[]>([]);
  const idRef = useRef(1);

  const detect = (skuId?: string) => {
    const sku = skuId ? skuById(skuId) : SKUS[Math.floor(Math.random() * SKUS.length)];
    if (!sku) return;
    setHit({ skuId: sku.id, ean: sku.ean, ts: Date.now() });
    setFlash((f) => f + 1);
  };

  /* simulated auto-detection while the modal is open */
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => detect(), 3200);
    const first = setTimeout(() => detect(), 700);
    return () => { clearInterval(t); clearTimeout(first); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const confirm = () => {
    if (!hit) return;
    applyScan({ mode, skuId: hit.skuId, locId, qty });
    setLog((l) => [{ id: idRef.current++, mode, skuId: hit.skuId, locId, qty, ts: Date.now(), offline: !online }, ...l].slice(0, 7));
    setHit(null);
  };

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const q = manual.trim().toLowerCase();
    const found = SKUS.find((s) => s.ean === q || s.code.toLowerCase() === q || s.name.toLowerCase().includes(q));
    if (found) {
      detect(found.id);
      setManual("");
    } else {
      toast("error", `No SKU matches "${manual}" — try a code like SKU-0101`);
    }
  };

  const hitSku = hit ? skuById(hit.skuId) : null;

  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Barcode / QR Scanner" sub="Camera capture · receiving, picking, packing, dispatch" wide>
      <div className="grid md:grid-cols-[1.15fr_1fr] gap-5">
        {/* viewport */}
        <div>
          <div className="relative aspect-[4/3] rounded-xl overflow-hidden border hairline bg-abyss">
            <div className="absolute inset-0" style={{ background: "radial-gradient(420px 300px at 50% 42%, rgba(88,166,255,0.08), transparent 70%), repeating-linear-gradient(0deg, rgba(255,255,255,0.015) 0 1px, transparent 1px 3px)" }} />
            {/* corner brackets */}
            {[
              "top-3 left-3 border-t-2 border-l-2",
              "top-3 right-3 border-t-2 border-r-2",
              "bottom-3 left-3 border-b-2 border-l-2",
              "bottom-3 right-3 border-b-2 border-r-2",
            ].map((c) => (
              <span key={c} className={cls("absolute w-8 h-8 border-brand/80 rounded-sm", c)} />
            ))}
            {/* laser */}
            <div className="absolute left-[8%] right-[8%] h-[2px] bg-brand shadow-[0_0_18px_rgba(255,178,36,0.9)] animate-scanline" />
            {/* detection flash */}
            <AnimatePresence>
              {hit && (
                <motion.div
                  key={flash}
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <div className="rounded-lg border-2 border-live bg-abyss/85 px-5 py-3 text-center shadow-[0_0_30px_rgba(43,212,167,0.35)]">
                    <Zap size={16} className="text-live mx-auto mb-1" />
                    <div className="num text-[13px] font-semibold text-live">{hit.ean}</div>
                    <div className="text-[11px] text-mist mt-0.5 max-w-[220px]">{hitSku?.name}</div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2">
              <Badge tone={online ? "teal" : "red"}>{online ? "CAM · LIVE" : "CAM · BUFFERED"}</Badge>
            </div>
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[10px] text-dim num tracking-wider">
              ISO 15420 · EAN-13 / QR · {hhmmss(Date.now())}
            </div>
          </div>

          {!online && (
            <div className="mt-2.5 flex items-center gap-2 text-[11.5px] text-brand bg-brand/8 border border-brand/30 rounded-lg px-3 py-2">
              <WifiOff size={13} /> Offline — confirmed scans are written to IndexedDB and sync on reconnect.
            </div>
          )}

          <form onSubmit={submitManual} className="mt-3 flex gap-2">
            <input
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="Manual entry — EAN, SKU code or name…"
              className="flex-1 h-9 px-3 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60 placeholder:text-dim"
            />
            <Btn type="submit" variant="primary">Locate</Btn>
          </form>
          <button onClick={() => detect()} className="mt-2 text-[11px] text-dim hover:text-brand cursor-pointer inline-flex items-center gap-1">
            <ScanBarcode size={12} /> Force a camera detection (simulated)
          </button>
        </div>

        {/* controls */}
        <div className="flex flex-col">
          <div className="grid grid-cols-4 gap-1.5">
            {MODES.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  onClick={() => setMode(m.id)}
                  className={cls(
                    "rounded-lg border px-1 py-2.5 flex flex-col items-center gap-1.5 transition-all cursor-pointer",
                    mode === m.id ? "border-brand/60 bg-brand/10 text-brand" : "hairline text-mist hover:text-fog hover:bg-raise/50",
                  )}
                >
                  <Icon size={15} />
                  <span className="text-[10.5px] font-bold">{m.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[10.5px] text-dim mt-1.5">{MODES.find((m) => m.id === mode)?.hint}</p>

          <label className="text-[10.5px] uppercase tracking-wider text-dim font-semibold mt-3.5 mb-1.5">Location</label>
          <select
            value={locId}
            onChange={(e) => setLocId(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60"
          >
            {LOCATIONS.map((l) => (
              <option key={l.id} value={l.id}>{l.short} — {l.name}</option>
            ))}
          </select>

          {/* confirmed scan composer */}
          <div className={cls("mt-3.5 rounded-xl border p-3.5 flex-1 transition-colors", hit ? "border-live/40 bg-live/5" : "border-dashed hairline")}>
            {hit && hitSku ? (
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display font-semibold text-[13.5px]">{hitSku.name}</div>
                    <div className="num text-[10.5px] text-dim mt-0.5">{hitSku.code} · EAN {hit.ean} · {locById(locId)?.short}</div>
                  </div>
                  <Badge tone="teal">DECODED</Badge>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <span className="text-[11px] text-mist font-semibold">Qty</span>
                  <div className="flex items-center border hairline rounded-lg overflow-hidden">
                    <button onClick={() => setQty((q) => Math.max(1, q - 6))} className="px-2.5 h-8 hover:bg-raise text-mist cursor-pointer font-bold">−</button>
                    <input
                      value={qty}
                      onChange={(e) => setQty(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-14 h-8 bg-transparent text-center num text-[13px] outline-none"
                    />
                    <button onClick={() => setQty((q) => q + 6)} className="px-2.5 h-8 hover:bg-raise text-mist cursor-pointer font-bold">+</button>
                  </div>
                  <span className="text-[10.5px] text-dim">{hitSku.unit}</span>
                  <Btn variant={mode === "RECEIVE" ? "live" : "primary"} className="ml-auto" onClick={confirm}>
                    Confirm {mode.toLowerCase()}
                  </Btn>
                </div>
              </div>
            ) : (
              <div className="h-full min-h-[92px] flex flex-col items-center justify-center text-center">
                <ScanBarcode size={20} className="text-dim mb-2" />
                <p className="text-[11.5px] text-dim">Awaiting barcode… point the camera at a carton label<br />or force a detection below the viewport.</p>
              </div>
            )}
          </div>

          {/* session log */}
          <div className="mt-3.5">
            <div className="text-[10.5px] uppercase tracking-wider text-dim font-semibold mb-1.5">Session log · {num(log.reduce((a, l) => a + l.qty, 0))} units</div>
            <div className="space-y-1">
              <AnimatePresence initial={false}>
                {log.length === 0 && <p className="text-[11px] text-dim italic">No scans confirmed yet this session.</p>}
                {log.map((l) => (
                  <motion.div
                    key={l.id}
                    initial={{ opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="flex items-center gap-2 text-[11px] bg-abyss/50 border hairline rounded-md px-2.5 py-1.5"
                  >
                    <Badge tone={l.offline ? "amber" : "teal"}>{l.mode}</Badge>
                    <span className="flex-1 truncate text-mist">{skuById(l.skuId)?.name}</span>
                    <span className="num text-fog font-semibold">×{l.qty}</span>
                    <span className="num text-dim">{l.offline ? "queued" : locById(l.locId)?.short}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
