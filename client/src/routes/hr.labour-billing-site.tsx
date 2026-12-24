import { createFileRoute } from "@tanstack/react-router";
import { NmrLabourBillApprovalTab } from "@/components/payroll/NmrLabourBillApprovalTab";
import { useRole } from "@/lib/roles";

export const Route = createFileRoute("/hr/labour-billing-site")({
  head: () => ({ meta: [{ title: "Labour Billing Site · HR" }] }),
  component: HrLabourBillingSitePage,
});

function HrLabourBillingSitePage() {
  const role = useRole();
  const userRole = role === "Management" ? "Management" : role === "Admin" ? "Admin" : "HR Admin";

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col bg-background">
      <div className="flex-1 overflow-y-auto bg-background p-4">
        <NmrLabourBillApprovalTab module="HR" userRole={userRole} scope="site" />
      </div>
    </div>
  );
}
