import { createFileRoute } from "@tanstack/react-router";
import { InactiveEmployeesView } from "@/components/hr/InactiveEmployeesView";

export const Route = createFileRoute("/hr/inactive-employees")({
  head: () => ({ meta: [{ title: "Inactive Employees · HR" }] }),
  component: InactiveEmployeesView,
});
