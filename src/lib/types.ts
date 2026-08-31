export type ViewId = "dashboard" | "inventory" | "fleet" | "procurement" | "forecast";

export type LocType = "CW" | "RDC" | "STORE";

export interface Location {
  id: string;
  name: string;
  short: string;
  type: LocType;
  city: string;
  x: number;
  y: number;
  rdcId?: string; // for stores: which RDC serves them
}

export interface SKU {
  id: string;
  code: string;
  ean: string;
  name: string;
  category: string;
  unit: string;
  unitCost: number;
  price: number;
  moq: number;
  leadTimeDays: number;
  shelfLifeDays: number;
  velocity: number; // units/day network-wide
  safety: number;
}

export interface Batch {
  id: string;
  skuId: string;
  locId: string;
  qty: number;
  expiry: number; // ts
  received: number; // ts
}

export type POStatus = "DRAFT" | "SENT" | "IN_TRANSIT" | "RECEIVED";

export interface POLine {
  skuId: string;
  qty: number;
  unitCost: number;
  receivedQty?: number;
  rejectedQty?: number;
}

export interface PO {
  id: string;
  code: string;
  vendorId: string;
  status: POStatus;
  lines: POLine[];
  createdAt: number;
  eta: number;
  channel: "EMAIL" | "WHATSAPP";
  grnCode?: string;
  note?: string;
}

export interface Vendor {
  id: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  leadTimeDays: number;
  onTimeRate: number; // 0-100
  defectRate: number; // 0-100
  orders: number;
  categories: string[];
  ltVariance: number; // +/- days
}

export type ShipStatus = "PLACED" | "PICKED" | "IN_TRANSIT" | "DELIVERED" | "VERIFIED";

export interface Shipment {
  id: string;
  code: string;
  kind: "TRANSFER" | "PO_INBOUND";
  poId?: string;
  fromId: string;
  toId: string;
  vehicleId: string;
  driverId: string;
  status: ShipStatus;
  progress: number; // 0-100 along route
  lines: { skuId: string; qty: number }[];
  value: number;
  createdAt: number;
  eta: number;
  ticksInStatus: number;
}

export interface Vehicle {
  id: string;
  plate: string;
  kind: "TRUCK" | "VAN";
  capacityKg: number;
  status: "IDLE" | "EN_ROUTE" | "LOADING";
}

export interface Driver {
  id: string;
  name: string;
  phone: string;
  shift: "DAY" | "NIGHT";
}

export type ActivityKind = "pos" | "ship" | "po" | "alert" | "scan" | "sync" | "sys";

export interface Activity {
  id: string;
  ts: number;
  kind: ActivityKind;
  msg: string;
}

export interface SaleEvent {
  id: string;
  ts: number;
  storeId: string;
  skuId: string;
  qty: number;
  value: number;
}

export interface Toast {
  id: string;
  kind: "success" | "warn" | "error" | "info";
  msg: string;
}

export interface Suggestion {
  id: string;
  locId: string;
  skuId: string;
  need: number;
  kind: "TRANSFER" | "PO";
  sourceId: string; // RDC for transfers, vendor for POs
  ts: number;
}

export interface QueuedScan {
  id?: number;
  ts: number;
  mode: string;
  skuId: string;
  locId: string;
  qty: number;
}

export type ScanMode = "RECEIVE" | "PICK" | "PACK" | "DISPATCH";
