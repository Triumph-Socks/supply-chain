import { useMemo, useState } from "react";
import { LOCATIONS, locById } from "../lib/data";
import { onHand, ropFor, stockStatus, useFlow } from "../lib/store";
import { cls, num } from "../lib/format";

type Pt = { x: number; y: number };

const curve = (a: Pt, b: Pt) => {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const k = 0.16;
  return { c: { x: mx - (dy / len) * len * k, y: my + (dx / len) * len * k }, a, b };
};

const qPoint = (a: Pt, c: Pt, b: Pt, t: number): Pt => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y,
});

export function NetworkMap({ onSelectLoc, selected, height = 420 }: {
  onSelectLoc?: (id: string) => void;
  selected?: string | null;
  height?: number;
}) {
  const batches = useFlow((s) => s.batches);
  const shipments = useFlow((s) => s.shipments);

  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);

  const edges = useMemo(() => {
    const es: { from: string; to: string; path: string; c: Pt; a: Pt; b: Pt }[] = [];
    for (const l of LOCATIONS) {
      if (l.type === "RDC") {
        const cw = locById("CW-01")!;
        const { c } = curve(cw, l);
        es.push({ from: "CW-01", to: l.id, path: `M ${cw.x} ${cw.y} Q ${c.x} ${c.y} ${l.x} ${l.y}`, c, a: cw, b: l });
      } else if (l.type === "STORE" && l.rdcId) {
        const rdc = locById(l.rdcId)!;
        const { c } = curve(rdc, l);
        es.push({ from: rdc.id, to: l.id, path: `M ${rdc.x} ${rdc.y} Q ${c.x} ${c.y} ${l.x} ${l.y}`, c, a: rdc, b: l });
      }
    }
    return es;
  }, []);

  const health = useMemo(() => {
    const map = new Map<string, "OK" | "LOW" | "CRITICAL">();
    for (const l of LOCATIONS) {
      let low = 0, crit = 0;
      for (const sku of Array.from(new Set(batches.filter((b) => b.locId === l.id).map((b) => b.skuId)))) {
        const st = stockStatus(onHand(batches, l.id, sku), ropFor(sku, l.type));
        if (st === "CRITICAL") crit++;
        else if (st === "LOW") low++;
      }
      map.set(l.id, crit > 0 ? "CRITICAL" : low > 1 ? "LOW" : "OK");
    }
    return map;
  }, [batches]);

  const moving = shipments.filter((s) => s.status === "IN_TRANSIT" || s.status === "DELIVERED");

  const nodeColor = (id: string) => {
    const h = health.get(id);
    return h === "CRITICAL" ? "var(--color-danger)" : h === "LOW" ? "var(--color-brand)" : "var(--color-live)";
  };

  const hoverLoc = hover ? locById(hover.id) : null;
  const hoverInfo = hoverLoc
    ? {
        oh: onHand(batches, hoverLoc.id),
        incoming: shipments.filter((s) => s.toId === hoverLoc.id && (s.status === "IN_TRANSIT" || s.status === "DELIVERED")).length,
        health: health.get(hoverLoc.id),
      }
    : null;

  return (
    <div className="relative w-full" style={{ height }}>
      <svg viewBox="0 0 1000 560" className="w-full h-full" preserveAspectRatio="xMidYMid meet">
        {/* zone halos */}
        <circle cx="352" cy="290" r="205" fill="none" stroke="var(--color-line)" strokeDasharray="2 6" opacity="0.55" />
        <circle cx="92" cy="282" r="86" fill="none" stroke="var(--color-line)" strokeDasharray="2 6" opacity="0.55" />
        <text x="92" y="392" textAnchor="middle" fill="var(--color-dim)" fontSize="10" letterSpacing="2">CENTRAL HUB</text>
        <text x="352" y="528" textAnchor="middle" fill="var(--color-dim)" fontSize="10" letterSpacing="2">REGIONAL RING</text>
        <text x="812" y="30" textAnchor="middle" fill="var(--color-dim)" fontSize="10" letterSpacing="2">RETAIL GRID</text>

        {/* edges */}
        {edges.map((e) => {
          const active = moving.some((s) => s.fromId === e.from && s.toId === e.to);
          return (
            <g key={e.from + e.to}>
              <path d={e.path} fill="none" stroke={active ? "var(--color-brand)" : "var(--color-line2)"} strokeWidth={active ? 1.8 : 1} opacity={active ? 0.85 : 0.5} strokeDasharray={active ? "7 8" : "1 5"} className={active ? "animate-dashflow" : undefined} />
            </g>
          );
        })}

        {/* freight markers */}
        {moving.map((s) => {
          const e = edges.find((x) => x.from === s.fromId && x.to === s.toId);
          if (!e) return null;
          const p = qPoint(e.a, e.c, e.b, Math.min(1, s.progress / 100));
          return (
            <g key={s.id}>
              <circle cx={p.x} cy={p.y} r="10" fill="var(--color-brand)" opacity="0.14" className="animate-blinker" />
              <circle cx={p.x} cy={p.y} r="4" fill="var(--color-brand)" stroke="var(--color-abyss)" strokeWidth="1.4" />
              <text x={p.x} y={p.y - 10} textAnchor="middle" fill="var(--color-brand)" fontSize="9.5" fontFamily="IBM Plex Mono" fontWeight="600">
                {s.code}
              </text>
            </g>
          );
        })}

        {/* nodes */}
        {LOCATIONS.map((l) => {
          const r = l.type === "CW" ? 22 : l.type === "RDC" ? 16 : 10;
          const col = nodeColor(l.id);
          const isSel = selected === l.id;
          return (
            <g
              key={l.id}
              className="cursor-pointer"
              onMouseEnter={() => setHover({ id: l.id, x: l.x, y: l.y })}
              onMouseLeave={() => setHover(null)}
              onClick={() => onSelectLoc?.(l.id)}
            >
              {(l.type === "CW" || l.type === "RDC") && (
                <circle cx={l.x} cy={l.y} r={r + 7} fill="none" stroke={col} strokeWidth="1" opacity="0.35" className="animate-pingring" style={{ transformOrigin: `${l.x}px ${l.y}px` }} />
              )}
              {isSel && <circle cx={l.x} cy={l.y} r={r + 9} fill="none" stroke="var(--color-info)" strokeWidth="1.6" strokeDasharray="4 4" />}
              {l.type === "CW" ? (
                <rect x={l.x - r} y={l.y - r} width={r * 2} height={r * 2} rx="7" fill="#101828" stroke={col} strokeWidth="2" />
              ) : (
                <circle cx={l.x} cy={l.y} r={r} fill="#101828" stroke={col} strokeWidth={l.type === "RDC" ? 2 : 1.6} />
              )}
              <text x={l.x} y={l.y + 3.5} textAnchor="middle" fill={col} fontSize={l.type === "STORE" ? 7.5 : 9} fontFamily="IBM Plex Mono" fontWeight="700">
                {l.type === "CW" ? "CW" : l.short.replace("RDC-", "R")}
              </text>
              <text x={l.x} y={l.y + r + 13} textAnchor="middle" fill="var(--color-mist)" fontSize="10" fontWeight="600" fontFamily="IBM Plex Sans">
                {l.short}
              </text>
            </g>
          );
        })}
      </svg>

      {/* legend */}
      <div className="absolute bottom-2 left-2 flex items-center gap-3 text-[10px] text-dim bg-abyss/60 border hairline rounded-md px-2.5 py-1.5 backdrop-blur">
        <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full bg-live inline-block" />Healthy</span>
        <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full bg-brand inline-block" />Below ROP</span>
        <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full bg-danger inline-block" />Critical</span>
        <span className="flex items-center gap-1.5"><i className="w-2.5 h-[3px] bg-brand inline-block rounded" />Freight in transit</span>
      </div>

      {/* tooltip */}
      {hover && hoverLoc && hoverInfo && (
        <div
          className="absolute pointer-events-none z-10 card px-3 py-2 shadow-xl shadow-black/50 min-w-[168px]"
          style={{
            left: `${(hover.x / 1000) * 100}%`,
            top: `${(hover.y / 560) * 100}%`,
            transform: hover.x > 700 ? "translate(-108%, -115%)" : "translate(10px, -115%)",
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="font-display font-semibold text-[12px]">{hoverLoc.name}</span>
            <span className={cls("text-[9px] font-bold uppercase tracking-wider", hoverInfo.health === "OK" ? "text-live" : hoverInfo.health === "LOW" ? "text-brand" : "text-danger")}>
              {hoverInfo.health}
            </span>
          </div>
          <div className="text-[10.5px] text-dim mt-0.5">{hoverLoc.type === "STORE" ? "Retail outlet" : hoverLoc.type === "RDC" ? "Regional DC" : "Central warehouse"} · {hoverLoc.city}</div>
          <div className="flex gap-4 mt-1.5">
            <div><span className="num text-[13px] font-semibold text-fog">{num(hoverInfo.oh)}</span><span className="text-[9.5px] text-dim block">units on hand</span></div>
            <div><span className="num text-[13px] font-semibold text-brand">{hoverInfo.incoming}</span><span className="text-[9.5px] text-dim block">inbound loads</span></div>
          </div>
        </div>
      )}
    </div>
  );
}
