import { useEffect, useMemo, useState } from "react";
import {
  getCoreRowModel, getExpandedRowModel, getSortedRowModel, useReactTable, flexRender,
  type ColumnDef, type ExpandedState, type Row, type SortingState,
} from "@tanstack/react-table";
import { motion } from "framer-motion";
import { AlertTriangle, Boxes, ChevronDown, ChevronRight, Search, Zap } from "lucide-react";
import { CATEGORIES, LOCATIONS, SKUS, locById, skuById, vendorForCategory } from "../lib/data";
import {
  onHand, networkOnHand, ropFor, stockStatus, useFlow, type StockStatus,
} from "../lib/store";
import { cls, dateLabel, daysLeft, fm, num } from "../lib/format";
import type { Batch, SKU } from "../lib/types";
import { Badge, Btn, Card, EmptyBox, SectionHead, StatusPill, Bar } from "../components/ui";

interface SkuRow {
  sku: SKU;
  oh: number;
  rop: number;
  cover: number;
  nearest: number;
  status: StockStatus;
  lots: number;
}

const dailyDemand = (sku: SKU, locType: "CW" | "RDC" | "STORE" | "NET") =>
  locType === "STORE" ? sku.velocity / 10 : locType === "RDC" ? sku.velocity / 3 : locType === "NET" ? sku.velocity : sku.velocity;

export function InventoryWarehouseHub() {
  const batches = useFlow((s) => s.batches);
  const suggestions = useFlow((s) => s.suggestions);
  const acceptSuggestion = useFlow((s) => s.acceptSuggestion);
  const createTransfer = useFlow((s) => s.createTransfer);
  const setPoDraft = useFlow((s) => s.setPoDraft);
  const setView = useFlow((s) => s.setView);
  const setProcTab = useFlow((s) => s.setProcTab);
  const toast = useFlow((s) => s.toast);
  const focusLoc = useFlow((s) => s.focusLoc);
  const setFocusLoc = useFlow((s) => s.setFocusLoc);

  const [query, setQuery] = useState("");
  const [locFilter, setLocFilter] = useState<string>("NET");
  const [catFilter, setCatFilter] = useState<string>("ALL");
  const [fefoOnly, setFefoOnly] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([{ id: "status", desc: true }]);
  const [expanded, setExpanded] = useState<ExpandedState>({});

  /* deep link from the network map */
  useEffect(() => {
    if (focusLoc) {
      setLocFilter(focusLoc);
      setFocusLoc(null);
    }
  }, [focusLoc, setFocusLoc]);

  const loc = locFilter === "NET" ? null : locById(locFilter)!;

  const rows = useMemo<SkuRow[]>(() => {
    return SKUS.map((sku) => {
      const oh = loc ? onHand(batches, loc.id, sku.id) : networkOnHand(batches, sku.id);
      const rop = loc
        ? ropFor(sku.id, loc.type)
        : ropFor(sku.id, "CW") + 3 * ropFor(sku.id, "RDC") + 10 * ropFor(sku.id, "STORE");
      const dd = dailyDemand(sku, loc ? loc.type : "NET");
      const skuBatches = batches.filter((b) => b.skuId === sku.id && (!loc || b.locId === loc.id) && b.qty > 0);
      let nearest = Infinity;
      for (const b of skuBatches) nearest = Math.min(nearest, daysLeft(b.expiry));
      return {
        sku, oh, rop,
        cover: dd > 0 ? oh / dd : 99,
        nearest,
        status: stockStatus(oh, rop),
        lots: skuBatches.length,
      };
    }).filter((r) => {
      if (catFilter !== "ALL" && r.sku.category !== catFilter) return false;
      if (fefoOnly && !(r.nearest <= 14 && r.oh > 0)) return false;
      const q = query.trim().toLowerCase();
      if (q && !(r.sku.name.toLowerCase().includes(q) || r.sku.code.toLowerCase().includes(q) || r.sku.ean.includes(q))) return false;
      return true;
    });
  }, [batches, loc, catFilter, fefoOnly, query]);

  const reorder = (r: SkuRow) => {
    if (loc && loc.type === "STORE") {
      const sg = suggestions.find((x) => x.locId === loc.id && x.skuId === r.sku.id);
      if (sg) { acceptSuggestion(sg.id); return; }
      const avail = onHand(batches, loc.rdcId ?? "RDC-C", r.sku.id);
      const qty = Math.min(Math.ceil(r.rop * 2.2 - r.oh), avail);
      if (qty <= 0) { toast("error", `${locById(loc.rdcId ?? "")?.short ?? "RDC"} has no stock to send`); return; }
      createTransfer({ fromId: loc.rdcId ?? "RDC-C", toId: loc.id, skuId: r.sku.id, qty });
    } else {
      const need = Math.max(r.sku.moq, Math.ceil((r.rop * 2.2 - r.oh) / r.sku.moq) * r.sku.moq);
      setPoDraft({ vendorId: vendorForCategory(r.sku.category).id, lines: [{ skuId: r.sku.id, qty: need, unitCost: r.sku.unitCost }] });
      setView("procurement"); setProcTab("wizard");
      toast("info", `PO wizard pre-filled · ${num(need)} × ${r.sku.name}`);
    }
  };

  const columns = useMemo<ColumnDef<SkuRow>[]>(() => [
    {
      id: "exp",
      header: () => null,
      cell: ({ row }) =>
        row.getCanExpand() ? (
          <button onClick={row.getToggleExpandedHandler()} className="text-dim hover:text-brand cursor-pointer p-1" aria-label="Expand lots">
            {row.getIsExpanded() ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : null,
    },
    { id: "code", accessorFn: (r) => r.sku.code, header: "SKU", cell: ({ row }) => <span className="num text-[11.5px] font-semibold text-brand">{row.original.sku.code}</span> },
    {
      id: "name", accessorFn: (r) => r.sku.name, header: "Product",
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold truncate max-w-[260px]">{row.original.sku.name}</div>
          <div className="text-[10px] text-dim">{row.original.sku.category} · {row.original.sku.unit} · EAN {row.original.sku.ean}</div>
        </div>
      ),
    },
    {
      id: "oh", accessorFn: (r) => r.oh, header: loc ? "On Hand" : "Network",
      cell: ({ row }) => (
        <div>
          <span className="num text-[13.5px] font-bold text-fog">{num(row.original.oh)}</span>
          <span className="text-[10px] text-dim ml-1">{row.original.sku.unit}</span>
          <div className="text-[9.5px] text-dim num">{row.original.lots} lots</div>
        </div>
      ),
    },
    {
      id: "cover", accessorFn: (r) => r.cover, header: "Cover",
      cell: ({ row }) => (
        <span className={cls("num text-[12px] font-semibold", row.original.cover < 7 ? "text-danger" : row.original.cover < 14 ? "text-brand" : "text-live")}>
          {row.original.cover > 90 ? "90+" : row.original.cover.toFixed(1)}d
        </span>
      ),
    },
    { id: "rop", accessorFn: (r) => r.rop, header: "ROP", cell: ({ row }) => <span className="num text-[12px] text-mist">{num(row.original.rop)}</span> },
    {
      id: "expiry", accessorFn: (r) => (r.nearest === Infinity ? 9999 : r.nearest), header: "Nearest Exp.",
      cell: ({ row }) =>
        row.original.nearest === Infinity ? <span className="text-dim text-[11px]">—</span> : (
          <Badge tone={row.original.nearest <= 5 ? "red" : row.original.nearest <= 14 ? "amber" : "slate"}>
            {row.original.nearest <= 0 ? "EXPIRED" : `${row.original.nearest}d`}
          </Badge>
        ),
    },
    {
      id: "status", accessorFn: (r) => ({ CRITICAL: 3, LOW: 2, OVER: 1, OK: 0 }[r.status]), header: "Status",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <StatusPill status={row.original.status} />
          {row.original.status !== "OK" && row.original.status !== "OVER" && (
            <Btn size="sm" variant="primary" onClick={() => reorder(row.original)} title="Trigger replenishment">
              <Zap size={11} /> Reorder
            </Btn>
          )}
        </div>
      ),
    },
  ], [loc, suggestions, batches]); // eslint-disable-line react-hooks/exhaustive-deps

  const table = useReactTable({
    data: rows, columns, state: { sorting, expanded },
    onSortingChange: setSorting, onExpandedChange: setExpanded,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getRowCanExpand: () => true,
  });

  const totals = useMemo(() => {
    const scoped = batches.filter((b) => (!loc || b.locId === loc.id) && b.qty > 0);
    const units = scoped.reduce((a, b) => a + b.qty, 0);
    const value = scoped.reduce((a, b) => a + b.qty * (skuById(b.skuId)?.unitCost ?? 0), 0);
    const below = rows.filter((r) => r.status === "LOW" || r.status === "CRITICAL").length;
    const risky = scoped.filter((b) => { const d = daysLeft(b.expiry); return d > 0 && d <= 14; }).length;
    return { units, value, below, risky };
  }, [batches, loc, rows]);

  const locCapacity = useMemo(() => {
    return LOCATIONS.filter((l) => l.type !== "STORE")
      .map((l) => ({ l, units: onHand(batches, l.id) }))
      .sort((a, b) => b.units - a.units);
  }, [batches]);
  const maxCap = Math.max(...locCapacity.map((c) => c.units), 1);

  return (
    <div className="space-y-3.5 max-w-[1500px] mx-auto">
      {/* toolbar */}
      <Card className="p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search SKU, product name or EAN…"
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60 placeholder:text-dim"
          />
        </div>
        <select value={locFilter} onChange={(e) => setLocFilter(e.target.value)} className="h-9 px-2.5 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60">
          <option value="NET">Network (all echelons)</option>
          <optgroup label="Central">{LOCATIONS.filter((l) => l.type === "CW").map((l) => <option key={l.id} value={l.id}>{l.short} — {l.name}</option>)}</optgroup>
          <optgroup label="Regional DCs">{LOCATIONS.filter((l) => l.type === "RDC").map((l) => <option key={l.id} value={l.id}>{l.short} — {l.name}</option>)}</optgroup>
          <optgroup label="Retail outlets">{LOCATIONS.filter((l) => l.type === "STORE").map((l) => <option key={l.id} value={l.id}>{l.short} — {l.name}</option>)}</optgroup>
        </select>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="h-9 px-2.5 rounded-lg bg-abyss border hairline text-[12px] outline-none focus:border-brand/60">
          <option value="ALL">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button
          onClick={() => setFefoOnly(!fefoOnly)}
          className={cls("h-9 px-3 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors", fefoOnly ? "border-brand/60 bg-brand/10 text-brand" : "hairline text-mist hover:text-fog")}
        >
          <AlertTriangle size={13} /> FEFO risk only
        </button>
        <div className="flex items-center gap-3 ml-auto text-[11px] text-dim num">
          <span><b className="text-fog">{num(totals.units)}</b> units</span>
          <span><b className="text-fog">{fm(totals.value)}</b> value</span>
          <span><b className={totals.below ? "text-brand" : "text-live"}>{totals.below}</b> below ROP</span>
          <span><b className={totals.risky ? "text-danger" : "text-live"}>{totals.risky}</b> short-dated lots</span>
        </div>
      </Card>

      <div className="grid xl:grid-cols-12 gap-3.5">
        {/* matrix */}
        <Card className="xl:col-span-9 overflow-hidden">
          <SectionHead
            title={loc ? `Stock Matrix — ${loc.name}` : "Stock Matrix — Full Network"}
            sub="Click a row for the FEFO lot ledger · dynamic safety stock & reorder points"
            right={<Badge tone="slate"><Boxes size={11} /> {rows.length} SKUs</Badge>}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} className="border-b hairline bg-abyss/40">
                    {hg.headers.map((h) => (
                      <th
                        key={h.id}
                        onClick={h.column.getToggleSortingHandler()}
                        className={cls("px-3 py-2.5 text-[10px] uppercase tracking-wider text-dim font-bold whitespace-nowrap", h.column.getCanSort() && "cursor-pointer hover:text-fog select-none")}
                      >
                        <span className="inline-flex items-center gap-1">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {{ asc: " ↑", desc: " ↓" }[h.column.getIsSorted() as string] ?? ""}
                        </span>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <FragmentRow key={row.id} row={row} locId={loc?.id ?? null} />
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={8}><EmptyBox msg="No SKUs match the current filters — widen the search." /></td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* side rail */}
        <div className="xl:col-span-3 space-y-3.5">
          <Card>
            <SectionHead title="Reorder Queue" sub="Engine-raised proposals" />
            <div className="p-3 space-y-2 max-h-[240px] overflow-y-auto">
              {suggestions.length === 0 && <p className="text-[11px] text-dim">Queue clear.</p>}
              {suggestions.map((sg) => (
                <div key={sg.id} className="border hairline rounded-lg p-2 bg-abyss/40">
                  <div className="flex items-center gap-1.5">
                    <Badge tone={sg.kind === "TRANSFER" ? "blue" : "amber"}>{sg.kind === "TRANSFER" ? "TRF" : "PO"}</Badge>
                    <span className="num text-[10px] text-dim">{locById(sg.locId)?.short}</span>
                  </div>
                  <p className="text-[11px] font-semibold truncate mt-1">{skuById(sg.skuId)?.name}</p>
                  <div className="flex items-center justify-between mt-1">
                    <span className="num text-[10.5px] text-dim">{num(sg.need)} {skuById(sg.skuId)?.unit}</span>
                    <Btn size="sm" variant="outline" onClick={() => acceptSuggestion(sg.id)}>Run</Btn>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <SectionHead title="Node Load" sub="Units held per echelon" />
            <div className="p-3.5 space-y-3">
              {locCapacity.map(({ l, units }) => (
                <div key={l.id}>
                  <div className="flex justify-between text-[10.5px] mb-1">
                    <span className="font-semibold text-mist">{l.short} <span className="text-dim font-normal">{l.type === "CW" ? "Central" : "Regional"}</span></span>
                    <span className="num text-fog font-semibold">{num(units)}</span>
                  </div>
                  <Bar value={(units / maxCap) * 100} tone={l.type === "CW" ? "bg-brand" : "bg-info"} />
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* expanded lot-ledger row */
function FragmentRow({ row, locId }: { row: Row<SkuRow>; locId: string | null }) {
  const batches = useFlow((s) => s.batches);
  return (
    <>
      <tr
        className={cls("border-b hairline-soft hover:bg-raise/30 transition-colors cursor-pointer", row.getIsExpanded() && "bg-raise/30")}
        onClick={row.getToggleExpandedHandler()}
      >
        {row.getVisibleCells().map((cell) => (
          <td key={cell.id} className="px-3 py-2.5 align-middle" onClick={(e) => cell.column.id === "status" && e.stopPropagation()}>
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </td>
        ))}
      </tr>
      {row.getIsExpanded() && (
        <tr className="bg-abyss/50">
          <td colSpan={8} className="px-6 py-3">
            <BatchLedger skuId={row.original.sku.id} locId={locId} allBatches={batches} />
          </td>
        </tr>
      )}
    </>
  );
}

function BatchLedger({ skuId, locId, allBatches }: { skuId: string; locId: string | null; allBatches: Batch[] }) {
  const lots = allBatches
    .filter((b) => b.skuId === skuId && (!locId || b.locId === locId) && b.qty > 0)
    .sort((a, b) => a.locId.localeCompare(b.locId) || a.expiry - b.expiry);
  const fefoKey = new Set<string>();
  for (const l of [...lots].sort((a, b) => a.expiry - b.expiry)) {
    if (!fefoKey.has(l.locId)) fefoKey.add(l.locId + "|" + l.id);
  }
  return (
    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
      <div className="text-[10px] uppercase tracking-wider text-dim font-bold mb-2 flex items-center gap-2">
        FEFO lot ledger · {lots.length} live lots
        <Badge tone="teal">EARLIEST EXPIRY DISPATCHES FIRST</Badge>
      </div>
      <div className="grid grid-cols-[70px_110px_80px_90px_90px_70px_1fr] gap-x-3 text-[10.5px] text-dim font-semibold uppercase tracking-wide px-2 pb-1">
        <span>Node</span><span>Lot</span><span>Qty</span><span>Received</span><span>Expiry</span><span>Left</span><span></span>
      </div>
      <div className="space-y-1">
        {lots.map((b) => {
          const dl = daysLeft(b.expiry);
          const isFefo = fefoKey.has(b.locId + "|" + b.id);
          return (
            <div key={b.id} className="grid grid-cols-[70px_110px_80px_90px_90px_70px_1fr] gap-x-3 items-center text-[11.5px] bg-panel border hairline rounded-md px-2 py-1.5">
              <span className="num font-bold text-mist">{locById(b.locId)?.short}</span>
              <span className="num text-dim">{b.id}</span>
              <span className="num font-semibold text-fog">{num(b.qty)}</span>
              <span className="num text-dim">{dateLabel(b.received)}</span>
              <span className="num text-mist">{dateLabel(b.expiry)}</span>
              <Badge tone={dl <= 5 ? "red" : dl <= 14 ? "amber" : "teal"}>{dl}d</Badge>
              {isFefo ? <Badge tone="amber" className="justify-self-start">FEFO NEXT</Badge> : <span />}
            </div>
          );
        })}
        {lots.length === 0 && <p className="text-[11px] text-dim px-2 py-2">No live lots at this node — replenishment required.</p>}
      </div>
    </motion.div>
  );
}
