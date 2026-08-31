import Dexie, { type Table } from "dexie";
import type { QueuedScan } from "./types";

/**
 * Offline-first layer: warehouse scans captured while the connection
 * is down are persisted to IndexedDB and drained back into the live
 * ledger once connectivity returns.
 */
class RetailFlowDB extends Dexie {
  scanQueue!: Table<QueuedScan, number>;

  constructor() {
    super("retailflow-db");
    this.version(1).stores({
      scanQueue: "++id, ts",
    });
  }
}

export const db = new RetailFlowDB();

export const queueScan = async (scan: Omit<QueuedScan, "id">) => {
  await db.scanQueue.add(scan as QueuedScan);
  return db.scanQueue.count();
};

export const pendingScans = () => db.scanQueue.count();

export const drainScans = async (): Promise<QueuedScan[]> => {
  const all = await db.scanQueue.orderBy("ts").toArray();
  await db.scanQueue.clear();
  return all;
};
