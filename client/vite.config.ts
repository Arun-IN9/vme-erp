// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { fileURLToPath } from "node:url";
import { ConfigEnv, loadEnv } from "vite";

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default (env: ConfigEnv) => {
  const { mode } = env;
  // Load env variables from .env to dynamically set the proxy target
  const loadedEnv = loadEnv(mode, process.cwd(), '');
  const attendanceTarget = loadedEnv.VITE_BASE_URL || loadedEnv.BASE_URL || "http://117.247.199.38:8081";

  // Ensure target doesn't end with a trailing slash for the proxy
  const cleanTarget = attendanceTarget.replace(/\/+$/, "");

  // New server: every import of the Supabase client gets ours instead (src/integrations/api/client.ts).
  // Without VITE_AUTH_MODE=express nothing changes.
  const dataClient =
    loadedEnv.VITE_AUTH_MODE === "express"
      ? [
          { find: /^@\/integrations\/supabase\/client$/, replacement: fromRoot("./src/integrations/api/client.ts") },
          { find: /^@\/integrations\/supabase\/client\.server$/, replacement: fromRoot("./src/integrations/api/client.server.ts") },
        ]
      : [];
  // Its server routes then talk to the local database with full access, so the dev server answers this computer only.
  const express = loadedEnv.VITE_AUTH_MODE === "express";
  if (express) process.env.ERP_SERVICE_KEY = loadedEnv.ERP_SERVICE_KEY ?? "";

  // The browser itself refuses to contact Supabase: it may only reach this computer and the listed services.
  const outside =
    "https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://*.googleapis.com https://*.google.com https://*.gstatic.com";
  const localOnlyPolicy = [
    `connect-src 'self' data: blob: http://localhost:* ws://localhost:* ${outside} https://ipwho.is https://freeipapi.com https://ipapi.co https://api.bigdatacloud.net https://nominatim.openstreetmap.org`,
    `img-src 'self' data: blob: http://localhost:* ${outside} https://*.r2.dev`,
    "media-src 'self' data: blob: http://localhost:*",
    "frame-src 'self' data: blob: http://localhost:*",
  ].join("; ");

  // New server (local database): do not forward to the real attendance server, where the HR screens could
  // add or delete employees. Set ATTENDANCE_PROXY=on only when that is really wanted.
  const noAttendance =
    (express || loadedEnv.ATTENDANCE_BLOCK === "on") && loadedEnv.ATTENDANCE_PROXY !== "on"
      ? () => false as const // answered with 404
      : undefined;

  const configFn = defineConfig({
    tanstackStart: {
      // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
      // nitro/vite builds from this
      server: { entry: "server" },
    },
    vite: {
      plugins: express
        ? [
            {
              name: "erp-local-only",
              configureServer(server: any) {
                server.middlewares.use((_req: any, res: any, next: () => void) => {
                  res.setHeader("Content-Security-Policy", localOnlyPolicy);
                  next();
                });
              },
            },
          ]
        : [],
      build: {
        rollupOptions: {
          external: ['canvas'],
        },
      },
      server: {
        ...(express ? { host: "localhost" } : {}),
        watch: {
          ignored: [
            "**/.data/**",
            "**/.data/*",
            "**/.data",
            "**/public/storage/**",
            "**/storage/**",
            "**/project-3d-layouts/**",
            "**/.git/**",
          ],
        },
        proxy: {
          ...(express ? { "/api/product-library": { target: loadedEnv.VITE_ERP_API_URL || "http://localhost:4000" } } : {}),
          "/api/public/attendance": {
            target: cleanTarget,
            changeOrigin: true,
            bypass: noAttendance,
            secure: false,
            rewrite: (path) => path.replace(/^\/api\/public\/attendance/, ""),
            configure: (proxy: any) => {
              proxy.on("proxyReq", (proxyReq: any) => {
                proxyReq.setHeader("Authorization", `Token ${loadedEnv.VITE_API_AUTH_TOKEN || loadedEnv.API_AUTH_TOKEN || "f138eb40f5109b24a12d5e256db160d3f2616af0"}`);
              });
              proxy.on("error", (err: any, _req: any, res: any) => {
                console.error(`[proxy error] ${err.message}`);
                if (!res.headersSent) {
                  res.writeHead(502, { 'Content-Type': 'application/json' });
                  res.end(JSON.stringify({ error: `Proxy Error: Target ${cleanTarget} is unreachable. Is the backend down?` }));
                }
              });
            },
          },
          "/personnel/api": {
            target: cleanTarget,
            changeOrigin: true,
            bypass: noAttendance,
            secure: false,
            configure: (proxy: any) => {
              proxy.on("proxyReq", (proxyReq: any) => {
                proxyReq.setHeader("Authorization", `Token ${loadedEnv.VITE_API_AUTH_TOKEN || loadedEnv.API_AUTH_TOKEN || "f138eb40f5109b24a12d5e256db160d3f2616af0"}`);
              });
              // Catch proxy errors to prevent AggregateError crashes in terminal
              proxy.on("error", (err: any, _req: any, res: any) => {
                console.error(`[proxy error] ${err.message}`);
                if (!res.headersSent) {
                  res.writeHead(502, { 'Content-Type': 'application/json' });
                  res.end(JSON.stringify({ error: `Proxy Error: Target ${cleanTarget} is unreachable. Is the backend down?` }));
                }
              });
            },
          },
          "/iclock/api": {
            target: cleanTarget,
            changeOrigin: true,
            bypass: noAttendance,
            secure: false,
            configure: (proxy: any) => {
              proxy.on("proxyReq", (proxyReq: any) => {
                proxyReq.setHeader("Authorization", `Token ${loadedEnv.VITE_API_AUTH_TOKEN || loadedEnv.API_AUTH_TOKEN || "f138eb40f5109b24a12d5e256db160d3f2616af0"}`);
              });
              proxy.on("error", (err: any, _req: any, res: any) => {
                console.error(`[proxy error] ${err.message}`);
                if (!res.headersSent) {
                  res.writeHead(502, { 'Content-Type': 'application/json' });
                  res.end(JSON.stringify({ error: `Proxy Error: Target ${cleanTarget} is unreachable. Is the backend down?` }));
                }
              });
            },
          },
        },
      },
      worker: {
        format: "es",
      },
      resolve: {
        alias: [
          ...dataClient,
          { find: "@xkt/XKTModel.js", replacement: fromRoot("./node_modules/@xeokit/xeokit-convert/src/XKTModel/XKTModel.js") },
          { find: "@xkt/parseIFCIntoXKTModel.js", replacement: fromRoot("./node_modules/@xeokit/xeokit-convert/src/parsers/parseIFCIntoXKTModel.js") },
          { find: "@xkt/writeXKTModelToArrayBuffer.js", replacement: fromRoot("./node_modules/@xeokit/xeokit-convert/src/XKTModel/writeXKTModelToArrayBuffer.js") },
        ],
      },
    }
  });

  return configFn(env);
};
