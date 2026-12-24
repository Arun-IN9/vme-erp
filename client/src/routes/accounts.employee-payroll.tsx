import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PayrollTab } from "@/routes/hr.payroll";
import { ElGainsTab } from "@/components/payroll/ElGainsTab";
import { Users, Building2, BadgeIndianRupee } from "lucide-react";

export const Route = createFileRoute("/accounts/employee-payroll")({
  head: () => ({ meta: [{ title: "Employee Payroll · Accounts & Ledger" }] }),
  component: EmployeePayrollAccountsPage,
});

const TABS = [
  { id: "vme_employees", label: "VME Employees (Staff)", icon: Users },
  { id: "rathinam_employees", label: "Blue Collar Employees", icon: Building2 },
  { id: "el_gains", label: "EL Gains", icon: BadgeIndianRupee },
];

function EmployeePayrollAccountsPage() {
  const [activeTab, setActiveTab] = useState("vme_employees");

  return (
    <div className="p-4 sm:p-5 w-full space-y-4">
      {/* Tab Navigation */}
      <div className="flex items-center gap-1 p-1 bg-card border border-border rounded-lg overflow-x-auto shrink-0 w-fit">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs whitespace-nowrap transition-all font-medium ${
              activeTab === tab.id
                ? "bg-primary text-primary-foreground shadow-sm font-semibold"
                : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            }`}
          >
            <tab.icon className="w-3.5 h-3.5" /> {tab.label}
          </button>
        ))}
      </div>

      <div>
        {activeTab === "vme_employees" && <PayrollTab categoryFilter="staff" allowRecordPayment={true} isAccountsView={true} />}
        {activeTab === "rathinam_employees" && <PayrollTab categoryFilter="rathinam" allowRecordPayment={true} isAccountsView={true} />}
        {activeTab === "el_gains" && <ElGainsTab mode="accounts" />}
      </div>
    </div>
  );
}
