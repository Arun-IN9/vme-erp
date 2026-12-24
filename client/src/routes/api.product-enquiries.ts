import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import fs from "fs";
import path from "path";

const DATA_DIR = path.resolve(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "product_enquiries.json");

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch {}
  }
  if (!fs.existsSync(DATA_FILE)) {
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2), "utf8");
    } catch {}
  }
}

function readLocalEnquiries(): any[] {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    return JSON.parse(raw) || [];
  } catch {
    return [];
  }
}

function writeLocalEnquiries(data: any[]) {
  ensureDataFile();
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
  } catch {}
}

export const Route = createFileRoute("/api/product-enquiries")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const localData = readLocalEnquiries();
          return new Response(JSON.stringify(localData), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          return new Response(JSON.stringify({ error: err.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },

      POST: async ({ request }) => {
        try {
          const body = await request.json();
          const item = Array.isArray(body) ? body[0] : body;

          if (!item || !item.id) {
            return new Response(JSON.stringify({ error: "Invalid enquiry data" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          // 1. Try saving to Supabase
          try {
            await (supabaseAdmin as any).from("product_enquiries").upsert([item]);
          } catch (e) {
            // Supabase table not available
          }

          // 2. Always persist to server file
          const current = readLocalEnquiries();
          const idx = current.findIndex((e: any) => e.id === item.id);
          if (idx >= 0) {
            current[idx] = item;
          } else {
            current.unshift(item);
          }
          writeLocalEnquiries(current);

          return new Response(JSON.stringify(item), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          return new Response(JSON.stringify({ error: err.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },

      DELETE: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const id = url.searchParams.get("id");

          if (!id) {
            return new Response(JSON.stringify({ error: "Enquiry ID is required" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          try {
            await (supabaseAdmin as any).from("product_enquiries").delete().eq("id", id);
          } catch {}

          const current = readLocalEnquiries();
          const filtered = current.filter((e: any) => e.id !== id);
          writeLocalEnquiries(filtered);

          return new Response(JSON.stringify({ success: true, id }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          return new Response(JSON.stringify({ error: err.message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
