import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle, Check, Info, X } from "lucide-react";
import type { ReactNode } from "react";
import { cls } from "../lib/format";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cls("card", className)}>{children}</div>;
}

export function SectionHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5 border-b hairline">
      <div>
        <h2 className="font-display font-semibold text-[15px] tracking-tight text-fog leading-tight">{title}</h2>
        {sub && <p className="text-[11.5px] text-dim mt-0.5">{sub}</p>}
      </div>
      {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
    </div>
  );
}

const tones: Record<string, string> = {
  amber: "bg-brand/12 text-brand border-brand/30",
  teal: "bg-live/12 text-live border-live/30",
  red: "bg-danger/12 text-danger border-danger/30",
  blue: "bg-info/12 text-info border-info/30",
  slate: "bg-raise/60 text-mist border-line2",
};

export function Badge({ tone = "slate", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  return (
    <span className={cls("inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] border text-[10.5px] font-semibold uppercase tracking-wide leading-none", tones[tone], className)}>
      {children}
    </span>
  );
}

const statusTone: Record<string, keyof typeof tones> = {
  PLACED: "slate", PICKED: "amber", IN_TRANSIT: "blue", DELIVERED: "teal", VERIFIED: "teal",
  DRAFT: "slate", SENT: "amber", RECEIVED: "teal",
  OK: "teal", LOW: "amber", CRITICAL: "red", OVER: "blue",
};

export function StatusPill({ status }: { status: string }) {
  const tone = statusTone[status] ?? "slate";
  const dot =
    tone === "teal" ? "bg-live" : tone === "amber" ? "bg-brand" : tone === "red" ? "bg-danger" : tone === "blue" ? "bg-info" : "bg-dim";
  return (
    <span className={cls("inline-flex items-center gap-1.5 px-2 py-[3px] rounded-full border text-[10.5px] font-semibold tracking-wide leading-none", tones[tone])}>
      <span className={cls("w-1.5 h-1.5 rounded-full", dot, (status === "IN_TRANSIT" || status === "PICKED") && "animate-blinker")} />
      {status.replace("_", " ")}
    </span>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cls("relative inline-flex w-2 h-2", className)}>
      <span className="absolute inline-flex w-full h-full rounded-full bg-live animate-pingring" />
      <span className="relative inline-flex w-2 h-2 rounded-full bg-live" />
    </span>
  );
}

export function Spark({ data, w = 96, h = 30, stroke = "var(--color-live)", fill = true }: { data: number[]; w?: number; h?: number; stroke?: string; fill?: boolean }) {
  if (!data.length) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - 3 - ((v - min) / span) * (h - 6)}`);
  const last = pts[pts.length - 1].split(",");
  return (
    <svg width={w} height={h} className="overflow-visible">
      {fill && (
        <polygon points={`0,${h} ${pts.join(" ")} ${w},${h}`} fill={stroke} opacity={0.09} />
      )}
      <polyline points={pts.join(" ")} fill="none" stroke={stroke} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.4} fill={stroke} />
    </svg>
  );
}

export function Bar({ value, tone = "bg-live", className, track = "bg-raise" }: { value: number; tone?: string; className?: string; track?: string }) {
  return (
    <div className={cls("h-1.5 rounded-full overflow-hidden", track, className)}>
      <motion.div
        className={cls("h-full rounded-full", tone)}
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        transition={{ type: "spring", stiffness: 90, damping: 20 }}
      />
    </div>
  );
}

const btnBase = "inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-all duration-150 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none cursor-pointer";
const btnVariants = {
  primary: "bg-brand text-abyss hover:bg-[#ffc14d] shadow-[0_2px_14px_rgba(255,178,36,0.25)]",
  live: "bg-live/15 text-live border border-live/40 hover:bg-live/25",
  outline: "border border-line2 text-mist hover:text-fog hover:border-dim bg-panel2/50",
  ghost: "text-mist hover:text-fog hover:bg-raise/70",
  danger: "bg-danger/15 text-danger border border-danger/40 hover:bg-danger/25",
};
const btnSizes = {
  sm: "text-[11.5px] px-2.5 h-7",
  md: "text-[12.5px] px-3.5 h-9",
};

export function Btn({
  variant = "outline", size = "md", className, children, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof btnVariants; size?: keyof typeof btnSizes }) {
  return (
    <button className={cls(btnBase, btnVariants[variant], btnSizes[size], className)} {...rest}>
      {children}
    </button>
  );
}

export function Modal({ open, onClose, title, sub, children, wide }: {
  open: boolean; onClose: () => void; title: string; sub?: string; children: ReactNode; wide?: boolean;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        >
          <div className="absolute inset-0 bg-abyss/75 backdrop-blur-[3px]" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            className={cls("relative card shadow-2xl shadow-black/50 w-full max-h-[88vh] overflow-auto", wide ? "max-w-3xl" : "max-w-lg")}
          >
            <div className="flex items-start justify-between px-5 pt-4 pb-3 border-b hairline sticky top-0 bg-panel2/95 backdrop-blur z-10">
              <div>
                <h3 className="font-display font-semibold text-[16px] tracking-tight">{title}</h3>
                {sub && <p className="text-[11.5px] text-dim mt-0.5">{sub}</p>}
              </div>
              <button onClick={onClose} className="p-1.5 rounded-md text-dim hover:text-fog hover:bg-raise cursor-pointer" aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Delta({ v, suffix = "", invert = false }: { v: number; suffix?: string; invert?: boolean }) {
  const good = invert ? v < 0 : v >= 0;
  return (
    <span className={cls("num text-[11px] font-semibold inline-flex items-center gap-0.5", good ? "text-live" : "text-danger")}>
      {v >= 0 ? "▲" : "▼"} {Math.abs(v).toFixed(1)}{suffix}
    </span>
  );
}

export function EmptyBox({ msg }: { msg: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      <div className="w-10 h-10 rounded-xl border border-dashed border-line2 flex items-center justify-center text-dim mb-3">
        <Info size={17} />
      </div>
      <p className="text-[12.5px] text-dim max-w-[260px]">{msg}</p>
    </div>
  );
}

export function ToastHost({ toasts, dismiss }: { toasts: { id: string; kind: string; msg: string }[]; dismiss: (id: string) => void }) {
  const icon = (k: string) =>
    k === "success" ? <Check size={14} className="text-live" /> :
    k === "warn" ? <AlertTriangle size={14} className="text-brand" /> :
    k === "error" ? <AlertTriangle size={14} className="text-danger" /> :
    <Info size={14} className="text-info" />;
  const edge = (k: string) =>
    k === "success" ? "border-l-live" : k === "warn" ? "border-l-brand" : k === "error" ? "border-l-danger" : "border-l-info";
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[330px]">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 60, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className={cls("card border-l-2 px-3 py-2.5 flex items-start gap-2.5 shadow-xl shadow-black/40 bg-panel2", edge(t.kind))}
          >
            <span className="mt-0.5 shrink-0">{icon(t.kind)}</span>
            <p className="text-[12px] leading-snug text-fog/90 flex-1">{t.msg}</p>
            <button onClick={() => dismiss(t.id)} className="text-dim hover:text-fog cursor-pointer shrink-0 mt-0.5">
              <X size={13} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
