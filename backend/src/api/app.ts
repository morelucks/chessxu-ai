import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { ZodError } from "zod";
import {
  createTaskInputSchema,
  getChainConfig,
  submitSignedMandateSchema
} from "../shared/index.js";
import { BuyerAgent, CURATED_CHESS_PUZZLES } from "../agents/index.js";
import { HspCoordinatorClient } from "../hsp/index.js";
import { loadConfig, type AppConfig } from "./config.js";
import { openDatabase, type SqliteDatabase } from "./db.js";
import { ChessXuRepository } from "./repository.js";
import { TaskReceiptAttester } from "./receiptAttester.js";
import { TaskOrchestrator } from "./orchestrator.js";

export interface ApiContext {
  app: express.Express;
  config: AppConfig;
  db: SqliteDatabase;
  orchestrator: TaskOrchestrator;
}

function parseCorsOrigin(raw: string): true | string[] {
  const trimmed = raw.trim();
  if (trimmed === "*") return true;
  const origins = trimmed
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (origins.length === 0 || origins.includes("*")) return true;
  return origins;
}

export function createApp(overrides: Partial<AppConfig> = {}): ApiContext {
  const config: AppConfig = { ...loadConfig(), ...overrides };
  const db = openDatabase(config.sqlitePath);
  const repo = new ChessXuRepository(db);
  const buyer = new BuyerAgent();
  const hsp = new HspCoordinatorClient({
    mode: config.hspMode,
    coordinatorUrl: config.hspCoordinatorUrl,
    apiKey: config.hspApiKey,
    rpcUrl: config.hskRpcUrl,
    chainId: config.hskChainId
  });
  const attester = new TaskReceiptAttester({
    rpcUrl: config.hskRpcUrl,
    chainId: config.hskChainId,
    registryAddress: config.taskReceiptRegistryAddress,
    attesterPrivateKey: config.attesterPrivateKey
  });
  const orchestrator = new TaskOrchestrator(repo, buyer, hsp, attester, config);

  const app = express();
  app.set("trust proxy", 1);

  app.use(
    cors({
      origin: parseCorsOrigin(config.corsOrigin)
    })
  );
  app.use(express.json({ limit: "1mb" }));

  const hasFrontendBundle = Boolean(
    config.staticDir && fs.existsSync(path.join(config.staticDir, "index.html"))
  );

  if (!hasFrontendBundle) {
    app.get("/", (_req, res) => {
      res.json({
        status: "ok",
        service: "chessxu-api",
        health: "/api/health"
      });
    });
  }

  app.get("/api/health", (_req, res) => {
    const chain = getChainConfig(config.hskChainId);
    res.json({
      status: "ok",
      service: "chessxu-api",
      hspMode: config.hspMode,
      chain,
      supportedAsset: {
        symbol: config.hspSupportedAsset,
        address: config.hspAssetAddress,
        decimals: config.hspAssetDecimals
      },
      registryConfigured: attester.isConfigured,
      registryAddress: config.taskReceiptRegistryAddress ?? null,
      llmEnabled: Boolean(config.llmConfig.apiKey)
    });
  });

  app.get("/api/chess/puzzles", (_req, res) => {
    res.json({ puzzles: CURATED_CHESS_PUZZLES });
  });

  app.get("/api/tasks", (_req, res) => {
    res.json({ tasks: orchestrator.listTasks() });
  });

  app.post("/api/tasks", async (req, res, next) => {
    try {
      const payload = createTaskInputSchema.parse({
        ...req.body,
        assetSymbol: config.hspSupportedAsset,
        assetAddress: config.hspAssetAddress,
        assetDecimals: config.hspAssetDecimals,
        chainId: config.hskChainId
      });
      const detail = orchestrator.createTask(payload);
      if (req.query.autoRun === "true") {
        const progressed = await orchestrator.runNegotiationAndVerification(detail.task.id);
        res.status(201).json(progressed);
        return;
      }
      res.status(201).json(detail);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/tasks/:id", (req, res) => {
    const detail = orchestrator.getTaskDetail(req.params.id);
    if (!detail) {
      res.status(404).json({ error: `Task '${req.params.id}' not found.` });
      return;
    }
    res.json(detail);
  });

  app.post("/api/tasks/:id/run", async (req, res, next) => {
    try {
      const detail = await orchestrator.runNegotiationAndVerification(req.params.id);
      res.json(detail);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/tasks/:id/settle", async (req, res, next) => {
    try {
      const input = submitSignedMandateSchema.parse(req.body);
      const detail = await orchestrator.submitSignedMandateAndSettle(req.params.id, input);
      res.json(detail);
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/tasks/:id/attest", async (req, res, next) => {
    try {
      const detail = await orchestrator.attestTaskReceipt(req.params.id);
      res.json(detail);
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/tasks/:id/onchain-receipt", async (req, res, next) => {
    try {
      const result = await orchestrator.verifyOnChainReceipt(req.params.id);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  if (hasFrontendBundle && config.staticDir) {
    const indexHtml = path.join(config.staticDir, "index.html");
    app.use(express.static(config.staticDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(indexHtml);
    });
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ZodError) {
      res.status(400).json({
        error: "Validation failed",
        issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
      });
      return;
    }

    const message = error instanceof Error ? error.message : "Internal server error";
    const status = message.includes("not found")
      ? 404
      : message.includes("failed") ||
          message.includes("blocked") ||
          message.includes("mismatch") ||
          message.includes("not configured") ||
          message.includes("must have") ||
          message.includes("No prepared")
        ? 400
        : 500;

    res.status(status).json({ error: message });
  });

  return { app, config, db, orchestrator };
}
