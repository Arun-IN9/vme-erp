import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Pencil, Plus, Download, Trash2, Search, FileSpreadsheet, FileText } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { exportStyledTableToExcel } from "@/lib/excel";
import { exportTableToPdf } from "@/lib/pdf";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

import { seedDepartmentsTableIfEmpty, MASTER_UNIQUE_DEPARTMENTS } from "@/lib/nmr-auth";

export default function DesignationView() {
  const qc = useQueryClient();

  useEffect(() => {
    seedDepartmentsTableIfEmpty().then(() => {
      qc.invalidateQueries({ queryKey: ["departments"] });
    });
  }, [qc]);

  // Query to fetch departments
  const { data: departments, isLoading } = useQuery({
    queryKey: ["departments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("departments" as any)
        .select("*")
        .order("id", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  // Combine DB departments with master unique departments
  const allDepartments = React.useMemo(() => {
    const dbData = (departments || []) as any[];
    const existingNames = new Set(dbData.map((d: any) => (d.department_name || d.dept_name || d.name || "").toLowerCase().trim()));
    const merged: any[] = [...dbData];

    let sNoCounter = dbData.length + 1;
    MASTER_UNIQUE_DEPARTMENTS.forEach((deptName) => {
      if (!existingNames.has(deptName.toLowerCase())) {
        merged.push({
          id: `temp_${sNoCounter}`,
          department_id: `D${String(sNoCounter).padStart(3, "0")}`,
          department_name: deptName,
        });
        sNoCounter++;
        existingNames.add(deptName.toLowerCase());
      }
    });

    return merged;
  }, [departments]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<any>(null);
  const [formData, setFormData] = useState({
    department_id: "",
    department_name: "",
  });

  // Search & Pagination State
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const filteredDepartments = React.useMemo(() => {
    let list = allDepartments;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      list = list.filter((dept: any) =>
        (dept.department_id && dept.department_id.toLowerCase().includes(term)) ||
        (dept.department_name && dept.department_name.toLowerCase().includes(term))
      );
    }
    return applyColumnFilters(list, colState, (row, colKey) => {
      if (colKey === "department_id") return row.department_id || "";
      if (colKey === "department_name") return row.department_name || "";
      return String(row[colKey] ?? "");
    });
  }, [allDepartments, searchTerm, colState]);

  const getDeptOptions = (key: string): string[] => {
    const vals = new Set<string>();
    allDepartments.forEach((d: any) => {
      const v = key === "department_id" ? d.department_id : d.department_name;
      if (v) vals.add(v);
    });
    return Array.from(vals).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  };

  const totalItems = filteredDepartments.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedDepartments = filteredDepartments.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);
  // Save Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!formData.department_id || !formData.department_name) {
        throw new Error("Department ID and Name are required.");
      }

      if (editingDept) {
        const { error } = await supabase
          .from("departments" as any)
          .update({
            department_id: formData.department_id,
            department_name: formData.department_name,
          })
          .eq("id", editingDept.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("departments" as any).insert({
          department_id: formData.department_id,
          department_name: formData.department_name,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["departments"] });
      toast.success(
        editingDept ? "Department updated successfully!" : "Department added successfully!",
      );
      setModalOpen(false);
      setEditingDept(null);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save department.");
    },
  });

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string | number) => {
      const { error } = await supabase
        .from("departments" as any)
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["departments"] });
      toast.success("Department deleted successfully!");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete department.");
    },
  });

  const handleDelete = (item: any) => {
    if (confirm(`Are you sure you want to delete department "${item.department_name}"?`)) {
      deleteMutation.mutate(item.id);
    }
  };

  const handleOpenAdd = () => {
    setEditingDept(null);
    setFormData({ department_id: "", department_name: "" });
    setModalOpen(true);
  };

  const handleOpenEdit = (item: any) => {
    setEditingDept(item);
    setFormData({
      department_id: item.department_id,
      department_name: item.department_name,
    });
    setModalOpen(true);
  };

  const handleExportExcel = () => {
    if (!filteredDepartments || filteredDepartments.length === 0) return;
    const headers = ["Department ID", "Department Name"];
    const data = [headers];
    filteredDepartments.forEach((dept: any) => {
      data.push([dept.department_id || "-", dept.department_name || "-"]);
    });
    exportStyledTableToExcel(data, "departments.xlsx", "Departments");
  };

  const handleExportPdf = () => {
    if (!filteredDepartments || filteredDepartments.length === 0) return;
    const headers = ["Department ID", "Department Name"];
    const tableData = filteredDepartments.map((dept: any) => [dept.department_id || "-", dept.department_name || "-"]);
    exportTableToPdf(headers, tableData, "Departments", "departments.pdf");
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shrink-0">
        <h2 className="text-xl font-semibold">Departments</h2>
        
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64 min-w-[200px]">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by dept id or name..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-8 h-8 text-xs w-full"
            />
          </div>
          <Button variant="outline" size="sm" onClick={handleExportExcel} disabled={!filteredDepartments || filteredDepartments.length === 0} className="gap-1.5 h-8 text-xs shrink-0 font-semibold">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Export Excel
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportPdf} disabled={!filteredDepartments || filteredDepartments.length === 0} className="gap-1.5 h-8 text-xs shrink-0 font-semibold">
            <FileText className="h-3.5 w-3.5 text-red-600 dark:text-red-400" /> Download PDF
          </Button>
          <Button size="sm" className="gap-1.5 h-8 text-xs shrink-0" onClick={handleOpenAdd}>
            <Plus className="h-3.5 w-3.5" /> Add Department
          </Button>
        </div>
      </div>

      <div className="bg-card rounded-md border border-border shadow-sm flex flex-col flex-1 min-h-0 overflow-hidden">
        {isLoading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            Loading departments...
          </div>
        ) : !departments || departments.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground border-dashed border-2 rounded-md m-4">
            No departments found.
          </div>
        ) : (
          <div className="bg-card flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-sm min-w-[650px] whitespace-nowrap">
                <thead className="bg-muted border-b border-border sticky top-0 z-10 shadow-xs">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted w-16">S.No</th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted">
                      <ColumnFilterHeader label="Department ID" columnKey="department_id" options={getDeptOptions("department_id")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold text-black dark:text-white bg-muted">
                      <ColumnFilterHeader label="Department Name" columnKey="department_name" options={getDeptOptions("department_name")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-2.5 px-3 text-right font-semibold text-black dark:text-white bg-muted w-24">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedDepartments.map((item: any, idx: number) => (
                    <tr
                      key={item.id}
                      className="border-b border-border hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-2.5 px-3">{(currentPage - 1) * rowsPerPage + idx + 1}</td>
                      <td className="py-2.5 px-3 font-medium">{item.department_id}</td>
                      <td className="py-2.5 px-3">{item.department_name}</td>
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
            {true && (
              <div className="flex items-center justify-between p-3 border-t border-border flex-wrap gap-4 shrink-0 bg-muted/10">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground font-medium">Rows per page:</span>
                  <Select value={String(rowsPerPage)} onValueChange={(v) => { setRowsPerPage(Number(v)); setCurrentPage(1); }}>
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
                  Showing {totalItems > 0 ? (currentPage - 1) * rowsPerPage + 1 : 0} to {Math.min(currentPage * rowsPerPage, totalItems)} of {totalItems} entries
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                  >
                    Prev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{editingDept ? `Edit Department` : "Add New Department"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="font-semibold block mb-1 text-sm">Department ID *</label>
              <Input
                value={formData.department_id}
                onChange={(e) => setFormData({ ...formData, department_id: e.target.value })}
                placeholder="e.g. D001"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1 text-sm">Department Name *</label>
              <Input
                value={formData.department_name}
                onChange={(e) => setFormData({ ...formData, department_name: e.target.value })}
                placeholder="e.g. Quality Assurance"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Close
            </Button>
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
