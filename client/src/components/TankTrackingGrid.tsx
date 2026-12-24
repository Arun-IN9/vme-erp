import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { fetchTankGrid, type TankGridRow } from "@/lib/tank-tracking";

const TONE: Record<TankGridRow["level"], string> = {
  red: "bg-rose-500/10 text-rose-700",
  amber: "bg-amber-500/10 text-amber-700",
  green: "bg-emerald-500/10 text-emerald-700",
  grey: "text-muted-foreground",
};

const HEADERS = ["Order", "Order Date", "Customer", "Capacity", "Item", "Ordered", "To start", "In production",
  "Ready", "Delivered", "Free stock", "Due date", "Alert"];

export function TankTrackingGrid() {
  const [search, setSearch] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const { data = [], isLoading, error, dataUpdatedAt } = useQuery({
    queryKey: ["tank-tracking-grid"],
    queryFn: fetchTankGrid,
    refetchInterval: 60_000,
  });

  const applyDatePreset = (days: number | "month" | "all") => {
    if (days === "all") {
      setDateFrom("");
      setDateTo("");
      return;
    }
    const end = new Date();
    const start = new Date();
    if (days === "month") {
      start.setDate(1);
    } else {
      start.setDate(end.getDate() - (days - 1));
    }
    setDateFrom(start.toISOString().slice(0, 10));
    setDateTo(end.toISOString().slice(0, 10));
  };

  const dateFiltered = useMemo(() => {
    if (!dateFrom && !dateTo) return data;
    return data.filter((r) => {
      if (!r.orderDate) return false;
      const iso = r.orderDate.slice(0, 10);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return true;
    });
  }, [data, dateFrom, dateTo]);

  const q = search.trim().toLowerCase();
  const rows = dateFiltered.filter(
    (r) =>
      (showCompleted || r.alert !== "Completed") &&
      (!q || `${r.orderNo} ${r.customer} ${r.capacity} ${r.alert}`.toLowerCase().includes(q)),
  );

  // Capacity-wise summary over the selected date range (includes completed/delivered!)
  const capacitySummary = useMemo(() => {
    const map = new Map<string, {
      capacity: string;
      orders: Set<string>;
      ordered: number;
      toStart: number;
      inProduction: number;
      ready: number;
      delivered: number;
      freeStock: number;
    }>();
    for (const r of dateFiltered) {
      const prev = map.get(r.capacity) || {
        capacity: r.capacity,
        orders: new Set<string>(),
        ordered: 0,
        toStart: 0,
        inProduction: 0,
        ready: 0,
        delivered: 0,
        freeStock: r.freeStock,
      };
      prev.orders.add(r.orderNo);
      prev.ordered += r.ordered;
      prev.toStart += r.toStart;
      prev.inProduction += r.inProduction;
      prev.ready += r.ready;
      prev.delivered += r.delivered;
      prev.freeStock = Math.max(prev.freeStock, r.freeStock);
      map.set(r.capacity, prev);
    }
    return Array.from(map.values()).sort((a, b) => (parseFloat(a.capacity) || 999) - (parseFloat(b.capacity) || 999));
  }, [dateFiltered]);

  const sum = (k: "ordered" | "toStart" | "inProduction" | "ready" | "delivered") =>
    dateFiltered.reduce((s, r) => s + r[k], 0);

  const cards: [string, number][] = [
    ["Orders received", new Set(dateFiltered.map((r) => r.orderNo)).size],
    ["Units ordered", sum("ordered")],
    ["To start", sum("toStart")],
    ["In production", sum("inProduction")],
    ["Ready", sum("ready")],
    ["Delivered", sum("delivered")],
    ["Late rows", dateFiltered.filter((r) => (r.daysLeft ?? 0) < 0 && r.alert !== "Completed").length],
  ];

  return (
    <div className="space-y-4">
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold">Tank Tracking Grid</h3>
            <p className="text-[11px] text-muted-foreground">
              {dateFrom || dateTo ? `Filtered: ${dateFrom || "..."} to ${dateTo || "..."}` : "All dates"}. Refreshes every minute
              {dataUpdatedAt ? `, last at ${new Date(dataUpdatedAt).toLocaleTimeString("en-IN")}` : ""}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Button type="button" size="sm" variant={!dateFrom && !dateTo ? "default" : "outline"} className="h-7 text-[11px] px-2.5" onClick={() => applyDatePreset("all")}>
              All Time
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 text-[11px] px-2.5" onClick={() => applyDatePreset(10)}>
              Last 10 Days
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 text-[11px] px-2.5" onClick={() => applyDatePreset(30)}>
              Last 30 Days
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 text-[11px] px-2.5" onClick={() => applyDatePreset("month")}>
              This Month
            </Button>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-7 w-[135px] text-xs font-mono" />
            <span className="text-muted-foreground">to</span>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-7 w-[135px] text-xs font-mono" />
            <label className="flex items-center gap-1.5 ml-2">
              <input type="checkbox" checked={showCompleted} onChange={(e) => setShowCompleted(e.target.checked)} />
              Show completed
            </label>
            <Input
              placeholder="Search order, customer, alert..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 w-[200px] text-xs"
            />
          </div>
        </div>

        {error && (
          <div className="p-3 text-xs bg-rose-500/10 text-rose-700">
            Could not load tank data, so figures may be missing or old: {(error as Error).message}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-7 gap-2 p-3 border-b border-border">
          {cards.map(([label, value]) => (
            <div key={label} className="rounded-md border border-border px-3 py-2">
              <div className="text-[11px] text-muted-foreground">{label}</div>
              <div className="text-xl font-bold font-mono">{isLoading || (error && !data.length) ? "–" : value}</div>
            </div>
          ))}
        </div>

        {/* Capacity-Wise Period Summary */}
        {capacitySummary.length > 0 && (
          <div className="border-b border-border">
            <div className="px-4 py-2 bg-muted/20 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Capacity-Wise Summary ({dateFrom || dateTo ? `${dateFrom || "Start"} → ${dateTo || "Today"}` : "All Dates"})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-left">
                  <tr>
                    <th className="px-3 py-2 font-semibold border-y border-r border-border">Capacity</th>
                    <th className="px-3 py-2 font-semibold border border-border text-right">Orders</th>
                    <th className="px-3 py-2 font-semibold border border-border text-right">Ordered</th>
                    <th className="px-3 py-2 font-semibold border border-border text-right">To Start</th>
                    <th className="px-3 py-2 font-semibold border border-border text-right">In Production</th>
                    <th className="px-3 py-2 font-semibold border border-border text-right">Ready</th>
                    <th className="px-3 py-2 font-semibold border border-border text-right">Delivered</th>
                    <th className="px-3 py-2 font-semibold border-y border-l border-border text-right">Free Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {capacitySummary.map((c) => (
                    <tr key={c.capacity} className="hover:bg-muted/20 font-mono">
                      <td className="px-3 py-1.5 border-y border-r border-border font-bold">{c.capacity}</td>
                      <td className="px-3 py-1.5 border border-border text-right">{c.orders.size}</td>
                      <td className="px-3 py-1.5 border border-border text-right font-bold">{c.ordered}</td>
                      <td className="px-3 py-1.5 border border-border text-right">{c.toStart}</td>
                      <td className="px-3 py-1.5 border border-border text-right text-blue-600">{c.inProduction}</td>
                      <td className="px-3 py-1.5 border border-border text-right text-emerald-600 font-semibold">{c.ready}</td>
                      <td className="px-3 py-1.5 border border-border text-right text-amber-600 font-semibold">{c.delivered}</td>
                      <td className="px-3 py-1.5 border-y border-l border-border text-right text-purple-600 font-semibold">{c.freeStock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Order-Wise Tracking Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-left">
              <tr>
                {HEADERS.map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold border border-border">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={HEADERS.length} className="px-3 py-6 text-center text-muted-foreground">
                    {isLoading ? "Loading…" : error ? "Data not available" : "No tank orders to show"}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.key}>
                    {[
                      r.orderNo,
                      r.orderDate ? r.orderDate.slice(0, 10).split("-").reverse().join("-") : "—",
                      r.customer,
                      r.capacity,
                      r.item,
                      r.ordered,
                      r.toStart,
                      r.inProduction,
                      r.ready,
                      r.delivered,
                      r.freeStock,
                      r.dueDate ? r.dueDate.slice(0, 10).split("-").reverse().join("-") : "—",
                    ].map((cell, i) => (
                      <td key={i} className="px-3 py-2 border border-border font-mono">{cell}</td>
                    ))}
                    <td className={`px-3 py-2 border border-border font-semibold ${TONE[r.level]}`}>{r.alert}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
