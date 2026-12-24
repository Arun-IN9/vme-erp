// Centralized mock data for the Precast ERP demo.

export const projects = [
  { code: "PR-2401", name: "Marina Bay Tower", client: "Skyline Developers", location: "Mumbai", value: 124_500_000, start: "2024-03-15", end: "2026-02-28", status: "Ongoing" },
  { code: "PR-2402", name: "Metro Depot Phase 2", client: "DMRC", location: "Delhi", value: 89_200_000, start: "2024-06-01", end: "2025-12-15", status: "Ongoing" },
  { code: "PR-2403", name: "Logistics Park Block A", client: "Indospace", location: "Pune", value: 56_800_000, start: "2025-01-10", end: "2026-04-30", status: "Awarded" },
  { code: "PR-2310", name: "Hospital Wing C", client: "Apollo Group", location: "Chennai", value: 142_000_000, start: "2023-08-20", end: "2025-09-10", status: "Ongoing" },
  { code: "PR-2208", name: "IT SEZ Tower 1", client: "RMZ Corp", location: "Bengaluru", value: 198_700_000, start: "2022-05-05", end: "2024-11-30", status: "Completed" },
  { code: "PR-2501", name: "Bridge Approach Slabs", client: "NHAI", location: "Nagpur", value: 34_500_000, start: "—", end: "—", status: "Tender" },
] as const;

export const elements = [
  { mark: "W-101", type: "Wall", floor: "L1", length: 6000, width: 200, height: 3000, volume: 3.6, weight: 9.0, grade: "M40", status: "Erected" },
  { mark: "W-102", type: "Wall", floor: "L1", length: 5400, width: 200, height: 3000, volume: 3.24, weight: 8.1, grade: "M40", status: "Dispatched" },
  { mark: "S-201", type: "Slab", floor: "L2", length: 8000, width: 2400, height: 200, volume: 3.84, weight: 9.6, grade: "M35", status: "Yard" },
  { mark: "S-202", type: "Slab", floor: "L2", length: 8000, width: 2400, height: 200, volume: 3.84, weight: 9.6, grade: "M35", status: "Cast" },
  { mark: "B-301", type: "Beam", floor: "L3", length: 7200, width: 300, height: 600, volume: 1.296, weight: 3.24, grade: "M45", status: "Planned" },
  { mark: "C-401", type: "Column", floor: "L1", length: 600, width: 600, height: 3500, volume: 1.26, weight: 3.15, grade: "M50", status: "Erected" },
  { mark: "ST-501", type: "Stair", floor: "L2", length: 4200, width: 1200, height: 180, volume: 0.907, weight: 2.27, grade: "M35", status: "Demoulded" },
  { mark: "W-103", type: "Wall", floor: "L1", length: 6000, width: 200, height: 3000, volume: 3.6, weight: 9.0, grade: "M40", status: "Not Started" },
] as const;

export const rebar = [
  { bar: "T1", shape: "00", dia: 12, length: 5800, qty: 24, weight: 123.5 },
  { bar: "T2", shape: "21", dia: 16, length: 6200, qty: 18, weight: 176.4 },
  { bar: "T3", shape: "37", dia: 10, length: 1200, qty: 64, weight: 47.3 },
  { bar: "T4", shape: "51", dia: 20, length: 7400, qty: 12, weight: 218.9 },
  { bar: "T5", shape: "13", dia: 8, length: 900, qty: 120, weight: 42.7 },
];

export const materials = [
  { code: "CEM-OPC53", name: "Cement OPC 53", unit: "Bag", stock: 1240, min: 800, rate: 420 },
  { code: "AGG-20", name: "Coarse Aggregate 20mm", unit: "MT", stock: 380, min: 200, rate: 1100 },
  { code: "AGG-10", name: "Coarse Aggregate 10mm", unit: "MT", stock: 165, min: 150, rate: 1180 },
  { code: "SAND-MS", name: "M-Sand", unit: "MT", stock: 92, min: 200, rate: 980 },
  { code: "STL-FE500-12", name: "Steel Fe500 12mm", unit: "MT", stock: 48.6, min: 25, rate: 62500 },
  { code: "STL-FE500-16", name: "Steel Fe500 16mm", unit: "MT", stock: 31.2, min: 25, rate: 61800 },
  { code: "INS-M16", name: "Cast-in Insert M16", unit: "Nos", stock: 1840, min: 500, rate: 145 },
  { code: "PIPE-CRG-60", name: "Corrugated Pipe Ø60", unit: "Mtr", stock: 220, min: 300, rate: 95 },
] as const;

export const productionOrders = [
  { po: "PO-2511-014", date: "2025-11-08", project: "PR-2401", elements: 8, concrete: 26.4, steel: 3.12, status: "In Production" },
  { po: "PO-2511-013", date: "2025-11-08", project: "PR-2310", elements: 12, concrete: 38.7, steel: 4.85, status: "Released" },
  { po: "PO-2511-012", date: "2025-11-07", project: "PR-2402", elements: 6, concrete: 18.9, steel: 2.04, status: "Completed" },
  { po: "PO-2511-011", date: "2025-11-07", project: "PR-2401", elements: 10, concrete: 31.2, steel: 3.78, status: "Completed" },
  { po: "PO-2511-010", date: "2025-11-06", project: "PR-2310", elements: 4, concrete: 12.6, steel: 1.42, status: "Planned" },
];

export const dispatches: Array<{ dn: string; date: string; vehicle: string; driver: string; project: string; elements: number; status: string }> = [];

export const qcInspections = [
  { id: "QC-883", element: "W-102", type: "Pre-Pour", inspector: "N. Joshi", date: "2025-11-08", status: "Approved" },
  { id: "QC-882", element: "S-201", type: "Post-Pour", inspector: "P. Rao", date: "2025-11-08", status: "Approved" },
  { id: "QC-881", element: "B-301", type: "Pre-Pour", inspector: "N. Joshi", date: "2025-11-07", status: "Rejected" },
  { id: "QC-880", element: "W-101", type: "Post-Pour", inspector: "P. Rao", date: "2025-11-07", status: "Approved" },
];

export const productionTrend = [
  { day: "Mon", planned: 32, actual: 30 },
  { day: "Tue", planned: 36, actual: 34 },
  { day: "Wed", planned: 40, actual: 38 },
  { day: "Thu", planned: 38, actual: 41 },
  { day: "Fri", planned: 42, actual: 39 },
  { day: "Sat", planned: 30, actual: 28 },
  { day: "Sun", planned: 18, actual: 16 },
];

const tone = (token: string) => {
  return `status-badge-${token}`;
};

export const statusColors: Record<string, string> = {
  "Not Started": tone("grey"),
  "Planned": tone("blue"),
  "Cast": tone("darkyellow"),
  "Casted": tone("darkyellow"),
  "Demoulded": tone("teal"),
  "Yard": tone("cyan"),
  "Loaded": tone("orange"),
  "Dispatched": tone("orange"),
  "Delivered": tone("green"),
  "Erected": tone("darkgreen"),
  "Approved": tone("green"),
  "Rejected": "status-badge-destructive",
  "Completed": tone("green"),
  "In Production": tone("skyblue"),
  "In Progress": tone("blue"),
  "Released": tone("cyan"),
  "Ongoing": tone("orange"),
  "Awarded": tone("purple"),
  "Tender": tone("yellow"),
  "Closed": tone("grey"),
  "Active": tone("green"),
  "Inactive": tone("grey"),
  "Pending": tone("red"),
  "Draft": tone("grey"),
  "Submitted": tone("indigo"),
  "In Review": tone("purple"),
  "On Hold": tone("red"),
  "Hold": tone("red"),
  "Paid": tone("green"),
  "Unpaid": tone("red"),
  "Partial": tone("yellow"),
  "QC Pass": tone("green"),
  "QC Fail": "status-badge-destructive",

  // Sales Enquiry statuses
  "New": tone("skyblue"),
  "Contacted": tone("indigo"),
  "Qualified": tone("teal"),
  "Quoted": tone("orange"),
  "Won": tone("green"),
  "Lost": "status-badge-destructive",

  // Sales Quotation statuses
  "Sent": tone("blue"),
  "Accepted": tone("green"),
  "Expired": tone("yellow"),

  // Work Orders & System statuses
  "Verified": tone("green"),
  "Payment Pending": tone("yellow"),
  "Retention Pending": tone("purple"),
  "Cancelled": "status-badge-destructive",
  "Pending Review": tone("yellow"),
};

export function fmtINR(n: number) {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return `₹${n.toLocaleString("en-IN")}`;
}

export function fmtExactINR(n: number | string | null | undefined): string {
  const num = typeof n === "number" ? n : parseFloat(String(n || 0)) || 0;
  return `₹${Math.round(num).toLocaleString("en-IN")}`;
}