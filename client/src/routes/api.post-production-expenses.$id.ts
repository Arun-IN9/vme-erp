import { createFileRoute } from "@tanstack/react-router";

// Closed: this endpoint had no login check and used the service-role key, so anyone could read or
// change expenses. The app uses the database directly, with the signed-in user's permissions.
const closed = async () => Response.json({ error: "This endpoint is closed." }, { status: 410 });

export const Route = createFileRoute("/api/post-production-expenses/$id")({
  server: { handlers: { PATCH: closed, DELETE: closed } },
});
