import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/api/product-library")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { data, error } = await (supabase as any)
            .from("standard_product_library")
            .select("*")
            .order("created_at", { ascending: false });

          if (error) {
            console.error("[api/product-library] Supabase query error:", error);
            return new Response(JSON.stringify([]), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }

          return new Response(JSON.stringify(data || []), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          console.error("[api/product-library] GET error:", err);
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
      },

      POST: async ({ request }) => {
        try {
          const body = await request.json();
          const item = Array.isArray(body) ? body[0] : body;

          if (!item || !item.id) {
            return new Response(JSON.stringify({ error: "Invalid product data" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          // Save exclusively to Supabase Cloud Database (Single Source of Truth)
          const { data, error } = await (supabase as any)
            .from("standard_product_library")
            .upsert([item], { onConflict: "id" })
            .select();

          if (error) {
            console.error("[api/product-library] Supabase upsert error:", error);
            return new Response(JSON.stringify({ error: error.message }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            });
          }

          return new Response(JSON.stringify(data?.[0] || item), {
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
            return new Response(JSON.stringify({ error: "Product ID is required" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          // Delete exclusively from Supabase Cloud Database
          const { error } = await (supabase as any)
            .from("standard_product_library")
            .delete()
            .eq("id", id);

          if (error) {
            console.error("[api/product-library] Supabase delete error:", error);
            return new Response(JSON.stringify({ error: error.message }), {
              status: 500,
              headers: { "Content-Type": "application/json" },
            });
          }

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
