import express from "express";
import fs from "node:fs";
import { createServer as createHttpServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GitHubActionsService,
  assertValidRunId,
  buildCsvBuffer,
  buildXlsxBuffer,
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
const github = new GitHubActionsService();

app.use(express.json({ limit: "64kb" }));

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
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

app.get("/api/jobs", async (_req, res) => {
  const status = getGitHubConfigStatus(rootDir);
  if (!status.configured) {
    res.json({
      configured: false,
      missing_env_vars: status.missing_env_vars,
      jobs: [],
      stats: {
        total_jobs: 0,
        completed_jobs: 0,
        running_jobs: 0,
        queued_jobs: 0,
        failed_jobs: 0,
        total_businesses_collected: 0,
      },
    });
    return;
  }

  try {
    const data = await github.listJobs();
    res.json({
      configured: true,
      missing_env_vars: [],
      jobs: data.jobs,
      stats: data.stats,
    });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to fetch GitHub Actions workflow runs.",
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
    const job = await github.dispatchWorkflow(categories, cities);
    res.status(202).json({ job });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 500).json({
      error: e.message || "Failed to trigger GitHub Actions workflow.",
    });
  }
});

app.post("/api/jobs/:runId/cancel", async (req, res) => {
  try {
    const runId = assertValidRunId(req.params.runId);
    await github.cancelRun(runId);
    res.json({ ok: true, run_id: runId });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to cancel GitHub Actions workflow run.",
    });
  }
});

app.get("/api/jobs/:runId/results", async (req, res) => {
  try {
    const runId = assertValidRunId(req.params.runId);
    const forceRefresh = req.query.refresh === "1";
    const artifact = await github.getArtifactData(runId, forceRefresh);
    res.json(artifact);
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to retrieve workflow output artifact.",
    });
  }
});

app.get("/api/jobs/:runId/download", async (req, res) => {
  try {
    const runId = assertValidRunId(req.params.runId);
    const format = String(req.query.format || "json").toLowerCase();
    const artifact = await github.getArtifactData(runId);
    const baseName = `leadforge-run-${runId}`;

    if (format === "csv") {
      const csv = buildCsvBuffer(artifact.leads);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${baseName}.csv"`
      );
      res.send(csv);
      return;
    }

    if (format === "xlsx") {
      const xlsx = await buildXlsxBuffer(artifact.leads, `Run ${runId}`);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${baseName}.xlsx"`
      );
      res.send(xlsx);
      return;
    }

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${baseName}.json"`
    );
    res.send(JSON.stringify(artifact.leads, null, 2));
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to prepare export file.",
    });
  }
});

app.get("/api/results", async (req, res) => {
  const status = getGitHubConfigStatus(rootDir);
  if (!status.configured) {
    res.json({
      configured: false,
      run_id: null,
      artifact_name: null,
      source_file: null,
      categories: [],
      cities: [],
      leads: [],
      available_runs: [],
    });
    return;
  }

  try {
    const { jobs } = await github.listJobs();
    const completedRuns = jobs.filter(
      (j) => j.status === "Completed" && j.has_artifacts && j.run_id !== null
    );

    const requestedRunId =
      typeof req.query.runId === "string" && req.query.runId.trim()
        ? assertValidRunId(req.query.runId.trim())
        : null;

    const targetRunId = requestedRunId ?? completedRuns[0]?.run_id ?? null;

    if (!targetRunId) {
      res.json({
        configured: true,
        run_id: null,
        artifact_name: null,
        source_file: null,
        categories: [],
        cities: [],
        leads: [],
        available_runs: completedRuns.map((j) => ({
          run_id: j.run_id,
          job_id: j.job_id,
          run_number: j.run_number,
          completed_at: j.completed_at,
          artifact_name: j.artifact_name,
        })),
      });
      return;
    }

    const artifact = await github.getArtifactData(targetRunId);
    res.json({
      configured: true,
      ...artifact,
      available_runs: completedRuns.map((j) => ({
        run_id: j.run_id,
        job_id: j.job_id,
        run_number: j.run_number,
        completed_at: j.completed_at,
        artifact_name: j.artifact_name,
      })),
    });
  } catch (err) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode || 502).json({
      error: e.message || "Failed to load workflow results.",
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
    if (e.type === "entity.parse.failed" || (err instanceof SyntaxError && e.status === 400)) {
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
    process.env.NODE_ENV === "production" || (isDist && fs.existsSync(clientDist));

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Serve the HMR WebSocket on this HTTP server so the browser connects
        // through the same origin instead of Vite's standalone 24678 port.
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
