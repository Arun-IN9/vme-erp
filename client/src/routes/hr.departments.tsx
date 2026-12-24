import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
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
import { PageHeader } from "@/components/PageHeader";
import { Plus, Trash2 } from "lucide-react";
import {
  fetchVendorDepartments,
  createVendorDepartment,
  updateVendorDepartment,
} from "@/lib/attendance-api";
import { VendorAttendanceTable } from "@/components/hr/VendorAttendanceTable";
import AreaView from "@/components/hr/AreaView";
import PositionView from "@/components/hr/PositionView";
import LocationView from "@/components/hr/LocationView";
import DesignationView from "@/components/hr/DesignationView";

export const Route = createFileRoute("/hr/departments")({
  head: () => ({ meta: [{ title: "Department Setup · HR" }] }),
  component: DepartmentsPage,
});

function DepartmentsPage() {
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const tabFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const t = sp.get("tab")?.toLowerCase();
    if (t === "area" || t === "areas") return "area";
    if (t === "designation" || t === "designations" || t === "position") return "position";
    if (t === "location" || t === "locations") return "location";
    return "department";
  }, [searchStr]);

  const [activeTab, setActiveTab] = useState<
    "department" | "area" | "position" | "location"
  >(tabFromQuery);

  useEffect(() => {
    if (tabFromQuery) {
      setActiveTab(tabFromQuery);
    }
  }, [tabFromQuery]);

  return (
    <div className="flex flex-col h-[calc(100vh-56px)] bg-background overflow-hidden">
      <div className="flex-1 min-h-0 overflow-hidden p-4 flex flex-col">
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {activeTab === "department" && <DesignationView />}
          {activeTab === "area" && <AreaView />}
          {activeTab === "position" && <PositionView />}
          {activeTab === "location" && <LocationView />}
        </div>
      </div>
    </div>
  );
}

function DepartmentsView() {
  const qc = useQueryClient();

  // Department API Query
  const {
    data: vendorDeptsResp,
    isLoading: isVendorDeptsLoading,
    error: vendorDeptsError,
  } = useQuery({
    queryKey: ["vendor_departments_api"],
    queryFn: async () => fetchVendorDepartments(),
  });

  // Modal and Form States
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<any>(null);
  const [deptForm, setDeptForm] = useState<any>({
    dept_code: "",
    dept_name: "",
    parent_dept: "",
  });

  // Save Department Mutation (POST /personnel/api/departments/ or PUT /personnel/api/departments/{dept_code}/)
  const saveDeptMutation = useMutation({
    mutationFn: async () => {
      if (!deptForm.dept_code || !deptForm.dept_name) {
        throw new Error("Dept Code and Dept Name are required.");
      }
      const targetCode = editingDept
        ? editingDept.dept_code || deptForm.dept_code
        : deptForm.dept_code;
      if (editingDept) {
        // PUT API /personnel/api/departments/{dept_code}/
        return await updateVendorDepartment(targetCode, deptForm);
      } else {
        // POST API /personnel/api/departments/
        return await createVendorDepartment(deptForm);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vendor_departments_api"] });
      toast.success(
        editingDept ? "Department updated successfully!" : "Department added successfully!",
      );
      setDeptModalOpen(false);
      setEditingDept(null);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to save department.");
    },
  });

  // Open modal for new department
  const handleOpenAdd = () => {
    setEditingDept(null);
    setDeptForm({
      dept_code: "",
      dept_name: "",
      parent_dept: "",
    });
    setDeptModalOpen(true);
  };

  // Open modal for editing department
  const handleOpenEdit = (item: Record<string, any>) => {
    setEditingDept(item);
    setDeptForm({
      ...item,
      dept_code: item.dept_code || item.id || "",
      dept_name: item.dept_name || "",
      parent_dept: item.parent_dept || item.parent_dept_name || "",
    });
    setDeptModalOpen(true);
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold">Departments</h2>
      </div>

      <div className="bg-card rounded-md border border-border shadow-sm p-4">
        <VendorAttendanceTable
          title="Department"
          data={vendorDeptsResp?.data || []}
          totalCount={vendorDeptsResp?.count || 0}
          isLoading={isVendorDeptsLoading}
          error={vendorDeptsError as Error | null}
          isEmployeePage={false}
          onEdit={handleOpenEdit}
        />
      </div>

      {/* Add / Edit Department Dialog */}
      <Dialog open={deptModalOpen} onOpenChange={setDeptModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editingDept ? `Edit Department (${deptForm.dept_code})` : "Add New Department"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-semibold block mb-1">DEPT CODE *</label>
              <Input
                value={deptForm.dept_code || ""}
                disabled={Boolean(editingDept)}
                onChange={(e) => setDeptForm({ ...deptForm, dept_code: e.target.value })}
                placeholder="e.g. 10"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">DEPT NAME *</label>
              <Input
                value={deptForm.dept_name || ""}
                onChange={(e) => setDeptForm({ ...deptForm, dept_name: e.target.value })}
                placeholder="e.g. Quality Assurance"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">PARENT DEPT</label>
              <Input
                value={deptForm.parent_dept || ""}
                onChange={(e) => setDeptForm({ ...deptForm, parent_dept: e.target.value })}
                placeholder="Parent department"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeptModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => saveDeptMutation.mutate()} disabled={saveDeptMutation.isPending}>
              {saveDeptMutation.isPending ? "Saving..." : editingDept ? "Update" : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
