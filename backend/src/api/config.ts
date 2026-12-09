import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { Hex } from "../shared/index.js";
import type { LlmConfig } from "../agents/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config();

export interface AppConfig {
  port: number;
  corsOrigin: string;
  sqlitePath: string;
  staticDir?: string;
  hskRpcUrl: string;
  hskChainId: number;
  hspMode: "live" | "sandbox";
  hspCoordinatorUrl?: string;
  hspApiKey?: string;
  hspSupportedAsset: string;
  hspAssetAddress: Hex;
  hspAssetDecimals: number;
  taskReceiptRegistryAddress?: Hex;
  attesterPrivateKey?: Hex;
  llmConfig: LlmConfig;
}

function resolveStaticDir(env: NodeJS.ProcessEnv): string | undefined {
  if (env.STATIC_DIR?.trim()) {
    return path.resolve(env.STATIC_DIR.trim());
  }
  const bundledPublic = path.resolve(__dirname, "../../public");
  if (fs.existsSync(path.join(bundledPublic, "index.html"))) {
    return bundledPublic;
  }
  return undefined;
}

function parseHexEnv(value: string | undefined): Hex | undefined {
  if (!value || !value.trim()) return undefined;
  const trimmed = value.trim();
  if (!/^0x[a-fA-F0-9]+$/.test(trimmed)) return undefined;
  return trimmed as Hex;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const hspMode = env.HSP_MODE === "live" ? "live" : "sandbox";

  return {
    port: Number(env.PORT || 4000),
    corsOrigin: env.CORS_ORIGIN || "http://localhost:5173",
    sqlitePath: env.SQLITE_PATH || path.resolve(process.cwd(), "data/chessxu.sqlite"),
    staticDir: resolveStaticDir(env),
    hskRpcUrl: env.HSK_RPC_URL || "https://testnet.hsk.xyz",
    hskChainId: Number(env.HSK_CHAIN_ID || 133),
    hspMode,
    hspCoordinatorUrl: env.HSP_COORDINATOR_URL?.trim() || undefined,
    hspApiKey: env.HSP_API_KEY?.trim() || undefined,
    hspSupportedAsset: env.HSP_SUPPORTED_ASSET || "USDC",
    hspAssetAddress:
      parseHexEnv(env.HSP_ASSET_ADDRESS) ?? "0x0000000000000000000000000000000000000001",
    hspAssetDecimals: Number(env.HSP_ASSET_DECIMALS || 6),
    taskReceiptRegistryAddress: parseHexEnv(env.TASK_RECEIPT_REGISTRY_ADDRESS),
    attesterPrivateKey: parseHexEnv(env.ATTESTER_PRIVATE_KEY),
    llmConfig: {
      apiKey: env.LLM_API_KEY?.trim() || undefined,
      baseUrl: env.LLM_BASE_URL?.trim() || "https://api.openai.com/v1",
      model: env.LLM_MODEL?.trim() || "gpt-4o-mini"
    }
  };
}

