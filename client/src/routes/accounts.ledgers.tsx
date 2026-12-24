import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useMemo, useEffect } from "react";
import { Plus, ListTree, RotateCcw, ChevronLeft, ChevronRight, Trash2, Pencil, Landmark, Users, Lock } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { exportRowsToExcel } from "@/lib/excel";
import { MasterExcelActions } from "@/components/MasterExcelActions";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  type LedgerAccount,
  type AccountGroup,
  type AccountGroupRow,
  fetchMergedLedgerAccounts,
  fetchAccountGroups,
  saveLedgerAccount,
  deleteLedgerAccount,
  getNextLedgerCode,
  natureToDrCr,
} from "@/lib/ledger-accounts";

export const Route = createFileRoute("/accounts/ledgers")({
  head: () => ({ meta: [{ title: "Chart of Accounts · Precast ERP" }] }),
  component: ChartOfAccountsPage,
});

const COA_EXPORT_COLUMNS = [
  { header: "Account Code", key: "account_code" as const },
  { header: "Ledger Name", key: "account_name" as const },
  { header: "Group", key: "sub_group" as const },
  { header: "Nature", key: "account_group" as const },
  { header: "Dr / Cr", key: "account_type" as const },
  { header: "Opening Balance", key: "opening_balance" as const },
  { header: "Active", key: "is_active" as const },
];

const NATURES: AccountGroup[] = ["Asset", "Liability", "Equity", "Revenue", "Expense"];
const NATURE_LABEL: Record<AccountGroup, string> = { Asset: "Assets", Liability: "Liabilities", Equity: "Equity", Revenue: "Income", Expense: "Expenses" };

const natureBadge = (n: string) =>
  n === "Asset" ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-300/40" :
  n === "Liability" ? "bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-300/40" :
  n === "Equity" ? "bg-zinc-500/10 text-zinc-800 dark:text-zinc-200 border border-zinc-300/40" :
  n === "Revenue" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-300/40" :
  "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-300/40";

function ChartOfAccountsPage() {
  const qc = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<LedgerAccount | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [groupName, setGroupName] = useState("");
  const [opBal, setOpBal] = useState("0");
  const [isActive, setIsActive] = useState(true);

  // Filters & pagination
  const [natureFilter, setNatureFilter] = useState("all");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>("all");

  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ["ledger_accounts"],
    queryFn: () => fetchMergedLedgerAccounts(),
    refetchOnMount: "always",
  });

  const { data: groups = [] } = useQuery<AccountGroupRow[]>({
    queryKey: ["account_groups"],
    queryFn: fetchAccountGroups,
  });

  const selectedGroup = groups.find((g) => g.group_name === groupName);
  const isPartyEdit = Boolean(editing?.is_party_ledger);
  // Groups a user can create ledgers in (bank and party groups are filled automatically)
  const creatableGroups = groups.filter((g) => !g.managed_by);
  const nextCode = selectedGroup ? getNextLedgerCode(selectedGroup.nature, accounts) : "";

  const resetForm = () => {
    setEditing(null);
    setName("");
    setGroupName("");
    setOpBal("0");
    setIsActive(true);
  };

  const openCreate = () => {
    resetForm();
    setIsOpen(true);
  };

  const openEdit = (acc: LedgerAccount) => {
    if (acc.is_bank_managed) {
      toast.info(`"${acc.account_name}" belongs to a bank account. Edit it from Bank Master.`);
      return;
    }
    if (acc.is_cash_managed) {
      toast.info(`"${acc.account_name}" belongs to a cash box. Edit it from Cash Master.`);
      return;
    }
    setEditing(acc);
    setName(acc.account_name);
    setGroupName(acc.sub_group);
    setOpBal(String(acc.opening_balance ?? 0));
    setIsActive(Boolean(acc.is_active));
    setIsOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!isPartyEdit) {
        if (!name.trim()) throw new Error("Enter the ledger name.");
        if (!groupName) throw new Error("Choose a group.");
      }
      await saveLedgerAccount(
        {
          id: editing?.id,
          account_code: editing ? editing.account_code : nextCode,
          account_name: name,
          sub_group: groupName,
          opening_balance: Number(opBal) || 0,
          is_active: isActive,
          is_party_ledger: isPartyEdit,
        },
        groups
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ledger_accounts"] });
      toast.success(editing ? "Ledger updated" : "Ledger created");
      setIsOpen(false);
      resetForm();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: (acc: LedgerAccount) => deleteLedgerAccount(acc),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ledger_accounts"] });
      toast.success("Ledger deleted");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleExport = () => {
    const rows = natureFilter === "all" ? accounts : accounts.filter((a) => a.account_group === natureFilter);
    exportRowsToExcel(rows, COA_EXPORT_COLUMNS, "chart_of_accounts.xlsx");
    toast.success(`Exported ${rows.length} ledgers to Excel`);
  };

  const filtered = accounts.filter((a) => natureFilter === "all" || a.account_group === natureFilter);

  const displayedAccounts = useMemo(() => {
    return applyColumnFilters(filtered, colFilters, (acc: LedgerAccount, key: string) => {
      switch (key) {
        case "account_code": return acc.account_code || "";
        case "account_name": return acc.account_name || "";
        case "sub_group": return acc.sub_group || "";
        case "account_type": return acc.account_type || "";
        case "opening_balance": return String(acc.opening_balance ?? 0);
        case "is_active": return acc.is_active ? "Active" : "Inactive";
        default: return "";
      }
    });
  }, [filtered, colFilters]);

  useEffect(() => {
    setCurrentPage(1);
  }, [natureFilter, colFilters]);

  const rowsPerPage = pageSize === "all" ? displayedAccounts.length : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(displayedAccounts.length / (rowsPerPage || 1)));
  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;
  const paginatedAccounts = useMemo(() => {
    if (pageSize === "all") return displayedAccounts;
    return displayedAccounts.slice(startIndex, startIndex + rowsPerPage);
  }, [displayedAccounts, pageSize, startIndex, rowsPerPage]);

  const drCr = selectedGroup ? natureToDrCr(selectedGroup.nature) : null;

  return (
    <div className="p-4 sm:p-5 w-full space-y-4">
      {/* Filters + actions */}
      <div className="bg-card border border-border rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nature:</span>
            <Select value={natureFilter} onValueChange={setNatureFilter}>
              <SelectTrigger className="w-40 bg-background h-8 text-xs">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All</SelectItem>
                {NATURES.map((n) => (
                  <SelectItem key={n} value={n} className="text-xs">{NATURE_LABEL[n]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {(natureFilter !== "all" || Object.keys(colFilters.selected).length > 0 || colFilters.sortKey !== null) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setNatureFilter("all");
                setColFilters(emptyColumnFilterState);
              }}
              className="h-8 text-xs gap-1"
            >
              <RotateCcw className="h-3 w-3" /> Reset Filters
            </Button>
          )}

          <span className="text-xs text-muted-foreground font-medium">
            Showing <b>{displayedAccounts.length}</b> ledgers
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <MasterExcelActions onExport={handleExport} onImport={() => {}} importing={false} />
          <Button size="sm" className="gap-1.5 h-8 text-xs font-semibold" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> New Ledger
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="p-12 text-center text-muted-foreground text-xs">Loading ledgers...</div>
        ) : paginatedAccounts.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
              <ListTree className="h-5 w-5" />
            </div>
            <div className="font-semibold text-sm text-foreground">No Ledgers Found</div>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Create expense, income, tax and other ledgers here. Bank ledgers are added from Bank Master, cash ledgers from Cash Master, and
              vendor / customer / employee ledgers are created automatically from vouchers.
            </p>
            <Button size="sm" onClick={openCreate} className="gap-1.5 text-xs font-semibold">
              <Plus className="h-3.5 w-3.5" /> New Ledger
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-muted/50 border-b border-border text-black dark:text-zinc-100 font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">
                <tr>
                  <th className="py-2.5 px-3 border-r border-border text-center w-12">S.NO</th>
                  <th className="py-2.5 px-3 border-r border-border">
                    <ColumnFilterHeader label="Code" columnKey="account_code" data={filtered}
                      accessor={(a: LedgerAccount) => a.account_code || ""} state={colFilters} onStateChange={setColFilters}
                      className="text-black dark:text-zinc-100 font-bold whitespace-nowrap" />
                  </th>
                  <th className="py-2.5 px-3 border-r border-border">
                    <ColumnFilterHeader label="Ledger Name" columnKey="account_name" data={filtered}
                      accessor={(a: LedgerAccount) => a.account_name || ""} state={colFilters} onStateChange={setColFilters}
                      className="text-black dark:text-zinc-100 font-bold whitespace-nowrap" />
                  </th>
                  <th className="py-2.5 px-3 border-r border-border">
                    <ColumnFilterHeader label="Group" columnKey="sub_group"
                      options={Array.from(new Set(filtered.map((a) => a.sub_group).filter(Boolean)))}
                      state={colFilters} onStateChange={setColFilters}
                      className="text-black dark:text-zinc-100 font-bold whitespace-nowrap" />
                  </th>
                  <th className="py-2.5 px-3 border-r border-border">
                    <ColumnFilterHeader label="Dr / Cr" columnKey="account_type" options={["Debit", "Credit"]}
                      state={colFilters} onStateChange={setColFilters}
                      className="text-black dark:text-zinc-100 font-bold whitespace-nowrap" />
                  </th>
                  <th className="py-2.5 px-3 border-r border-border">
                    <ColumnFilterHeader label="Opening Bal" columnKey="opening_balance" state={colFilters}
                      onStateChange={setColFilters} className="text-black dark:text-zinc-100 font-bold whitespace-nowrap" />
                  </th>
                  <th className="py-2.5 px-3 border-r border-border">
                    <ColumnFilterHeader label="Status" columnKey="is_active" options={["Active", "Inactive"]}
                      state={colFilters} onStateChange={setColFilters}
                      className="text-black dark:text-zinc-100 font-bold whitespace-nowrap" />
                  </th>
                  <th className="py-2.5 px-3 text-center w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-foreground font-mono text-xs">
                {paginatedAccounts.map((acc: LedgerAccount, idx: number) => (
                  <tr key={acc.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-2 px-3 border-r border-border text-center text-[11px] text-muted-foreground">{startIndex + idx + 1}</td>
                    <td className="py-2 px-3 font-bold border-r border-border whitespace-nowrap">{acc.account_code}</td>
                    <td className="py-2 px-3 font-sans font-semibold border-r border-border whitespace-nowrap">
                      {acc.account_name}
                    </td>
                    <td className="py-2 px-3 font-sans border-r border-border">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs text-foreground">{acc.sub_group}</span>
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide w-fit ${natureBadge(acc.account_group)}`}>
                          {acc.account_group}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-center border-r border-border">
                      <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold ${acc.account_type === "Debit" ? "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10" : "text-blue-700 dark:text-blue-400 bg-blue-500/10"}`}>
                        {acc.account_type === "Debit" ? "Dr" : "Cr"}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right border-r border-border font-bold bg-muted/10 whitespace-nowrap">
                      ₹ {Number(acc.opening_balance || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      <span className="ml-1 text-[10px] text-muted-foreground font-normal">{acc.account_type === "Debit" ? "Dr" : "Cr"}</span>
                    </td>
                    <td className="py-2 px-3 text-center font-sans border-r border-border">
                      <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ${acc.is_active ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-zinc-500/15 text-zinc-500"}`}>
                        {acc.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-center font-sans whitespace-nowrap">
                      {acc.is_bank_managed ? (
                        <span className="text-[10px] text-muted-foreground" title="Edit or deactivate this ledger from Bank Master">Bank Master</span>
                      ) : acc.is_cash_managed ? (
                        <span className="text-[10px] text-muted-foreground" title="Edit or deactivate this ledger from Cash Master">Cash Master</span>
                      ) : (
                        <div className="inline-flex items-center gap-0.5">
                          <button onClick={() => openEdit(acc)} className="text-muted-foreground hover:text-primary p-1 rounded hover:bg-muted"
                            title={acc.is_party_ledger ? "Edit opening balance / status" : "Edit ledger"}>
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {!acc.is_party_ledger && (
                            <button
                              onClick={() => {
                                if (confirm(`Delete "${acc.account_name}" (${acc.account_code})?`)) deleteMut.mutate(acc);
                              }}
                              className="text-muted-foreground hover:text-rose-600 p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="Delete ledger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {displayedAccounts.length > 0 && (
          <div style={{ display: "none" }} className="px-3.5 py-2 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span className="text-[11px]">Rows per page:</span>
              <Select value={pageSize} onValueChange={(val) => { setPageSize(val); setCurrentPage(1); }}>
                <SelectTrigger className="h-7 w-20 text-xs bg-background">
                  <SelectValue placeholder={pageSize} />
                </SelectTrigger>
                <SelectContent>
                  {["10", "20", "50", "100", "all"].map((v) => (
                    <SelectItem key={v} value={v} className="text-xs">{v === "all" ? "All" : v}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-[11px]">
                Showing {startIndex + 1} to {Math.min(startIndex + rowsPerPage, displayedAccounts.length)} of {displayedAccounts.length} entries
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" disabled={currentPage <= 1 || pageSize === "all"}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} className="h-7 px-2 text-xs">
                <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Previous
              </Button>
              <span className="px-2 font-mono text-[11px] font-medium text-foreground">Page {currentPage} of {totalPages}</span>
              <Button variant="outline" size="sm" disabled={currentPage >= totalPages || pageSize === "all"}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} className="h-7 px-2 text-xs">
                Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Create / edit ledger */}
      <Sheet open={isOpen} onOpenChange={(o) => { setIsOpen(o); if (!o) resetForm(); }}>
        <SheetContent side="right" className="sm:max-w-xl w-full p-0 flex flex-col bg-card border-l border-border shadow-2xl">
          <SheetHeader className="p-4 sm:p-5 border-b border-border bg-muted/20">
            <SheetTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <ListTree className="h-5 w-5 text-primary" />
              <span>{editing ? "Edit Ledger" : "Create Ledger"}</span>
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              {isPartyEdit
                ? "This ledger was created automatically for a party. Only the opening balance and status can be changed."
                : "Every ledger belongs to a group. The group decides whether it is an asset, liability, equity, income or expense and its normal side (Dr / Cr)."}
            </SheetDescription>
          </SheetHeader>

          <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ledger Name</label>
              <Input
                placeholder="e.g. Bank Charges, Office Rent, GST Input - CGST"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isPartyEdit}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Group (Under)</label>
              {isPartyEdit ? (
                <div className="h-8 px-3 flex items-center gap-2 rounded-md border border-border bg-muted/40">
                  <Lock className="h-3.5 w-3.5 text-muted-foreground" /> {groupName}
                </div>
              ) : (
                <Select value={groupName || undefined} onValueChange={setGroupName}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select group" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[320px] overflow-y-auto">
                    {NATURES.map((n) => {
                      const list = creatableGroups.filter((g) => g.nature === n);
                      if (list.length === 0) return null;
                      return (
                        <div key={n}>
                          <div className="px-2 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{n}</div>
                          {list.map((g) => (
                            <SelectItem key={g.group_name} value={g.group_name} className="text-xs">{g.group_name}</SelectItem>
                          ))}
                        </div>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
              {selectedGroup?.description && !isPartyEdit && (
                <p className="text-[11px] text-muted-foreground">{selectedGroup.description}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Code</label>
                <Input readOnly value={editing ? editing.account_code : nextCode || "Auto"}
                  className="h-8 font-mono font-bold uppercase text-xs bg-muted/40 cursor-not-allowed" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Nature</label>
                <Input readOnly value={selectedGroup?.nature || "—"} className="h-8 text-xs bg-muted/40 cursor-not-allowed" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Normal Side</label>
                <Input readOnly value={drCr ? (drCr === "Debit" ? "Debit (Dr)" : "Credit (Cr)") : "—"} className="h-8 text-xs bg-muted/40 cursor-not-allowed" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Opening Balance (₹){drCr ? ` – ${drCr === "Debit" ? "Dr" : "Cr"}` : ""}
                </label>
                <Input type="number" placeholder="0.00" value={opBal} onChange={(e) => setOpBal(e.target.value)} className="h-8 font-mono text-xs" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Status</label>
                <Select value={isActive ? "Active" : "Inactive"} onValueChange={(v) => setIsActive(v === "Active")}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active" className="text-xs">Active</SelectItem>
                    <SelectItem value="Inactive" className="text-xs">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <SheetFooter className="p-4 sm:p-5 border-t border-border bg-muted/10 flex flex-row items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsOpen(false)} className="h-8 text-xs">Back</Button>
            <Button size="sm" onClick={() => saveMut.mutate()} disabled={saveMut.isPending} className="h-8 text-xs font-semibold">
              {saveMut.isPending ? "Saving..." : editing ? "Save Changes" : "Create Ledger"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
