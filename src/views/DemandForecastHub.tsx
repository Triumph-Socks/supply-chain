import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, BrainCircuit, Megaphone, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { LOCATIONS, SKUS, histFor, locById, skuById } from "../lib/data";
import { onHand, useFlow } from "../lib/store";
import { cls, fm, hhmmss, num } from "../lib/format";
import { Badge, Btn, Card, SectionHead, Bar } from "../components/ui";

const DAY = 86_400_000;

export function DemandForecastHub() {
  const stores = LOCATIONS.filter((l) => l.type === "STORE");
  const [storeId, setStoreId] = useState("S-04");
  const [skuId, setSkuId] = useState("SKU-0101");
  const [promo, setPromo] = useState(true);

  const batches = useFlow((s) => s.batches);
  const shipments = useFlow((s) => s.shipments);
  const liveSales = useFlow((s) => s.liveSales);
  const salesToday = useFlow((s) => s.salesToday);
  const createTransfer = useFlow((s) => s.createTransfer);

  const sku = skuById(skuId)!;
  const store = locById(storeId)!;

  const model = useMemo(() => {
    const hist = histFor(storeId, skuId);
    const last14 = hist.slice(-14);
    const mean = last14.reduce((a, b) => a + b, 0) / 14;
    // trend via least squares on last 21
    const wnd = hist.slice(-21);
    const n = wnd.length;
    const xm = (n - 1) / 2;
    const ym = wnd.reduce((a, b) => a + b, 0) / n;
    const slope = wnd.reduce((a, y, i) => a + (i - xm) * (y - ym), 0) / Math.max(1, wnd.reduce((a, _, i) => a + (i - xm) ** 2, 0));
    // weekday seasonality
    const dowSum = Array(7).fill(0); const dowN = Array(7).fill(0);
    hist.forEach((v, i) => {
      const d = new Date(Date.now() - (hist.length - 1 - i) * DAY).getDay();
      dowSum[d] += v; dowN[d] += 1;
    });
    const overall = hist.reduce((a, b) => a + b, 0) / hist.length || 1;
    const season = dowSum.map((s, i) => (dowN[i] ? s / dowN[i] / overall : 1));
    const std = Math.sqrt(last14.reduce((a, v) => a + (v - mean) ** 2, 0) / 14);
    const fc: { d: number; v: number; lo: number; hi: number; dow: number }[] = [];
    for (let d = 1; d <= 14; d++) {
      const dow = new Date(Date.now() + d * DAY).getDay();
      const promoF = promo && d >= 5 && d <= 9 ? 1.32 : 1;
      const v = Math.max(0, (mean + slope * d) * season[dow] * promoF);
      const band = 1.28 * std * Math.sqrt(d / 7 + 0.55);
      fc.push({ d, v, lo: Math.max(0, v - band), hi: v + band, dow });
    }
    const mape = last14.reduce((a, v, i) => a + Math.abs(v - (mean + slope * (i - 7))) / Math.max(1, v), 0) / 14;
    const accuracy = Math.max(72, Math.min(98.4, 100 - mape * 100));
    return { hist, fc, mean, slope, std, accuracy, season };
  }, [storeId, skuId, promo]);

  const oh = onHand(batches, storeId, skuId);
  const incoming = shipments
    .filter((s) => s.toId === storeId && (s.status === "IN_TRANSIT" || s.status === "DELIVERED" || s.status === "PICKED" || s.status === "PLACED"))
    .reduce((a, s) => a + s.lines.filter((l) => l.skuId === skuId).reduce((x, l) => x + l.qty, 0), 0);
  const lead = sku.leadTimeDays;
  const needCover = model.fc.slice(0, Math.min(14, lead + 3)).reduce((a, f) => a + f.v, 0) * 1.15;
  const recommended = Math.max(0, Math.ceil(needCover - oh - incoming));
  const coverDays = oh / Math.max(0.1, model.mean);

  const send = () => {
    const src = store.rdcId ?? "RDC-C";
    const avail = onHand(batches, src, skuId);
    const qty = Math.min(recommended, avail);
    if (qty <= 0) return;
    createTransfer({ fromId: src, toId: storeId, skuId, qty });
  };

  /* chart geometry */
  const W = 720, H = 240, PAD = 10;
  const all = [...model.hist, ...model.fc.map((f) => f.hi)];
  const maxY = Math.max(...all, 1) * 1.08;
  const N = model.hist.length + model.fc.length;
  const px = (i: number) => PAD + (i / (N - 1)) * (W - PAD * 2);
  const py = (v: number) => H - 24 - (v / maxY) * (H - 44);
  const histPath = model.hist.map((v, i) => `${i === 0 ? "M" : "L"}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" ");
  const fcPath = model.fc.map((f, i) => `${i === 0 ? "M" : "L"}${px(model.hist.length + i).toFixed(1)},${py(f.v).toFixed(1)}`).join(" ");
  const bandPath =
    model.fc.map((f, i) => `${i === 0 ? "M" : "L"}${px(model.hist.length + i).toFixed(1)},${py(f.hi).toFixed(1)}`).join(" ") +
    [...model.fc].reverse().map((f, i) => `L${px(N - 1 - i).toFixed(1)},${py(f.lo).toFixed(1)}`).join(" ") + " Z";
  const todayX = px(model.hist.length - 1);

  const trendUp = model.slope >= 0;
  const peakDow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][model.season.indexOf(Math.max(...model.season))];

  return (
    <div className="space-y-3.5 max-w-[1500px] mx-auto">
      {/* header selectors */}
      <Card className="p-3 flex flex-wrap items-center gap-2.5">
        <BrainCircuit size={16} className="text-brand" />
        <span className="text-[12px] font-semibold text-mist">Forecast engine ·</span>
        <span className="text-[11px] text-dim">velocity × seasonality × promo uplift</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)} className="h-9 px-2.5 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60">
            {stores.map((s) => <option key={s.id} value={s.id}>{s.short} — {s.name}</option>)}
          </select>
          <select value={skuId} onChange={(e) => setSkuId(e.target.value)} className="h-9 px-2.5 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60">
            {SKUS.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </select>
          <button
            onClick={() => setPromo(!promo)}
            className={cls("h-9 px-3 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors", promo ? "border-brand/60 bg-brand/10 text-brand" : "hairline text-mist hover:text-fog")}
          >
            <Megaphone size={13} /> Promo wk (days 5–9)
          </button>
        </div>
      </Card>

      <div className="grid xl:grid-cols-12 gap-3.5">
        {/* forecast chart */}
        <Card className="xl:col-span-8">
          <SectionHead
            title={`${sku.name} — ${store.name}`}
            sub="42-day sales history · 14-day probabilistic forecast (80% band)"
            right={
              <>
                <Badge tone="teal">ACC {model.accuracy.toFixed(1)}%</Badge>
                <Badge tone={trendUp ? "amber" : "blue"}>
                  {trendUp ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                  {trendUp ? "RISING" : "COOLING"}
                </Badge>
              </>
            }
          />
          <div className="p-3">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
              {/* gridlines */}
              {[0.25, 0.5, 0.75, 1].map((f) => (
                <line key={f} x1={PAD} x2={W - PAD} y1={py(maxY * f)} y2={py(maxY * f)} stroke="var(--color-line)" strokeDasharray="3 5" strokeWidth="1" />
              ))}
              {[0.25, 0.5, 0.75, 1].map((f) => (
                <text key={f} x={W - PAD} y={py(maxY * f) - 4} textAnchor="end" fontSize="9" fill="var(--color-dim)" fontFamily="IBM Plex Mono">
                  {Math.round(maxY * f)}
                </text>
              ))}
              {/* promo window */}
              {promo && (
                <rect x={px(model.hist.length + 4)} y={16} width={px(model.hist.length + 8) - px(model.hist.length + 4)} height={H - 40} fill="var(--color-brand)" opacity="0.05" rx="4" />
              )}
              {/* confidence band + forecast */}
              <path d={bandPath} fill="var(--color-brand)" opacity="0.1" />
              <path d={fcPath} fill="none" stroke="var(--color-brand)" strokeWidth="2" strokeDasharray="6 5" />
              {/* history */}
              <path d={histPath} fill="none" stroke="var(--color-live)" strokeWidth="2" />
              {/* today divider */}
              <line x1={todayX} x2={todayX} y1={12} y2={H - 22} stroke="var(--color-info)" strokeWidth="1.2" strokeDasharray="4 4" />
              <text x={todayX} y={H - 8} textAnchor="middle" fontSize="9.5" fill="var(--color-info)" fontFamily="IBM Plex Mono" fontWeight="700">TODAY</text>
              <text x={todayX + 8} y={24} fontSize="9" fill="var(--color-brand)" fontFamily="IBM Plex Mono">{promo ? "PROMO WK" : "+14d horizon"}</text>
              {/* weekday ticks */}
              {model.fc.filter((f) => f.dow === 6 || f.dow === 0).map((f) => (
                <text key={f.d} x={px(model.hist.length + f.d - 1)} y={H - 8} textAnchor="middle" fontSize="8.5" fill="var(--color-dim)" fontFamily="IBM Plex Mono">
                  {f.dow === 6 ? "SAT" : "SUN"}
                </text>
              ))}
            </svg>
            <div className="flex items-center gap-4 px-2 text-[10.5px] text-dim">
              <span className="flex items-center gap-1.5"><i className="w-4 h-[2.5px] bg-live inline-block rounded" /> Actual sales</span>
              <span className="flex items-center gap-1.5"><i className="w-4 h-[2.5px] bg-brand inline-block rounded" style={{ borderTop: "2px dashed" }} /> Forecast</span>
              <span className="flex items-center gap-1.5"><i className="w-3 h-3 bg-brand/15 inline-block rounded-sm" /> 80% confidence</span>
              <span className="ml-auto num">σ {model.std.toFixed(1)} · slope {model.slope >= 0 ? "+" : ""}{model.slope.toFixed(2)}/d · peak {peakDow}</span>
            </div>
          </div>
        </Card>

        {/* replenishment recommendation */}
        <div className="xl:col-span-4 space-y-3.5">
          <Card className="relative overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-[3px] bg-brand/70" />
            <SectionHead title="Replenishment Plan" sub="AI-proposed transfer to protect service level" />
            <div className="p-4">
              <div className="rounded-xl bg-abyss/60 border hairline p-4 text-center">
                <div className="num text-[34px] font-bold text-brand leading-none text-glow-amber">{num(recommended)}</div>
                <div className="text-[10.5px] uppercase tracking-wider text-dim font-semibold mt-1.5">{sku.unit} recommended · {locById(store.rdcId ?? "")?.short} → {store.short}</div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                <div className="rounded-lg border hairline py-2">
                  <div className={cls("num text-[14px] font-bold", coverDays < 7 ? "text-danger" : coverDays < 14 ? "text-brand" : "text-live")}>{coverDays.toFixed(1)}d</div>
                  <div className="text-[8.5px] uppercase tracking-wider text-dim">cover left</div>
                </div>
                <div className="rounded-lg border hairline py-2">
                  <div className="num text-[14px] font-bold text-fog">{num(oh)}</div>
                  <div className="text-[8.5px] uppercase tracking-wider text-dim">on hand</div>
                </div>
                <div className="rounded-lg border hairline py-2">
                  <div className="num text-[14px] font-bold text-info">+{num(incoming)}</div>
                  <div className="text-[8.5px] uppercase tracking-wider text-dim">inbound</div>
                </div>
              </div>
              <p className="text-[10.5px] text-dim mt-3 leading-relaxed">
                Sized for {lead + 3}-day demand at 115% of forecast{promo ? " including the promo uplift window" : ""}. Committing raises a transfer order with FEFO picking at {locById(store.rdcId ?? "")?.short}.
              </p>
              <Btn variant="primary" className="w-full mt-3" onClick={send} disabled={recommended <= 0}>
                <Zap size={13} /> {recommended > 0 ? "Commit transfer order" : "Stock position healthy"}
              </Btn>
            </div>
          </Card>

          <Card>
            <SectionHead title="Model Inputs" sub="Signal weights for this prediction" />
            <div className="p-4 space-y-3">
              {[
                ["Sales velocity (28d)", 58, "bg-live"],
                ["Weekly seasonality", 26, "bg-info"],
                ["Promo calendar", promo ? 12 : 0, "bg-brand"],
                ["Trend drift", 4, "bg-danger"],
              ].map(([label, w, tone]) => (
                <div key={label as string}>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="text-dim">{label}</span><span className="num font-bold text-fog">{w}%</span>
                  </div>
                  <Bar value={w as number} tone={tone as string} />
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* POS stream */}
      <Card>
        <SectionHead
          title="POS Integration Stream"
          sub="Live till receipts depleting store stock in real time — inventory adjusts on every sale"
          right={
            <span className="text-[11px] num text-live font-bold flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-live animate-blinker" /> {fm(salesToday)} today
            </span>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b hairline bg-abyss/40 text-[10px] uppercase tracking-wider text-dim">
                <th className="px-4 py-2.5 font-bold">Time</th>
                <th className="px-4 py-2.5 font-bold">Outlet</th>
                <th className="px-4 py-2.5 font-bold">SKU</th>
                <th className="px-4 py-2.5 font-bold text-right">Qty</th>
                <th className="px-4 py-2.5 font-bold text-right">Value</th>
                <th className="px-4 py-2.5 font-bold">Stock action</th>
              </tr>
            </thead>
            <tbody>
              {liveSales.slice(0, 9).map((sl, i) => (
                <motion.tr
                  key={sl.id}
                  initial={i === 0 ? { opacity: 0, backgroundColor: "rgba(43,212,167,0.12)" } : false}
                  animate={{ opacity: 1, backgroundColor: "rgba(43,212,167,0)" }}
                  transition={{ duration: 1.4 }}
                  className="border-b hairline-soft"
                >
                  <td className="px-4 py-2 num text-[11.5px] text-mist">{hhmmss(sl.ts)}</td>
                  <td className="px-4 py-2 text-[12px] font-semibold">{locById(sl.storeId)?.short}</td>
                  <td className="px-4 py-2 text-[12px] text-mist truncate max-w-[280px]">{skuById(sl.skuId)?.name}</td>
                  <td className="px-4 py-2 num text-[12px] font-bold text-right text-fog">−{num(sl.qty)}</td>
                  <td className="px-4 py-2 num text-[12px] text-right text-live font-semibold">{fm(sl.value)}</td>
                  <td className="px-4 py-2"><Badge tone="teal">FEFO DEDUCTED</Badge></td>
                </motion.tr>
              ))}
              {liveSales.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-[11.5px] text-dim">Waiting for the first till receipt… the POS stream syncs every few seconds.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
