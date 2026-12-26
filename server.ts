import express from "express";
import fs from "node:fs";
import { createServer as createHttpServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SingleJobCoordinator,
  assertValidRunId,
  getGitHubConfigStatus,
  validateScrapeInputs,
} from "./server/github.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDist = path.basename(__dirname) === "dist";
const rootDir = isDist ? path.join(__dirname, "..") : __dirname;

const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const HOST = "0.0.0.0";

const app = express();
const coordinator = new SingleJobCoordinator(rootDir);

app.use(express.json({ limit: "64kb" }));

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "leadforge" });
});

app.get("/api/config", (_req, res) => {
  res.json(getGitHubConfigStatus(rootDir));
});

app.get("/api/active-job", async (_req, res) => {
  try {
    const status = await coordinator.getActiveJobStatus(rootDir);
    res.json(status);
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to check active scraping job status.",
    });
  }
});

app.post("/api/active-job/acknowledge", async (req, res) => {
  try {
    const body = (req.body || {}) as { job_id?: unknown };
    const jobId =
      typeof body.job_id === "string" && body.job_id.trim()
        ? body.job_id.trim().slice(0, 80)
        : undefined;
    const cleared = await coordinator.acknowledgeFinishedJob(jobId);
    if (!cleared) {
      res.status(409).json({
        error: "Cannot clear a scraping job that is still in progress.",
      });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Failed to reset completed job state." });
  }
});

// Kept for backward compatibility with callers checking job state.
app.get("/api/jobs", async (_req, res) => {
  try {
    const status = await coordinator.getActiveJobStatus(rootDir);
    res.json({
      configured: status.configured,
      missing_env_vars: status.missing_env_vars,
      locked: status.locked,
      lock_message: status.lock_message,
      active_job: status.job,
    });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to check scraping job status.",
    });
  }
});

app.post("/api/jobs", async (req, res) => {
  try {
    const body = (req.body || {}) as {
      categories?: unknown;
      cities?: unknown;
    };
    const { categories, cities } = validateScrapeInputs(
      body.categories,
      body.cities
    );
    const job = await coordinator.startJob(categories, cities);
    res.status(202).json({ job });
  } catch (err) {
    const e = err as Error & {
      statusCode?: number;
      code?: string;
      job?: unknown;
    };
    res.status(e.statusCode || 500).json({
      error: e.message || "Failed to trigger GitHub Actions workflow.",
      ...(e.code ? { code: e.code } : {}),
      ...(e.job !== undefined ? { job: e.job } : {}),
    });
  }
});

app.post("/api/jobs/:runId/cancel", async (req, res) => {
  try {
    const runId = assertValidRunId(req.params.runId);
    await coordinator.cancelRun(runId);
    res.json({ ok: true, run_id: runId });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to cancel GitHub Actions workflow run.",
    });
  }
});

app.get("/api/jobs/:runId/download", async (req, res) => {
  try {
    const runId = assertValidRunId(req.params.runId);
    const format = String(req.query.format || "csv").toLowerCase();
    if (format !== "csv") {
      res.status(400).json({
        error: "Only CSV downloads are supported.",
      });
      return;
    }

    const artifact = await coordinator.getCsvArtifact(runId);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${artifact.filename}"`
    );
    res.setHeader("Cache-Control", "no-store");
    res.send(artifact.csv_buffer);
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to retrieve CSV artifact.",
    });
  }
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (res.headersSent || !req.path.startsWith("/api")) {
      next(err);
      return;
    }
    const e = err as { type?: string; status?: number };
    if (e.type === "entity.too.large") {
      res.status(413).json({ error: "Request body is too large." });
      return;
    }
    if (
      e.type === "entity.parse.failed" ||
      (err instanceof SyntaxError && e.status === 400)
    ) {
      res.status(400).json({ error: "Request body must be valid JSON." });
      return;
    }
    res.status(500).json({ error: "Unexpected server error." });
  }
);

async function startServer() {
  const httpServer = createHttpServer(app);
  const clientDist = path.join(rootDir, "dist", "client");
  const isProduction =
    process.env.NODE_ENV === "production" ||
    (isDist && fs.existsSync(clientDist));

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(clientDist));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`LeadForge server listening on http://${HOST}:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error("Failed to start LeadForge server:", err);
    process.exit(1);
  });
}

export default app;
