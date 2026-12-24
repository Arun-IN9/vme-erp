import { createFileRoute } from "@tanstack/react-router";
import { TanksDivisionHub } from "@/components/tanks/tanks-division-hub";

export const Route = createFileRoute("/tanks-division")({
  head: () => ({ meta: [{ title: "Precast Tanks Division · Precast ERP" }] }),
  component: TanksDivisionPage,
});

function TanksDivisionPage() {
  return (
    <div className="p-6">
      <TanksDivisionHub />
    </div>
  );
}
