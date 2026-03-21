import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { setupWebhook } from "./bot";
import { spawn } from "child_process";
import { join } from "path";

const app = express();
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  await registerRoutes(httpServer, app);

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    console.error("Internal Server Error:", err);

    if (res.headersSent) {
      return next(err);
    }

    return res.status(status).json({ message });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  
  // Detect production by checking WEBAPP_URL (same logic as listener.py)
  const webappUrl = process.env.WEBAPP_URL || "";
  const isProduction = webappUrl.includes("replit.app");

  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);
      setupWebhook().catch(e => console.error("[Bot] Webhook setup error:", e));

      if (isProduction) {
        startChannelListener();
      }
    },
  );
})();

let listenerRestartCount = 0;

function startChannelListener(): void {
  const scriptPath = join(process.cwd(), "pyrogram_service", "listener.py");
  listenerRestartCount++;
  const attempt = listenerRestartCount;
  console.log(`[Listener] Starting Channel Listener (production, attempt #${attempt})...`);

  const proc = spawn("python3", [scriptPath], {
    env: { ...process.env, LISTENER_SOURCE: "node" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  proc.stdout?.on("data", (data: Buffer) => {
    const lines = data.toString().split("\n").filter(Boolean);
    for (const line of lines) console.log(`[Listener] ${line}`);
  });

  proc.stderr?.on("data", (data: Buffer) => {
    const lines = data.toString().split("\n").filter(Boolean);
    for (const line of lines) console.log(`[Listener:err] ${line}`);
  });

  proc.on("close", (code) => {
    const delay = Math.min(30, 15 * attempt);
    console.log(`[Listener] Process exited with code ${code}. Restarting in ${delay}s...`);
    setTimeout(startChannelListener, delay * 1000);
  });

  proc.on("error", (err) => {
    console.log(`[Listener] Failed to spawn: ${err.message}. Retrying in 30s...`);
    setTimeout(startChannelListener, 30000);
  });
}
