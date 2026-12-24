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
  fetchVendorAreas,
  createVendorArea,
  updateVendorArea,
  deleteVendorArea,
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

export default function AreasPage() {
  const qc = useQueryClient();

  // Area DB Query
  const {
    data: dbAreas = [],
    isLoading: isDbLoading,
  } = useQuery({
    queryKey: ["db_areas_table"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("areas")
        .select("*")
        .order("id", { ascending: true });
      if (error) {
        console.warn("DB areas table not available or empty, will use fallback:", error);
        return [];
      }
      return data || [];
    },
  });

  // Area API Query fallback if DB empty
  const {
    data: areasResp,
    isLoading: isApiLoading,
  } = useQuery({
    queryKey: ["vendor_areas_api"],
    queryFn: async () => fetchVendorAreas(),
    enabled: dbAreas.length === 0,
  });

  const combinedAreas = useMemo(() => {
    if (dbAreas && dbAreas.length > 0) {
      return dbAreas.map((item: any, idx: number) => ({
        id: item.id || String(idx + 1),
        area_code: item.area_code || item.code || `A${String(idx + 1).padStart(2, "0")}`,
        area_name: item.area_name || item.name || "—",
        status: item.status || "Active",
      }));
    }
    return (areasResp?.data || []).map((item: any, idx: number) => ({
      id: item.id || String(idx + 1),
      area_code: item.area_code || item.code || `A${String(idx + 1).padStart(2, "0")}`,
      area_name: item.area_name || item.name || "—",
      status: item.status || "Active",
    }));
  }, [dbAreas, areasResp]);

  const isLoading = isDbLoading || (dbAreas.length === 0 && isApiLoading);

  // Modal and Form States
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({
    area_code: "",
    area_name: "",
    status: "Active",
  });

  // Search & Pagination State
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const filteredAreas = useMemo(() => {
    let list = combinedAreas;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (area: any) =>
          (area.area_code && area.area_code.toLowerCase().includes(term)) ||
          (area.area_name && area.area_name.toLowerCase().includes(term))
      );
    }
    return applyColumnFilters(list, colState, (row: any, colKey: string) => {
      if (colKey === "area_code") return row.area_code || "";
      if (colKey === "area_name") return row.area_name || "";
      if (colKey === "status") return row.status || "";
      return String(row[colKey] ?? "");
    });
  }, [combinedAreas, searchTerm, colState]);

  const getAreaOptions = (key: string): string[] => {
    const vals = new Set<string>();
    combinedAreas.forEach((a: any) => {
      const v = key === "area_code" ? a.area_code : key === "area_name" ? a.area_name : a.status;
      if (v) vals.add(v);
    });
    return Array.from(vals).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  };

  const totalItems = filteredAreas.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedAreas = filteredAreas.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  // Save Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.area_code || !form.area_name) {
        throw new Error("Area Code and Area Name are required.");
      }
      const targetCode = editing ? editing.area_code || form.area_code : form.area_code;

      // Save to Supabase DB
      try {
        if (editing) {
          await (supabase as any)
            .from("areas")
            .update({
              area_code: form.area_code.trim(),
              area_name: form.area_name.trim(),
              status: form.status || "Active",
            })
            .eq("id", editing.id);
        } else {
          await (supabase as any)
            .from("areas")
            .insert({
              area_code: form.area_code.trim(),
              area_name: form.area_name.trim(),
              status: form.status || "Active",
            });
        }
      } catch (err) {
        console.warn("Could not write to Supabase areas table:", err);
      }

      // Also sync to vendor API
      try {
        if (editing) {
          await updateVendorArea(targetCode, form);
        } else {
          await createVendorArea(form);
        }
      } catch (apiErr) {
        console.warn("Could not sync to vendor area API:", apiErr);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["db_areas_table"] });
      qc.invalidateQueries({ queryKey: ["vendor_areas_api"] });
      toast.success(editing ? "Area updated successfully!" : "Area added successfully!");
      setModalOpen(false);
      setEditing(null);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to save area.");
    },
  });

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (item: any) => {
      if (item.id && !String(item.id).startsWith("temp_")) {
        try {
          await (supabase as any)
            .from("areas")
            .delete()
            .eq("id", item.id);
        } catch (err) {
          console.warn("Could not delete from Supabase areas table:", err);
        }
      }
      if (item.area_code) {
        try {
          await deleteVendorArea(item.area_code);
        } catch (apiErr) {
          console.warn("Could not delete from vendor area API:", apiErr);
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["db_areas_table"] });
      qc.invalidateQueries({ queryKey: ["vendor_areas_api"] });
      toast.success("Area deleted successfully!");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete area.");
    },
  });

  const handleDelete = (item: any) => {
    if (confirm(`Are you sure you want to delete area "${item.area_name}" (${item.area_code})?`)) {
      deleteMutation.mutate(item);
    }
  };

  const handleOpenAdd = () => {
    setEditing(null);
    setForm({ area_code: "", area_name: "", status: "Active" });
    setModalOpen(true);
  };

  const handleOpenEdit = (item: Record<string, any>) => {
    setEditing(item);
    setForm({
      ...item,
      area_code: item.area_code || item.id || "",
      area_name: item.area_name || "",
      status: item.status || "Active",
    });
    setModalOpen(true);
  };

  const handleExportExcel = () => {
    if (!filteredAreas || filteredAreas.length === 0) return;
    const headers = ["Area Code", "Area Name", "Status"];
    const data = [headers];
    filteredAreas.forEach((area: any) => {
      data.push([area.area_code || "-", area.area_name || "-", area.status || "Active"]);
    });
    exportStyledTableToExcel(data, "areas.xlsx", "Areas");
  };

  const handleExportPdf = () => {
    if (!filteredAreas || filteredAreas.length === 0) return;
    const headers = ["Area Code", "Area Name", "Status"];
    const tableData = filteredAreas.map((area: any) => [
      area.area_code || "-",
      area.area_name || "-",
      area.status || "Active",
    ]);
    exportTableToPdf(headers, tableData, "Areas", "areas.pdf");
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shrink-0">
        <h2 className="text-xl font-semibold">Areas</h2>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64 min-w-[200px]">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by area code or name..."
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
            disabled={!filteredAreas || filteredAreas.length === 0}
            className="gap-1.5 h-8 text-xs shrink-0 font-semibold"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Export Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportPdf}
            disabled={!filteredAreas || filteredAreas.length === 0}
            className="gap-1.5 h-8 text-xs shrink-0 font-semibold"
          >
            <FileText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" /> Download PDF
          </Button>
          <Button size="sm" className="gap-1.5 h-8 text-xs shrink-0" onClick={handleOpenAdd}>
            <Plus className="h-3.5 w-3.5" /> Add Area
          </Button>
        </div>
      </div>

      <div className="bg-card rounded-md border border-border shadow-sm flex flex-col flex-1 min-h-0 overflow-hidden">
        {isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            Loading areas...
          </div>
        ) : !combinedAreas || combinedAreas.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground border-dashed border-2 rounded-md m-4">
            No areas found.
          </div>
        ) : (
          <div className="bg-card flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-sm min-w-[650px] whitespace-nowrap">
                <thead className="bg-muted border-b border-border sticky top-0 z-10 shadow-xs">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted w-16">
                      S.No
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted">
                      <ColumnFilterHeader
                        label="Area Code"
                        columnKey="area_code"
                        options={getAreaOptions("area_code")}
                        state={colState}
                        onChange={setColState}
                      />
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted">
                      <ColumnFilterHeader
                        label="Area Name"
                        columnKey="area_name"
                        options={getAreaOptions("area_name")}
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
                  {paginatedAreas.map((item: any, idx: number) => (
                    <tr
                      key={item.id}
                      className="border-b border-border hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        {(currentPage - 1) * rowsPerPage + idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-medium">{item.area_code}</td>
                      <td className="py-2.5 px-3">{item.area_name}</td>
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

      {/* Add / Edit Area Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit Area (${form.area_code})` : "Add New Area"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-semibold block mb-1">AREA CODE *</label>
              <Input
                value={form.area_code || ""}
                disabled={Boolean(editing)}
                onChange={(e) => setForm({ ...form, area_code: e.target.value })}
                placeholder="e.g. A01"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">AREA NAME *</label>
              <Input
                value={form.area_name || ""}
                onChange={(e) => setForm({ ...form, area_name: e.target.value })}
                placeholder="e.g. Production Floor"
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
