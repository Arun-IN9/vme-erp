import express, { Request, Response, NextFunction } from "express";
import axios from "axios";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

// ES Module compatible __dirname resolution
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from root .env file
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const app = express();

// Configuration from Environment Variables
const PORT = process.env.PORT || 5000;
const API_URL = (process.env.API_URL || process.env.BASE_URL || "http://117.247.199.38:8081").replace(/\/+$/, "");
const API_TOKEN = process.env.API_TOKEN || process.env.API_AUTH_TOKEN || "f138eb40f5109b24a12d5e256db160d3f2616af0";

// Enable CORS and JSON body parsing
app.use(cors({ origin: "*", methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"] }));
app.use(express.json());

// Set permissive headers for local development & DevTools
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS, PUT, PATCH, DELETE");
  res.setHeader("Access-Control-Allow-Headers", "X-Requested-With,content-type,authorization");

  // Handle Chrome DevTools or .well-known system requests
  if (req.path.startsWith("/.well-known")) {
    res.status(200).json({});
    return;
  }

  next();
});

// ============================================================================
// Express 5 Compatible Universal Proxy Handler
// Proxies requests to http://117.247.199.38:8081
// ============================================================================
const proxyHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    const fullPath = req.originalUrl || req.url;
    let targetEndpoint = fullPath;

    if (fullPath.startsWith("/api/public/attendance")) {
      targetEndpoint = fullPath.replace("/api/public/attendance", "");
    } else if (fullPath.startsWith("/attendance")) {
      targetEndpoint = fullPath.replace("/attendance", "/iclock/api/transactions");
      if (!targetEndpoint.startsWith("/iclock/api/transactions/")) {
        targetEndpoint = targetEndpoint.replace("/iclock/api/transactions", "/iclock/api/transactions/");
      }
    }

    const targetUrl = `${API_URL}${targetEndpoint}`;

    const response = await axios({
      method: req.method,
      url: targetUrl,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Token ${API_TOKEN}`,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      data: req.method !== "GET" && req.method !== "HEAD" ? req.body : undefined,
      timeout: 30000,
    });

    res.status(response.status).json(response.data);
  } catch (error: any) {
    console.error(`Error proxying ${req.method} ${req.originalUrl || req.url}:`, error?.message || error);
    const status = error?.response?.status || 500;
    const data = error?.response?.data || {
      error: "Failed to fetch data from external API",
      message: error?.message || "Internal Server Error",
    };
    res.status(status).json(data);
  }
};

// ============================================================================
// Express Middleware Routes
// ============================================================================

/**
 * Root Endpoint - GET /
 */
app.get("/", (_req: Request, res: Response): void => {
  res.status(200).json({
    message: "🚀 Express Middleware Server is running successfully!",
    status: "OK",
    targetApiUrl: API_URL,
    availableEndpoints: [
      "GET /attendance",
      "ALL /personnel/api/*",
      "ALL /iclock/api/*",
      "ALL /api/public/attendance/*",
      "GET /health"
    ],
  });
});

/**
 * Health Check Endpoint
 */
app.get("/health", (_req: Request, res: Response): void => {
  res.status(200).json({
    status: "OK",
    server: "Node.js Express Middleware Server",
    targetApiUrl: API_URL,
    port: PORT,
  });
});

// Proxy route prefixes for Express 5 compatibility
app.use("/api/public/attendance", proxyHandler);
app.use("/attendance", proxyHandler);
app.use("/personnel/api", proxyHandler);
app.use("/iclock/api", proxyHandler);

// Keep process alive indefinitely
if (process.stdin.isTTY) {
  process.stdin.resume();
}

process.on("SIGINT", () => {
  console.log("\nStopping Express Middleware Server...");
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.log("\nStopping Express Middleware Server...");
  process.exit(0);
});

// Start Express Server
app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🚀 Express Middleware Server is running`);
  console.log(`🌐 Local URL: http://localhost:${PORT}`);
  console.log(`📡 External Target API: ${API_URL}`);
  console.log(`==================================================`);
});
