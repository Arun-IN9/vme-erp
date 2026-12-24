import React, { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Pencil, Plus, Trash2, Search, FileSpreadsheet, FileText } from "lucide-react";
import {
  fetchVendorLocations,
  createVendorLocation,
  updateVendorLocation,
  deleteVendorLocation,
} from "@/lib/attendance-api";
import { supabase } from "@/integrations/supabase/client";
import { exportStyledTableToExcel } from "@/lib/excel";
import { exportTableToPdf } from "@/lib/pdf";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export default function LocationsPage() {
  const qc = useQueryClient();

  // Location DB Query
  const {
    data: dbLocations = [],
    isLoading: isDbLoading,
  } = useQuery({
    queryKey: ["db_locations_table"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("locations")
        .select("*")
        .order("id", { ascending: true });
      if (error) {
        console.warn("DB locations table not available or empty, will use fallback:", error);
        return [];
      }
      return data || [];
    },
  });

  // Location API Query fallback if DB empty
  const {
    data: locationsResp,
    isLoading: isApiLoading,
  } = useQuery({
    queryKey: ["vendor_locations_api"],
    queryFn: async () => fetchVendorLocations(),
    enabled: dbLocations.length === 0,
  });

  const combinedLocations = useMemo(() => {
    if (dbLocations && dbLocations.length > 0) {
      return dbLocations.map((item: any, idx: number) => ({
        id: item.id || String(idx + 1),
        location_code: item.location_code || item.code || `L${String(idx + 1).padStart(2, "0")}`,
        location_name: item.location_name || item.name || "—",
        coordinates: item.coordinates || (item.latitude && item.longitude ? `${item.latitude}, ${item.longitude}` : "—"),
        status: item.status || "Active",
      }));
    }
    const vData = locationsResp?.data || (Array.isArray(locationsResp) ? locationsResp : []);
    return (vData || []).map((item: any, idx: number) => ({
      id: item.id || String(idx + 1),
      location_code: item.location_code || item.code || `L${String(idx + 1).padStart(2, "0")}`,
      location_name: item.location_name || item.name || "—",
      coordinates: item.coordinates || "—",
      status: item.status || "Active",
    }));
  }, [dbLocations, locationsResp]);

  const isLoading = isDbLoading || (dbLocations.length === 0 && isApiLoading);

  // Modal and Form States
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({
    location_code: "",
    location_name: "",
    coordinates: "",
    status: "Active",
  });

  // Search & Pagination State
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const filteredLocations = useMemo(() => {
    let list = combinedLocations;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (loc: any) =>
          (loc.location_code && loc.location_code.toLowerCase().includes(term)) ||
          (loc.location_name && loc.location_name.toLowerCase().includes(term)) ||
          (loc.coordinates && loc.coordinates.toLowerCase().includes(term))
      );
    }
    return applyColumnFilters(list, colState, (row: any, colKey: string) => {
      if (colKey === "location_code") return row.location_code || "";
      if (colKey === "location_name") return row.location_name || "";
      if (colKey === "coordinates") return row.coordinates || "";
      if (colKey === "status") return row.status || "";
      return String(row[colKey] ?? "");
    });
  }, [combinedLocations, searchTerm, colState]);

  const getLocationOptions = (key: string): string[] => {
    const vals = new Set<string>();
    combinedLocations.forEach((l: any) => {
      const v =
        key === "location_code"
          ? l.location_code
          : key === "location_name"
          ? l.location_name
          : key === "coordinates"
          ? l.coordinates
          : l.status;
      if (v && v !== "—") vals.add(v);
    });
    return Array.from(vals).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  };

  const totalItems = filteredLocations.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedLocations = filteredLocations.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  // Save Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.location_code || !form.location_name) {
        throw new Error("Location Code and Location Name are required.");
      }
      const targetCode = editing ? editing.location_code || form.location_code : form.location_code;
      const cleanCoord = form.coordinates ? form.coordinates.trim() : null;

      // Save to Supabase DB
      try {
        if (editing) {
          await (supabase as any)
            .from("locations")
            .update({
              location_code: form.location_code.trim(),
              location_name: form.location_name.trim(),
              coordinates: cleanCoord,
              status: form.status || "Active",
            })
            .eq("id", editing.id);
        } else {
          await (supabase as any)
            .from("locations")
            .insert({
              location_code: form.location_code.trim(),
              location_name: form.location_name.trim(),
              coordinates: cleanCoord,
              status: form.status || "Active",
            });
        }
      } catch (err) {
        console.warn("Could not write to Supabase locations table:", err);
      }

      // Also sync to vendor API
      try {
        if (editing) {
          await updateVendorLocation(targetCode, form);
        } else {
          await createVendorLocation(form);
        }
      } catch (apiErr) {
        console.warn("Could not sync to vendor location API:", apiErr);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["db_locations_table"] });
      qc.invalidateQueries({ queryKey: ["vendor_locations_api"] });
      qc.invalidateQueries({ queryKey: ["all_work_locations_db"] });
      toast.success(editing ? "Location updated successfully!" : "Location added successfully!");
      setModalOpen(false);
      setEditing(null);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to save location.");
    },
  });

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (item: any) => {
      if (item.id && !String(item.id).startsWith("temp_")) {
        try {
          await (supabase as any)
            .from("locations")
            .delete()
            .eq("id", item.id);
        } catch (err) {
          console.warn("Could not delete from Supabase locations table:", err);
        }
      }
      if (item.location_code) {
        try {
          await deleteVendorLocation(item.location_code);
        } catch (apiErr) {
          console.warn("Could not delete from vendor location API:", apiErr);
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["db_locations_table"] });
      qc.invalidateQueries({ queryKey: ["vendor_locations_api"] });
      qc.invalidateQueries({ queryKey: ["all_work_locations_db"] });
      toast.success("Location deleted successfully!");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete location.");
    },
  });

  const handleDelete = (item: any) => {
    if (confirm(`Are you sure you want to delete location "${item.location_name}" (${item.location_code})?`)) {
      deleteMutation.mutate(item);
    }
  };

  const handleOpenAdd = () => {
    setEditing(null);
    setForm({ location_code: "", location_name: "", coordinates: "", status: "Active" });
    setModalOpen(true);
  };

  const handleOpenEdit = (item: Record<string, any>) => {
    setEditing(item);
    setForm({
      ...item,
      location_code: item.location_code || item.id || "",
      location_name: item.location_name || "",
      coordinates: item.coordinates !== "—" ? item.coordinates || "" : "",
      status: item.status || "Active",
    });
    setModalOpen(true);
  };

  const handleExportExcel = () => {
    if (!filteredLocations || filteredLocations.length === 0) return;
    const headers = ["Location Code", "Location Name", "Co-ordinates", "Status"];
    const data = [headers];
    filteredLocations.forEach((loc: any) => {
      data.push([
        loc.location_code || "-",
        loc.location_name || "-",
        loc.coordinates || "-",
        loc.status || "Active",
      ]);
    });
    exportStyledTableToExcel(data, "locations.xlsx", "Locations");
  };

  const handleExportPdf = () => {
    if (!filteredLocations || filteredLocations.length === 0) return;
    const headers = ["Location Code", "Location Name", "Co-ordinates", "Status"];
    const tableData = filteredLocations.map((loc: any) => [
      loc.location_code || "-",
      loc.location_name || "-",
      loc.coordinates || "-",
      loc.status || "Active",
    ]);
    exportTableToPdf(headers, tableData, "Locations", "locations.pdf");
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shrink-0">
        <h2 className="text-xl font-semibold">Locations</h2>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64 min-w-[200px]">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by location code or name..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-8 h-8 text-xs w-full"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            disabled={!filteredLocations || filteredLocations.length === 0}
            className="gap-1.5 h-8 text-xs shrink-0 font-semibold"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Export Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportPdf}
            disabled={!filteredLocations || filteredLocations.length === 0}
            className="gap-1.5 h-8 text-xs shrink-0 font-semibold"
          >
            <FileText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" /> Download PDF
          </Button>
          <Button size="sm" className="gap-1.5 h-8 text-xs shrink-0" onClick={handleOpenAdd}>
            <Plus className="h-3.5 w-3.5" /> Add Location
          </Button>
        </div>
      </div>

      <div className="bg-card rounded-md border border-border shadow-sm flex flex-col flex-1 min-h-0 overflow-hidden">
        {isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            Loading locations...
          </div>
        ) : !combinedLocations || combinedLocations.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground border-dashed border-2 rounded-md m-4">
            No locations found.
          </div>
        ) : (
          <div className="bg-card flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-sm min-w-[750px] whitespace-nowrap">
                <thead className="bg-muted border-b border-border sticky top-0 z-10 shadow-xs">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted w-16">
                      S.No
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted">
                      <ColumnFilterHeader
                        label="Location Code"
                        columnKey="location_code"
                        options={getLocationOptions("location_code")}
                        state={colState}
                        onChange={setColState}
                      />
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted">
                      <ColumnFilterHeader
                        label="Location Name"
                        columnKey="location_name"
                        options={getLocationOptions("location_name")}
                        state={colState}
                        onChange={setColState}
                      />
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted">
                      <ColumnFilterHeader
                        label="Co-ordinates"
                        columnKey="coordinates"
                        options={getLocationOptions("coordinates")}
                        state={colState}
                        onChange={setColState}
                      />
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted w-32">
                      <ColumnFilterHeader
                        label="Status"
                        columnKey="status"
                        options={["Active", "Inactive"]}
                        state={colState}
                        onChange={setColState}
                      />
                    </th>
                    <th className="py-2.5 px-3 text-right font-semibold text-black dark:text-white bg-muted w-24">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedLocations.map((item: any, idx: number) => (
                    <tr
                      key={item.id}
                      className="border-b border-border hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        {(currentPage - 1) * rowsPerPage + idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-medium">{item.location_code}</td>
                      <td className="py-2.5 px-3">{item.location_name}</td>
                      <td className="py-2.5 px-3 text-muted-foreground font-mono text-xs">
                        {item.coordinates}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                            item.status === "Active"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                              : "bg-muted text-muted-foreground border-border"
                          }`}
                        >
                          {item.status || "Active"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="sm" onClick={() => handleOpenEdit(item)}>
                            <Pencil className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => handleDelete(item)}>
                            <Trash2 className="h-4 w-4 text-destructive hover:text-destructive/80" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between p-3 border-t border-border flex-wrap gap-4 shrink-0 bg-muted/10">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground font-medium">Rows per page:</span>
                <Select
                  value={String(rowsPerPage)}
                  onValueChange={(v) => {
                    setRowsPerPage(Number(v));
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 w-[80px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">5</SelectItem>
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                    <SelectItem value="1000000">All</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="text-xs text-muted-foreground">
                Showing {totalItems > 0 ? (currentPage - 1) * rowsPerPage + 1 : 0} to{" "}
                {Math.min(currentPage * rowsPerPage, totalItems)} of {totalItems} entries
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                >
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Location Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit Location (${form.location_code})` : "Add New Location"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-semibold block mb-1">LOCATION CODE *</label>
              <Input
                value={form.location_code || ""}
                disabled={Boolean(editing)}
                onChange={(e) => setForm({ ...form, location_code: e.target.value })}
                placeholder="e.g. L01"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">LOCATION NAME *</label>
              <Input
                value={form.location_name || ""}
                onChange={(e) => setForm({ ...form, location_name: e.target.value })}
                placeholder="e.g. Main Factory"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">CO-ORDINATES</label>
              <Input
                value={form.coordinates || ""}
                onChange={(e) => setForm({ ...form, coordinates: e.target.value })}
                placeholder="e.g. 13.082680, 80.270718"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">STATUS</label>
              <Select
                value={form.status || "Active"}
                onValueChange={(val) => setForm({ ...form, status: val })}
              >
                <SelectTrigger className="text-xs h-9">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Active">Active</SelectItem>
                  <SelectItem value="Inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? "Saving..." : editing ? "Update" : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
