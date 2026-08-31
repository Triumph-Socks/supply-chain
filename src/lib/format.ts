export const cls = (...xs: (string | false | null | undefined)[]) =>
  xs.filter(Boolean).join(" ");

export const num = (n: number) => Math.round(n).toLocaleString("en-US");

export const money = (n: number) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fm = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return "$" + (n / 1_000_000).toFixed(2) + "M";
  if (abs >= 10_000) return "$" + (n / 1000).toFixed(1) + "K";
  if (abs >= 1000) return "$" + (n / 1000).toFixed(2) + "K";
  return "$" + n.toFixed(0);
};

export const pct = (n: number, d = 1) => n.toFixed(d) + "%";

export const hhmm = (ts: number) =>
  new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export const hhmmss = (ts: number) =>
  new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export const dateLabel = (ts: number) =>
  new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

export const dateTimeLabel = (ts: number) => `${dateLabel(ts)} · ${hhmm(ts)}`;

export const timeAgo = (ts: number) => {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m ago`;
  return `${Math.floor(h / 24)}d ago`;
};

export const inTime = (ts: number) => {
  const ms = ts - Date.now();
  if (ms <= 0) return "due now";
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (h >= 24) return `in ${Math.floor(h / 24)}d ${h % 24}h`;
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}m`;
};

export const daysLeft = (expiryTs: number) => Math.ceil((expiryTs - Date.now()) / 86_400_000);

export const DAY = 86_400_000;
