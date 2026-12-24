import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/products-design")({
  beforeLoad: () => {
    throw redirect({ to: "/sales/library" });
  },
});
