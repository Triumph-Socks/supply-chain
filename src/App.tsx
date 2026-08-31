import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Shell } from "./components/Layout";
import { ScannerModal } from "./components/ScannerModal";
import { SupplyChainDashboard } from "./views/SupplyChainDashboard";
import { InventoryWarehouseHub } from "./views/InventoryWarehouseHub";
import { FleetDistributionTracker } from "./views/FleetDistributionTracker";
import { PurchaseOrderWizard } from "./views/PurchaseOrderWizard";
import { DemandForecastHub } from "./views/DemandForecastHub";
import { useFlow } from "./lib/store";
import { pendingScans } from "./lib/db";

export default function App() {
  const view = useFlow((s) => s.view);

  /* real-time engine — one heartbeat every 2s drives shipments, POS, POs, alerts */
  useEffect(() => {
    const t = setInterval(() => useFlow.getState().tick(), 2000);
    pendingScans().then((n) => { if (n) useFlow.setState({ queuedCount: n }); });
    const on = () => useFlow.getState().setOnline(true);
    const off = () => useFlow.getState().setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { clearInterval(t); window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  return (
    <Shell>
      <AnimatePresence mode="wait">
        <motion.div
          key={view}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          {view === "dashboard" && <SupplyChainDashboard />}
          {view === "inventory" && <InventoryWarehouseHub />}
          {view === "fleet" && <FleetDistributionTracker />}
          {view === "procurement" && <PurchaseOrderWizard />}
          {view === "forecast" && <DemandForecastHub />}
        </motion.div>
      </AnimatePresence>
      <ScannerModal />
    </Shell>
  );
}
