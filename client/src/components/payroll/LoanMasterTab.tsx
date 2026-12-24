import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchVendorEmployees, fetchVendorDepartments } from "@/lib/attendance-api";
import { fmtINR, MONTHS } from "@/lib/hr-utils";
import { Loader2, ChevronDown, ChevronRight, IndianRupee, FileText, ChevronLeft } from "lucide-react";
import React, { useState, useMemo, useEffect } from "react";
import { format } from "date-fns";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export function LoanMasterTab() {
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [searchEmp, setSearchEmp] = useState("");
  const [searchDept, setSearchDept] = useState("");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Fetch employees (from vme_staff, blue_collar_employees, and vendor API)
  const { data: employees = [], isLoading: loadingEmps } = useQuery({
    queryKey: ["loan_master_employees"],
    queryFn: async () => {
      const [vmeStaffResp, bcResp, vendorResp] = await Promise.all([
        supabase.from("vme_staff").select("emp_id, name, department"),
        supabase.from("blue_collar_employees").select("emp_id, name, department"),
        fetchVendorEmployees().catch(() => ({ data: [] })),
      ]);

      const list: any[] = [];
      const seen = new Set<string>();

      (vmeStaffResp.data || []).forEach((s: any) => {
        const id = String(s.emp_id || "").trim();
        if (id) {
          seen.add(id);
          const unpadded = !isNaN(Number(id)) ? String(parseInt(id, 10)) : id;
          const padded = !isNaN(Number(id)) ? String(parseInt(id, 10)).padStart(5, '0') : id;
          seen.add(unpadded);
          seen.add(padded);
          list.push({ emp_code: id, first_name: s.name, last_name: "", department: s.department });
        }
      });

      (bcResp.data || []).forEach((b: any) => {
        const id = String(b.emp_id || "").trim();
        if (id) {
          seen.add(id);
          const unpadded = !isNaN(Number(id)) ? String(parseInt(id, 10)) : id;
          const padded = !isNaN(Number(id)) ? String(parseInt(id, 10)).padStart(5, '0') : id;
          seen.add(unpadded);
          seen.add(padded);
          list.push({ emp_code: id, first_name: b.name, last_name: "", department: b.department });
        }
      });

      (vendorResp?.data || []).forEach((v: any) => {
        const id = String(v.emp_code || v.id || "").trim();
        if (id && !seen.has(id)) {
          list.push(v);
        }
      });

      return list;
    },
  });

  // Fetch departments
  const { data: departments = [], isLoading: loadingDepts } = useQuery({
    queryKey: ["loan_master_departments"],
    queryFn: async () => {
      const resp = await fetchVendorDepartments();
      return resp.data || [];
    },
  });

  // Fetch all loans
  const { data: loans = [], isLoading: loadingLoans } = useQuery({
    queryKey: ["loan_master_all_loans"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("employee_loans")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
  });

  // Fetch all loan histories
  const { data: loanHistories = [], isLoading: loadingHistories } = useQuery({
    queryKey: ["loan_master_all_histories"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("employee_loan_history")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    }
  });

  const isLoading = loadingEmps || loadingDepts || loadingLoans || loadingHistories;

  const getDeptName = (deptCode: string | number) => {
    const dept = departments.find((d: any) => String(d.dept_code) === String(deptCode) || String(d.id) === String(deptCode));
    return dept?.dept_name || "Unknown";
  };

  const getEmpDetails = (empCode: string) => {
    const raw = String(empCode || "").trim();
    const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
    const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, '0') : raw;

    const emp = employees.find((e: any) => {
      const code = String(e.emp_code || e.id || "").trim();
      return code === raw || code === unpadded || code === padded;
    });

    if (!emp) return { name: "Unknown", department: "Unknown" };

    const deptObj = emp.department;
    const deptStr = typeof deptObj === "string" ? deptObj : (deptObj?.dept_name ?? deptObj?.name ?? emp.dept_name ?? "");
    const dCode = String(deptObj?.dept_code ?? emp.dept_code ?? deptObj ?? "");

    return {
      name: `${emp.first_name || ""} ${emp.last_name || ""}`.trim() || emp.name || empCode,
      department: deptStr || getDeptName(dCode)
    };
  };

  const mappedLoans = useMemo(() => {
    let result = loans.map((loan: any) => {
      const history = loanHistories
        .filter((h: any) => h.loan_id === loan.id)
        .sort((a: any, b: any) => new Date(a.created_at || a.date).getTime() - new Date(b.created_at || b.date).getTime());
      
      const loanAmt = Number(loan.loan_amount || 0);
      const rawDeducted = history.reduce((acc: number, h: any) => acc + (h.is_freeze ? 0 : Number(h.deduction_amount || 0)), 0);
      const totalDeducted = Math.min(loanAmt, Math.max(0, rawDeducted));
      const outstanding = Math.max(0, loanAmt - totalDeducted);

      const emp = getEmpDetails(loan.emp_code);

      const isCompleted = loan.status === 'completed' || outstanding <= 0;
      const isWaiting = loan.status === 'waiting';
      const display_status = isCompleted ? 'COMPLETED' : isWaiting ? 'WAITING' : 'ACTIVE';
      const loanDateStr = loan.date || loan.created_at;

      return {
        ...loan,
        loan_date: loanDateStr,
        created_at: loanDateStr || loan.created_at,
        empName: emp.name,
        department: emp.department,
        outstanding,
        totalDeducted,
        display_status,
        history
      };
    });

    if (searchEmp) {
      const lowerQ = searchEmp.toLowerCase();
      result = result.filter((l: any) => 
        l.emp_code?.toLowerCase().includes(lowerQ) || 
        l.empName?.toLowerCase().includes(lowerQ)
      );
    }
    if (searchDept) {
      const lowerD = searchDept.toLowerCase();
      result = result.filter((l: any) => 
        l.department?.toLowerCase().includes(lowerD)
      );
    }
    if (dateRange?.from) {
      result = result.filter((l: any) => {
        const dStr = l.loan_date || l.date || l.created_at;
        if (!dStr) return false;
        const loanDate = new Date(dStr);
        if (dateRange.from && loanDate < dateRange.from) return false;
        if (dateRange.to && loanDate > dateRange.to) return false;
        return true;
      });
    }

    return result;
  }, [loans, loanHistories, employees, departments, searchEmp, searchDept, dateRange]);

  const filteredLoans = useMemo(() => {
    return applyColumnFilters(mappedLoans, colState);
  }, [mappedLoans, colState]);

  // Pagination state: defaults to 15 records
  const [pageSize, setPageSize] = useState<number>(15);
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchEmp, searchDept, dateRange, colState, pageSize]);

  const totalLoans = filteredLoans.length;
  const totalPages = pageSize >= 99999 ? 1 : Math.max(1, Math.ceil(totalLoans / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = pageSize >= 99999 ? 0 : (safeCurrentPage - 1) * pageSize;

  const paginatedLoans = useMemo(() => {
    if (pageSize >= 99999) return filteredLoans;
    return filteredLoans.slice(startIndex, startIndex + pageSize);
  }, [filteredLoans, startIndex, pageSize]);

  const totalLoanAmt = filteredLoans.reduce((acc: number, curr: any) => acc + Number(curr.loan_amount || 0), 0);
  const totalOutstanding = filteredLoans.reduce((acc: number, curr: any) => acc + curr.outstanding, 0);
  const totalDeduction = filteredLoans.reduce((acc: number, curr: any) => acc + curr.totalDeducted, 0);

  if (isLoading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center text-muted-foreground gap-3">
        <Loader2 className="w-8 h-8 animate-spin" />
        <p>Loading Loan Master data...</p>
      </div>
    );
  }

  const getDeductionMonthLabel = (h: any) => {
    if (h.month && h.year) {
      return `${MONTHS[h.month - 1]} ${h.year}`;
    }
    if (h.reason) {
      const match = String(h.reason).match(/(?:for|in)\s+([A-Za-z]+)\s+(\d{4})/i);
      if (match) {
        return `${match[1]} ${match[2]}`;
      }
    }
    if (h.date) return format(new Date(h.date), "MMM yyyy");
    if (h.created_at) return format(new Date(h.created_at), "MMM yyyy");
    return "—";
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-card border border-border p-4 rounded-lg flex items-center gap-4">
          <div className="bg-primary/10 p-3 rounded-full">
            <IndianRupee className="w-6 h-6 text-primary" />
          </div>
          <div>
            <div className="text-sm font-semibold text-muted-foreground">Total Loan Amt (Given by VME)</div>
            <div className="text-2xl font-bold">{fmtINR(totalLoanAmt)}</div>
          </div>
        </div>
        <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-lg flex items-center gap-4">
          <div className="bg-amber-500/20 p-3 rounded-full">
            <IndianRupee className="w-6 h-6 text-amber-600" />
          </div>
          <div>
            <div className="text-sm font-semibold text-amber-600/80">Outstanding Balance</div>
            <div className="text-2xl font-bold text-amber-600">{fmtINR(totalOutstanding)}</div>
          </div>
        </div>
        <div className="bg-green-500/10 border border-green-500/20 p-4 rounded-lg flex items-center gap-4">
          <div className="bg-green-500/20 p-3 rounded-full">
            <IndianRupee className="w-6 h-6 text-green-600" />
          </div>
          <div>
            <div className="text-sm font-semibold text-green-600/80">Total Deduction</div>
            <div className="text-2xl font-bold text-green-600">{fmtINR(totalDeduction)}</div>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        <DateRangePicker date={dateRange} setDate={setDateRange} />
        <Input 
          placeholder="Search Emp Code or Name..." 
          value={searchEmp}
          onChange={(e) => setSearchEmp(e.target.value)}
          className="max-w-xs"
        />
        <Input 
          placeholder="Search Department..." 
          value={searchDept}
          onChange={(e) => setSearchDept(e.target.value)}
          className="max-w-xs"
        />
      </div>

      <div className="border border-border rounded-lg overflow-hidden bg-card">
        <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-320px)] min-h-[300px]">
          <table className="w-full text-sm text-left min-w-[950px] whitespace-nowrap">
            <thead className="bg-muted/90 text-xs uppercase font-bold text-muted-foreground border-b border-border sticky top-0 z-10 backdrop-blur-xs">
              <tr>
                <th className="px-4 py-3 w-10"></th>
                <th className="px-4 py-3">S.No</th>
                <th className="px-4 py-3">
                  <ColumnFilterHeader columnKey="created_at" label="Date" state={colState} onStateChange={setColState} data={mappedLoans} />
                </th>
                <th className="px-4 py-3">
                  <ColumnFilterHeader columnKey="emp_code" label="Emp Code" state={colState} onStateChange={setColState} data={mappedLoans} />
                </th>
                <th className="px-4 py-3">
                  <ColumnFilterHeader columnKey="empName" label="EMP Name" state={colState} onStateChange={setColState} data={mappedLoans} />
                </th>
                <th className="px-4 py-3">
                  <ColumnFilterHeader columnKey="department" label="Department Name" state={colState} onStateChange={setColState} data={mappedLoans} />
                </th>
                <th className="px-4 py-3 text-right">
                  <ColumnFilterHeader columnKey="loan_amount" label="Loan Amt" state={colState} onStateChange={setColState} data={mappedLoans} className="text-right" />
                </th>
                <th className="px-4 py-3 text-right text-emerald-600">
                  <ColumnFilterHeader columnKey="totalDeducted" label="Deducted Amt" state={colState} onStateChange={setColState} data={mappedLoans} className="text-right text-emerald-600" />
                </th>
                <th className="px-4 py-3 text-right">
                  <ColumnFilterHeader columnKey="deduction_amount" label="Deduction / Month" state={colState} onStateChange={setColState} data={mappedLoans} className="text-right" />
                </th>
                <th className="px-4 py-3 text-center">
                  <ColumnFilterHeader columnKey="display_status" label="Status" state={colState} onStateChange={setColState} data={mappedLoans} className="text-center" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredLoans.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-muted-foreground">
                    <div className="flex flex-col items-center gap-2">
                      <FileText className="w-8 h-8 opacity-20" />
                      No loans found.
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedLoans.map((loan: any, idx: number) => {
                  const isExpanded = expandedLoanId === loan.id;
                  const statusKey = loan.display_status || (loan.status === 'completed' ? 'COMPLETED' : loan.status === 'waiting' ? 'WAITING' : 'ACTIVE');
                  return (
                    <React.Fragment key={loan.id}>
                      <tr 
                        className={`hover:bg-muted/20 transition-colors cursor-pointer ${isExpanded ? 'bg-muted/10' : ''}`}
                        onClick={() => setExpandedLoanId(isExpanded ? null : loan.id)}
                      >
                        <td className="px-4 py-3">
                          {isExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{startIndex + idx + 1}</td>
                        <td className="px-4 py-3 font-medium">
                          {loan.loan_date || loan.date || loan.created_at ? format(new Date(loan.loan_date || loan.date || loan.created_at), "dd MMM yyyy") : "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{loan.emp_code}</td>
                        <td className="px-4 py-3 font-semibold">{loan.empName}</td>
                        <td className="px-4 py-3">{loan.department}</td>
                        <td className="px-4 py-3 text-right font-bold text-foreground">{fmtINR(loan.loan_amount)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-600">{fmtINR(loan.totalDeducted)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-amber-600">{fmtINR(loan.deduction_amount)}</td>
                        <td className="px-4 py-3 text-center">
                          {statusKey === 'ACTIVE' ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-blue-600 text-white shadow-xs">
                              ACTIVE
                            </span>
                          ) : statusKey === 'WAITING' ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-amber-500 text-white shadow-xs">
                              WAITING
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-600 text-white shadow-xs">
                              COMPLETED
                            </span>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-muted/5 border-b border-border">
                          <td colSpan={10} className="p-0">
                            <div className="px-14 py-4 bg-muted/10 inner-shadow">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                                <HistoryIcon className="w-3.5 h-3.5" /> 
                                Loan History & Deductions
                              </h4>
                              {loan.history.length === 0 ? (
                                <p className="text-xs text-muted-foreground italic bg-background p-3 border border-border rounded">No deductions or history recorded yet.</p>
                              ) : (
                                <div className="border border-border/60 rounded-md bg-background max-h-64 overflow-y-auto">
                                  <table className="w-full text-xs text-left relative">
                                    <thead className="bg-muted/30 text-muted-foreground border-b border-border/60 sticky top-0 backdrop-blur-md z-10">
                                      <tr>
                                        <th className="px-3 py-2">Deduction Month</th>
                                        <th className="px-3 py-2 text-right">Deducted Amt</th>
                                        <th className="px-3 py-2 text-right">Balance After</th>
                                        <th className="px-3 py-2 text-center">Skipped?</th>
                                        <th className="px-3 py-2 w-1/3">Reason / Remarks</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/40 font-mono">
                                      {loan.history.map((h: any, hIdx: number) => (
                                        <tr key={h.id || hIdx} className="hover:bg-muted/5">
                                          <td className="px-3 py-2 font-sans font-medium text-foreground">{getDeductionMonthLabel(h)}</td>
                                          <td className={`px-3 py-2 text-right font-semibold ${h.is_freeze || !h.deduction_amount ? 'text-muted-foreground' : (Number(h.deduction_amount) < 0 ? 'text-blue-500' : 'text-green-600')}`}>
                                            {h.is_freeze || !h.deduction_amount ? "—" : fmtINR(Math.abs(h.deduction_amount))}
                                            {Number(h.deduction_amount) < 0 && " (Revoked)"}
                                          </td>
                                          <td className="px-3 py-2 text-right font-bold">{fmtINR(h.balance)}</td>
                                          <td className="px-3 py-2 text-center font-sans">
                                            {h.is_freeze ? (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                                                Yes
                                              </span>
                                            ) : "—"}
                                          </td>
                                          <td className="px-3 py-2 font-sans text-muted-foreground truncate max-w-[200px]" title={h.reason}>
                                            {h.reason || "—"}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-3 bg-muted/30 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Rows per page:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(val) => {
                setPageSize(Number(val));
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-7 w-20 text-xs bg-background">
                <SelectValue placeholder="15" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="15">15</SelectItem>
                <SelectItem value="30">30</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
                <SelectItem value="99999">All</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-muted-foreground ml-2">
              Showing {totalLoans === 0 ? 0 : startIndex + 1} to {Math.min(startIndex + (pageSize >= 99999 ? totalLoans : pageSize), totalLoans)} of {totalLoans} records
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safeCurrentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2.5 text-xs gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </Button>
            <span className="px-2 py-1 text-xs font-semibold text-foreground">
              {safeCurrentPage} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 px-2.5 text-xs gap-1"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// A simple icon component since History isn't imported from lucide-react in the header
function HistoryIcon(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  );
}
