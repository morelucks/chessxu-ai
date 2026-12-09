import type { ChainMetadata } from "./chains";
import type {
  ChessTacticsCriteria,
  Hex,
  TaskDetailResponse,
  TaskRecord,
  TaskType
} from "./types";

const rawApiBase = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
export const API_BASE =
  rawApiBase === "/" || rawApiBase === "same-origin"
    ? ""
    : rawApiBase
      ? rawApiBase.replace(/\/+$/, "")
      : import.meta.env.DEV
        ? "http://localhost:4000"
        : "";

export interface HealthResponse {
  status: string;
  service: string;
  hspMode: "live" | "sandbox";
  chain: ChainMetadata;
  supportedAsset: {
    symbol: string;
    address: Hex;
    decimals: number;
  };
  registryConfigured: boolean;
  registryAddress: Hex | null;
  llmEnabled: boolean;
}

export interface OnChainReceiptCheckResponse {
  configured: boolean;
  exists: boolean;
  receipt?: {
    taskId: Hex;
    artifactHash: Hex;
    evidenceHash: Hex;
    mandateHash: Hex;
    settlementRef: Hex;
    payer: Hex;
    provider: Hex;
    asset: Hex;
    amount: string;
    attester: Hex;
    recordedAt: number;
  };
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Request failed with HTTP ${res.status}`);
  }
  return body as T;
}

export const api = {
  getHealth: () => requestJson<HealthResponse>("/api/health"),
  listTasks: () => requestJson<{ tasks: TaskRecord[] }>("/api/tasks"),
  getTask: (id: string) => requestJson<TaskDetailResponse>(`/api/tasks/${id}`),
  createTask: (payload: {
    taskType: TaskType;
    title: string;
    prompt: string;
    maxBudget: string;
    payerAddress: Hex;
    chainId: number;
    criteria?: {
      minProducts: number;
      requireSources: boolean;
      requireJsonSummary: boolean;
      requiredFields: string[];
    };
    chessCriteria?: ChessTacticsCriteria;
  }) =>
    requestJson<TaskDetailResponse>("/api/tasks?autoRun=true", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  runTask: (id: string) =>
    requestJson<TaskDetailResponse>(`/api/tasks/${id}/run`, { method: "POST" }),
  settleTask: (id: string, mandateId: string, signature: Hex, txHash?: Hex) =>
    requestJson<TaskDetailResponse>(`/api/tasks/${id}/settle`, {
      method: "POST",
      body: JSON.stringify({ mandateId, signature, txHash })
    }),
  attestTask: (id: string) =>
    requestJson<TaskDetailResponse>(`/api/tasks/${id}/attest`, { method: "POST" }),
  verifyOnChainReceipt: (id: string) =>
    requestJson<OnChainReceiptCheckResponse>(`/api/tasks/${id}/onchain-receipt`)
};

