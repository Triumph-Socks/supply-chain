import { useEffect, useState, type ReactNode } from "react";
import {
  Boxes, LayoutDashboard, LineChart, RefreshCw, ScanBarcode, ShoppingCart, Truck, Wifi, WifiOff,
} from "lucide-react";
import { motion } from "framer-motion";
import { useFlow } from "../lib/store";
import { cls, hhmmss } from "../lib/format";
import type { ViewId } from "../lib/types";
import { LiveDot, ToastHost } from "./ui";

const NAV: { id: ViewId; label: string; icon: typeof Boxes; desc: string }[] = [
  { id: "dashboard", label: "Control Tower", icon: LayoutDashboard, desc: "Live network pulse across 14 nodes" },
  { id: "inventory", label: "Inventory Hub", icon: Boxes, desc: "Multi-echelon stock matrix · FEFO ledger" },
  { id: "fleet", label: "Fleet & Distribution", icon: Truck, desc: "Transit pipeline, routes and delivery execution" },
  { id: "procurement", label: "Procurement & GRN", icon: ShoppingCart, desc: "Vendor POs, auto-replenishment, goods receipt" },
  { id: "forecast", label: "Demand Forecast", icon: LineChart, desc: "POS velocity · predictive replenishment" },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-4 h-14 border-b hairline">
      <svg width="30" height="30" viewBox="0 0 32 32" className="shrink-0">
        <path d="M16 2 28 9v14L16 30 4 23V9z" fill="#101828" stroke="#ffb224" strokeWidth="2" />
        <path d="M10 19v-6l6-4 6 4v6" fill="none" stroke="#2bd4a7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="leading-none">
        <div className="font-display font-bold text-[16px] tracking-tight">
          Retail<span className="text-brand">Flow</span>
        </div>
        <div className="text-[9.5px] uppercase tracking-[0.18em] text-dim mt-1">Supply Chain OS</div>
      </div>
    </div>
  );
}

function LinkStatus() {
  const [lat, setLat] = useState(42);
  useEffect(() => {
    const t = setInterval(() => setLat(28 + Math.floor(Math.random() * 34)), 2400);
    return () => clearInterval(t);
  }, []);
  const online = useFlow((s) => s.online);
  return (
    <div className="mx-4 mb-3 rounded-lg border hairline bg-abyss/40 px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10.5px] uppercase tracking-wider text-dim font-semibold">SSE Telemetry</span>
        {online ? <LiveDot /> : <span className="w-2 h-2 rounded-full bg-danger" />}
      </div>
      <div className="flex items-center justify-between mt-1.5">
        <span className={cls("text-[11.5px] font-semibold", online ? "text-live" : "text-danger")}>
          {online ? "Connected" : "Link down"}
        </span>
        <span className="num text-[10.5px] text-dim">{online ? `${lat} ms` : "—"}</span>
      </div>
      <div className="text-[10px] text-dim mt-1 num">v2.4.1 · region eu-west</div>
    </div>
  );
}

function Clock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="text-right leading-none hidden md:block">
      <div className="num text-[15px] font-semibold text-fog">{hhmmss(now)}</div>
      <div className="text-[9.5px] uppercase tracking-[0.16em] text-dim mt-1">
        {new Date(now).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })} · UTC{-(new Date().getTimezoneOffset() / 60) >= 0 ? "+" : ""}{-(new Date().getTimezoneOffset() / 60)}
      </div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const view = useFlow((s) => s.view);
  const setView = useFlow((s) => s.setView);
  const openScanner = useFlow((s) => s.openScanner);
  const online = useFlow((s) => s.online);
  const setOnline = useFlow((s) => s.setOnline);
  const queued = useFlow((s) => s.queuedCount);
  const flushQueue = useFlow((s) => s.flushQueue);
  const suggestions = useFlow((s) => s.suggestions);
  const grnPending = useFlow((s) => s.pos.filter((p) => p.status === "IN_TRANSIT").length);
  const toasts = useFlow((s) => s.toasts);
  const dismissToast = useFlow((s) => s.dismissToast);

  const active = NAV.find((n) => n.id === view)!;

  return (
    <div className="flex h-screen overflow-hidden">
      {/* -------- sidebar -------- */}
      <aside className="w-[218px] shrink-0 border-r hairline bg-panel/60 backdrop-blur flex flex-col">
        <Brand />
        <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
          {NAV.map((n) => {
            const Icon = n.icon;
            const isActive = view === n.id;
            const badge = n.id === "dashboard" ? suggestions.length : n.id === "procurement" ? grnPending : 0;
            return (
              <button
                key={n.id}
                onClick={() => setView(n.id)}
                className={cls(
                  "w-full flex items-center gap-2.5 px-3 h-10 rounded-lg text-[12.5px] font-semibold transition-all duration-150 cursor-pointer relative",
                  isActive ? "bg-raise text-fog" : "text-mist hover:text-fog hover:bg-raise/50",
                )}
              >
                {isActive && (
                  <motion.span layoutId="nav-rail" className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-brand" />
                )}
                <Icon size={16} className={isActive ? "text-brand" : ""} />
                <span className="flex-1 text-left">{n.label}</span>
                {badge > 0 && (
                  <span className={cls(
                    "num text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center",
                    n.id === "procurement" ? "bg-info/15 text-info" : "bg-brand/15 text-brand",
                  )}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <LinkStatus />
      </aside>

      {/* -------- main column -------- */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 shrink-0 border-b hairline bg-panel/50 backdrop-blur flex items-center justify-between px-4 gap-3">
          <div className="min-w-0">
            <h1 className="font-display font-bold text-[15.5px] tracking-tight leading-none truncate">{active.label}</h1>
            <p className="text-[10.5px] text-dim mt-1 truncate">{active.desc}</p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {/* offline toggle */}
            <button
              onClick={() => setOnline(!online)}
              className={cls(
                "flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer",
                online ? "border-line2 text-mist hover:text-fog" : "border-danger/50 bg-danger/10 text-danger",
              )}
              title="Simulate field connectivity loss"
            >
              {online ? <Wifi size={13} /> : <WifiOff size={13} />}
              <span className="hidden lg:inline">{online ? "Online" : "Offline"}</span>
            </button>

            {/* sync chip */}
            <button
              onClick={() => queued > 0 && online && flushQueue()}
              className={cls(
                "flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors",
                queued > 0
                  ? online
                    ? "border-live/50 bg-live/10 text-live cursor-pointer hover:bg-live/20"
                    : "border-brand/50 bg-brand/10 text-brand animate-blinker"
                  : "border-line2 text-dim",
              )}
              title={queued ? "Sync offline queue" : "Offline queue empty"}
            >
              <RefreshCw size={13} className={queued > 0 && online ? "animate-spin" : ""} style={{ animationDuration: "2.4s" }} />
              <span className="num">{queued}</span>
              <span className="hidden lg:inline">queued</span>
            </button>

            <button
              onClick={() => openScanner(true)}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-brand text-abyss text-[11.5px] font-bold hover:bg-[#ffc14d] transition-colors shadow-[0_2px_12px_rgba(255,178,36,0.3)] cursor-pointer active:scale-95"
            >
              <ScanBarcode size={14} />
              Scan
            </button>
            <div className="w-px h-6 bg-line mx-0.5" />
            <Clock />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4">{children}</main>
      </div>

      <ToastHost toasts={toasts} dismiss={dismissToast} />
    </div>
  );
}
