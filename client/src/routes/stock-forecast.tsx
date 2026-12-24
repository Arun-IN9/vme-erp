import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ArrowRight, Check, ChevronDown, MapPin, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { fetchGrns, fetchConsolidatedOrders } from "@/lib/purchase-module-types";
import {
  fetchInventoryMaterials,
  fetchLocationStocks,
  buildGrnSummaryByMaterial,
} from "@/lib/inventory-service";
import { StockForecastTab } from "@/components/inventory/StockForecastTab";

export const Route = createFileRoute("/stock-forecast")({
  head: () => ({ meta: [{ title: "Stock Forecast · Precast ERP" }] }),
  component: StockForecastPage,
});

function StockForecastPage() {
  const [selectedLocation, setSelectedLocation] = useState<string>("All");
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [locationSearch, setLocationSearch] = useState("");

  const { data: materials = [] } = useQuery({
    queryKey: ["inventory_raw_materials"],
    queryFn: fetchInventoryMaterials,
    staleTime: 5 * 60 * 1000,
  });

  const { data: locationStocks = [] } = useQuery({
    queryKey: ["inventory_location_stock"],
    queryFn: fetchLocationStocks,
    staleTime: 5 * 60 * 1000,
  });

  const { data: purchaseGrns = [] } = useQuery({
    queryKey: ["goods_received_notes_list"],
    queryFn: fetchGrns,
    staleTime: 5 * 60 * 1000,
  });

  const { data: openOrders = [] } = useQuery({
    queryKey: ["consolidated_purchase_orders"],
    queryFn: fetchConsolidatedOrders,
    staleTime: 5 * 60 * 1000,
  });

  const { data: dbLocations = [] } = useQuery<
    Array<{ id: number; location_code: string; location_name: string; status: string | null }>
  >({
    queryKey: ["locations_master_all"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("locations")
          .select("id, location_code, location_name, status")
          .order("location_name", { ascending: true });
        if (error) return [];
        return (data || []).filter((l: any) => String(l.status || "").toLowerCase() !== "inactive");
      } catch {
        return [];
      }
    },
  });

  const { data: uncastedElements = [] } = useQuery({
    queryKey: ["uncasted_elements_for_forecast"],
    queryFn: async () => {
      try {
        const { data } = await (supabase as any)
          .from("project_elements")
          .select("id, mark, mould_data, steel_data, status, project_code, planned_cast_date")
          .neq("mark", "__LAYOUT_3D__");
        return (data || []).filter(
          (e: any) => !["Casted", "Demoulded", "Yard", "Dispatched", "Erected"].includes(String(e.status || ""))
        );
      } catch {
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const storageLocations = useMemo(() => {
    const locMap = new Map<string, string>();
    dbLocations.forEach((loc) => {
      const name = String(loc.location_name || "").trim();
      if (name && !locMap.has(name.toLowerCase())) locMap.set(name.toLowerCase(), name);
    });
    purchaseGrns.forEach((g) => {
      const topLoc = String(g.storage_location || "").trim();
      if (topLoc && !locMap.has(topLoc.toLowerCase())) locMap.set(topLoc.toLowerCase(), topLoc);
    });
    return Array.from(locMap.values()).sort((a, b) => a.localeCompare(b));
  }, [dbLocations, purchaseGrns]);

  const filteredLocationOptions = useMemo(() => {
    const q = locationSearch.trim().toLowerCase();
    if (!q) return storageLocations;
    return storageLocations.filter((l) => l.toLowerCase().includes(q));
  }, [storageLocations, locationSearch]);

  const locationScopedGrns = useMemo(() => {
    if (selectedLocation === "All") return purchaseGrns;
    const target = selectedLocation.trim().toLowerCase();
    return purchaseGrns.filter((g) => {
      if (String(g.storage_location || "").trim().toLowerCase() === target) return true;
      return (g.items || []).some(
        (it) => String(it.storage_location || "").trim().toLowerCase() === target
      );
    });
  }, [purchaseGrns, selectedLocation]);

  const grnSummaryMap = useMemo(
    () => buildGrnSummaryByMaterial(materials, locationScopedGrns, selectedLocation),
    [materials, locationScopedGrns, selectedLocation]
  );

  return (
    <div className="p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wider mono text-muted-foreground inline-flex items-center gap-1">
            <MapPin className="h-3 w-3" /> Location:
          </span>
          <Popover open={locationDropdownOpen} onOpenChange={setLocationDropdownOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  "h-8 text-xs justify-between min-w-[175px] max-w-[240px] gap-1.5 font-normal",
                  selectedLocation !== "All" && "border-primary/60 bg-primary/5 text-primary font-medium"
                )}
              >
                <span className="truncate">
                  {selectedLocation === "All"
                    ? `All Locations (${storageLocations.length})`
                    : selectedLocation}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[240px] p-2" align="start">
              <div className="relative mb-2">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2 top-1/2 -translate-y-1/2" />
                <Input
                  value={locationSearch}
                  onChange={(e) => setLocationSearch(e.target.value)}
                  placeholder="Search location..."
                  className="h-7 pl-7 text-xs"
                  autoFocus
                />
              </div>
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLocation("All");
                    setLocationDropdownOpen(false);
                    setLocationSearch("");
                  }}
                  className={cn(
                    "w-full flex items-center justify-between px-2 py-1.5 rounded text-xs text-left hover:bg-muted/60",
                    selectedLocation === "All" && "bg-primary/10 text-primary font-semibold"
                  )}
                >
                  <span>All Locations ({storageLocations.length})</span>
                  {selectedLocation === "All" && <Check className="h-3.5 w-3.5" />}
                </button>
                {filteredLocationOptions.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => {
                      setSelectedLocation(loc);
                      setLocationDropdownOpen(false);
                      setLocationSearch("");
                    }}
                    className={cn(
                      "w-full flex items-center justify-between px-2 py-1.5 rounded text-xs text-left hover:bg-muted/60",
                      selectedLocation === loc && "bg-primary/10 text-primary font-semibold"
                    )}
                  >
                    <span className="truncate">{loc}</span>
                    {selectedLocation === loc && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          {selectedLocation !== "All" && (
            <button
              type="button"
              onClick={() => setSelectedLocation("All")}
              className="p-1 text-muted-foreground hover:text-foreground"
              title="Clear location filter"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Link to="/inventory">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5">
              Open Full Inventory Suite <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <Link to="/accounts/purchases">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5">
              Purchase / GRN <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      <StockForecastTab
        materials={materials}
        locationStocks={locationStocks}
        grnSummaryMap={grnSummaryMap}
        selectedLocation={selectedLocation}
        uncastedElements={uncastedElements}
        openOrders={openOrders}
      />
    </div>
  );
}
