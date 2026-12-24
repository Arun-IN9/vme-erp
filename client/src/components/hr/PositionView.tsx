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
  fetchVendorPositions,
  createVendorPosition,
  updateVendorPosition,
  deleteVendorPosition,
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

export const MASTER_UNIQUE_DESIGNATIONS = [
  { position_code: "P001", position_name: "Welder" },
  { position_code: "P002", position_name: "Fitter" },
  { position_code: "P003", position_name: "Helper" },
  { position_code: "P004", position_name: "Mason" },
  { position_code: "P005", position_name: "Erector" },
  { position_code: "P006", position_name: "Operator" },
  { position_code: "P007", position_name: "Surveyor" },
  { position_code: "P008", position_name: "Shifting" },
  { position_code: "P009", position_name: "Carpenter" },
  { position_code: "P010", position_name: "Security" },
  { position_code: "P011", position_name: "Water Proof" },
  { position_code: "P012", position_name: "Worker" },
  { position_code: "P013", position_name: "Driver" },
  { position_code: "P014", position_name: "Supervisor" },
  { position_code: "P015", position_name: "Engineer" },
  { position_code: "P016", position_name: "Manager" },
  { position_code: "P017", position_name: "QC" },
];

export default function PositionsPage() {
  const qc = useQueryClient();

  // Query database designations table directly
  const {
    data: dbDesignations = [],
    isLoading,
  } = useQuery({
    queryKey: ["db_designations_table"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("designations")
        .select("*")
        .order("id", { ascending: true });
      if (error) throw error;
      return data || [];
    },
  });

  const combinedPositions = useMemo(() => {
    const dbItems = (dbDesignations || [])
      .filter((item: any) => {
        const code = String(item.designation_code || item.code || "").trim();
        const name = String(item.designation_name || item.name || "").trim().toLowerCase();
        return code !== "0" && name !== "test" && code !== "";
      })
      .map((item: any, idx: number) => {
        const code = String(item.designation_code || item.code || `P${String(idx + 1).padStart(3, "0")}`).trim();
        const name = String(item.designation_name || item.name || "").trim();
        return {
          id: item.id || String(idx + 1),
          position_code: code,
          position_name: name,
          status: item.status || "Active",
        };
      });

    const existingNames = new Set(dbItems.map((d: any) => d.position_name.toLowerCase()));
    const merged = [...dbItems];
    let nextIdx = merged.length + 1;
    MASTER_UNIQUE_DESIGNATIONS.forEach((m) => {
      if (!existingNames.has(m.position_name.toLowerCase())) {
        merged.push({
          id: `master_${nextIdx}`,
          position_code: m.position_code || `P${String(nextIdx).padStart(3, "0")}`,
          position_name: m.position_name,
          status: "Active",
        });
        existingNames.add(m.position_name.toLowerCase());
        nextIdx++;
      }
    });
    return merged;
  }, [dbDesignations]);

  // Modal and Form States
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({
    position_code: "",
    position_name: "",
    status: "Active",
  });

  // Search & Pagination State
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const filteredPositions = useMemo(() => {
    let list = combinedPositions;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      list = list.filter(
        (pos: any) =>
          (pos.position_code && pos.position_code.toLowerCase().includes(term)) ||
          (pos.position_name && pos.position_name.toLowerCase().includes(term))
      );
    }
    return applyColumnFilters(list, colState, (row: any, colKey: string) => {
      if (colKey === "position_code") return row.position_code || "";
      if (colKey === "position_name") return row.position_name || "";
      if (colKey === "status") return row.status || "";
      return String(row[colKey] ?? "");
    });
  }, [combinedPositions, searchTerm, colState]);

  const getPositionOptions = (key: string): string[] => {
    const vals = new Set<string>();
    combinedPositions.forEach((p: any) => {
      const v = key === "position_code" ? p.position_code : key === "position_name" ? p.position_name : p.status;
      if (v) vals.add(v);
    });
    return Array.from(vals).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  };

  const totalItems = filteredPositions.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedPositions = filteredPositions.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  // Save Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.position_code || !form.position_name) {
        throw new Error("Designation Code and Designation Name are required.");
      }
      if (editing && !String(editing.id).startsWith("master_")) {
        const { error } = await (supabase as any)
          .from("designations")
          .update({
            designation_code: form.position_code.trim(),
            designation_name: form.position_name.trim(),
            status: form.status || "Active",
          })
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await (supabase as any)
          .from("designations")
          .insert({
            designation_code: form.position_code.trim(),
            designation_name: form.position_name.trim(),
            status: form.status || "Active",
          });
        if (error) throw error;
      }

      // Also try sync to vendor positions API
      try {
        if (editing) {
          await updateVendorPosition(form.position_code, form);
        } else {
          await createVendorPosition(form);
        }
      } catch (apiErr) {
        console.warn("Could not sync to vendor position API:", apiErr);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["db_designations_table"] });
      toast.success(editing ? "Designation updated successfully!" : "Designation added successfully!");
      setModalOpen(false);
      setEditing(null);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to save designation.");
    },
  });

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (item: any) => {
      if (item.id && !String(item.id).startsWith("master_")) {
        try {
          await (supabase as any)
            .from("designations")
            .delete()
            .eq("id", item.id);
        } catch (err) {
          console.warn("Could not delete from Supabase designations table:", err);
        }
      }
      if (item.position_code) {
        try {
          await deleteVendorPosition(item.position_code);
        } catch (apiErr) {
          console.warn("Could not delete from vendor position API:", apiErr);
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["db_designations_table"] });
      toast.success("Designation deleted successfully!");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete designation.");
    },
  });

  const handleDelete = (item: any) => {
    if (confirm(`Are you sure you want to delete designation "${item.position_name}" (${item.position_code})?`)) {
      deleteMutation.mutate(item);
    }
  };

  const handleOpenAdd = () => {
    setEditing(null);
    setForm({ position_code: "", position_name: "", status: "Active" });
    setModalOpen(true);
  };

  const handleOpenEdit = (item: Record<string, any>) => {
    setEditing(item);
    setForm({
      ...item,
      position_code: item.position_code || item.id || "",
      position_name: item.position_name || "",
      status: item.status || "Active",
    });
    setModalOpen(true);
  };

  const handleExportExcel = () => {
    if (!filteredPositions || filteredPositions.length === 0) return;
    const headers = ["Designation Code", "Designation Name", "Status"];
    const data = [headers];
    filteredPositions.forEach((pos: any) => {
      data.push([pos.position_code || "-", pos.position_name || "-", pos.status || "Active"]);
    });
    exportStyledTableToExcel(data, "designations.xlsx", "Designations");
  };

  const handleExportPdf = () => {
    if (!filteredPositions || filteredPositions.length === 0) return;
    const headers = ["Designation Code", "Designation Name", "Status"];
    const tableData = filteredPositions.map((pos: any) => [
      pos.position_code || "-",
      pos.position_name || "-",
      pos.status || "Active",
    ]);
    exportTableToPdf(headers, tableData, "Designations", "designations.pdf");
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shrink-0">
        <h2 className="text-xl font-semibold">Designations</h2>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64 min-w-[200px]">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by designation code or name..."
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
            disabled={!filteredPositions || filteredPositions.length === 0}
            className="gap-1.5 h-8 text-xs shrink-0 font-semibold"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Export Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportPdf}
            disabled={!filteredPositions || filteredPositions.length === 0}
            className="gap-1.5 h-8 text-xs shrink-0 font-semibold"
          >
            <FileText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" /> Download PDF
          </Button>
          <Button size="sm" className="gap-1.5 h-8 text-xs shrink-0" onClick={handleOpenAdd}>
            <Plus className="h-3.5 w-3.5" /> Add Designation
          </Button>
        </div>
      </div>

      <div className="bg-card rounded-md border border-border shadow-sm flex flex-col flex-1 min-h-0 overflow-hidden">
        {isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            Loading designations...
          </div>
        ) : !combinedPositions || combinedPositions.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground border-dashed border-2 rounded-md m-4">
            No designations found.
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
                        label="Designation Code"
                        columnKey="position_code"
                        options={getPositionOptions("position_code")}
                        state={colState}
                        onChange={setColState}
                      />
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted">
                      <ColumnFilterHeader
                        label="Designation Name"
                        columnKey="position_name"
                        options={getPositionOptions("position_name")}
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
                  {paginatedPositions.map((item: any, idx: number) => (
                    <tr
                      key={item.id}
                      className="border-b border-border hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        {(currentPage - 1) * rowsPerPage + idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-medium">{item.position_code}</td>
                      <td className="py-2.5 px-3">{item.position_name}</td>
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

      {/* Add / Edit Designation Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit Designation (${form.position_code})` : "Add New Designation"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-semibold block mb-1">DESIGNATION CODE *</label>
              <Input
                value={form.position_code || ""}
                disabled={Boolean(editing)}
                onChange={(e) => setForm({ ...form, position_code: e.target.value })}
                placeholder="e.g. P01"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">DESIGNATION NAME *</label>
              <Input
                value={form.position_name || ""}
                onChange={(e) => setForm({ ...form, position_name: e.target.value })}
                placeholder="e.g. Site Engineer"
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
