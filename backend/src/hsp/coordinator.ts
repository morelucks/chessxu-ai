import crypto from "node:crypto";
import { createPublicClient, http } from "viem";
import {
  computeKeccak256Hash,
  getChainConfig,
  getExplorerTxUrl,
  type Hex,
  type PreparedMandate,
  type SettlementResult
} from "../shared/index.js";
import { verifyMandateSignature } from "./mandate.js";

export interface HspCoordinatorConfig {
  mode: "live" | "sandbox";
  coordinatorUrl?: string;
  apiKey?: string;
  rpcUrl?: string;
  chainId: number;
  fetchImpl?: typeof fetch;
}

export interface SubmitSettlementOptions {
  txHash?: Hex;
  existingSettlement?: SettlementResult;
  nowUnixSeconds?: number;
}

export interface OnChainTxCheck {
  verified: boolean;
  blockNumber?: number;
  status?: "success" | "reverted";
  reason?: string;
}

export class HspCoordinatorClient {
  private readonly config: HspCoordinatorConfig;
  private readonly fetchFn: typeof fetch;

  constructor(config: HspCoordinatorConfig) {
    if (config.mode === "live" && (!config.coordinatorUrl || !config.apiKey)) {
      throw new Error(
        "HSP_MODE=live requires both HSP_COORDINATOR_URL and HSP_API_KEY to be configured."
      );
    }
    this.config = config;
    this.fetchFn = config.fetchImpl ?? fetch;
  }

  get mode(): "live" | "sandbox" {
    return this.config.mode;
  }

  async verifyOnChainTransaction(txHash: Hex): Promise<OnChainTxCheck> {
    const rpcUrl = this.config.rpcUrl || getChainConfig(this.config.chainId).rpcUrl;
    try {
      const client = createPublicClient({
        transport: http(rpcUrl, { timeout: 10_000 })
      });
      const receipt = await client.getTransactionReceipt({ hash: txHash });
      if (receipt.status !== "success") {
        return {
          verified: false,
          blockNumber: Number(receipt.blockNumber),
          status: "reverted",
          reason: "On-chain settlement transaction reverted."
        };
      }
      return {
        verified: true,
        blockNumber: Number(receipt.blockNumber),
        status: "success"
      };
    } catch (error) {
      return {
        verified: false,
        reason:
          error instanceof Error
            ? `Failed to verify on-chain receipt: ${error.message}`
            : "Unknown RPC error while verifying settlement receipt."
      };
    }
  }

  async submitSignedMandate(
    mandate: PreparedMandate,
    signature: Hex,
    options: SubmitSettlementOptions = {}
  ): Promise<SettlementResult> {
    // Idempotency guard: return prior settled result rather than risking duplicate settlement
    if (options.existingSettlement && options.existingSettlement.status === "settled") {
      return options.existingSettlement;
    }

    // Always verify EIP-712 signature, digest integrity, and expiry before submitting
    const sigCheck = await verifyMandateSignature(mandate, signature, options.nowUnixSeconds);
    if (!sigCheck.valid) {
      throw new Error(`Mandate signature verification failed: ${sigCheck.error}`);
    }

    if (this.config.mode === "live") {
      return this.submitToLiveCoordinator(mandate, signature);
    }

    return this.submitToSandbox(mandate, signature, options.txHash);
  }

  private async submitToLiveCoordinator(
    mandate: PreparedMandate,
    signature: Hex
  ): Promise<SettlementResult> {
    const baseUrl = this.config.coordinatorUrl!.replace(/\/+$/, "");
    const response = await this.fetchFn(`${baseUrl}/v1/mandates/settle`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
        "Idempotency-Key": mandate.idempotencyKey
      },
      body: JSON.stringify({
        mandateId: mandate.id,
        mandateHash: mandate.mandateHash,
        idempotencyKey: mandate.idempotencyKey,
        typedData: mandate.typedData,
        signature
      })
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => response.statusText);
      throw new Error(`HSP Coordinator error (${response.status}): ${errorText}`);
    }

    const body = (await response.json()) as {
      status?: "pending" | "settled" | "failed";
      settlementRef?: Hex;
      txHash?: Hex;
      coordinatorReference?: string;
    };

    const txHash = body.txHash;
    let verifiedOnChain = false;
    let chainCheck: OnChainTxCheck | undefined;
    if (txHash) {
      chainCheck = await this.verifyOnChainTransaction(txHash);
      verifiedOnChain = chainCheck.verified;
    }

    const status =
      body.status === "failed"
        ? "failed"
        : body.status === "settled" && (!txHash || verifiedOnChain)
          ? "settled"
          : "pending";

    const settlementRef =
      body.settlementRef ??
      txHash ??
      computeKeccak256Hash({
        kind: "hsp:live:settlement:v1",
        mandateHash: mandate.mandateHash,
        coordinatorReference: body.coordinatorReference ?? mandate.id
      });

    return {
      id: `set_${crypto.randomUUID().slice(0, 12)}`,
      taskId: mandate.taskId,
      mandateId: mandate.id,
      mandateHash: mandate.mandateHash,
      mode: "live",
      status,
      settlementRef,
      txHash,
      explorerUrl: txHash ? getExplorerTxUrl(mandate.message.chainId, txHash) : null,
      verifiedOnChain,
      coordinatorReference: body.coordinatorReference ?? `hsp-live-${mandate.id}`,
      settledAt: new Date().toISOString(),
      rawDetails: {
        coordinatorStatus: body.status ?? "unknown",
        chainCheck
      }
    };
  }

  private async submitToSandbox(
    mandate: PreparedMandate,
    signature: Hex,
    txHash?: Hex
  ): Promise<SettlementResult> {
    let verifiedOnChain = false;
    let chainCheck: OnChainTxCheck | undefined;

    if (txHash) {
      chainCheck = await this.verifyOnChainTransaction(txHash);
      verifiedOnChain = chainCheck.verified;
    }

    const settlementRef =
      txHash ??
      computeKeccak256Hash({
        kind: "hsp:sandbox:settlement:v1",
        mandateHash: mandate.mandateHash,
        signature
      });

    return {
      id: `set_${crypto.randomUUID().slice(0, 12)}`,
      taskId: mandate.taskId,
      mandateId: mandate.id,
      mandateHash: mandate.mandateHash,
      mode: "sandbox",
      status: "settled",
      settlementRef,
      txHash,
      explorerUrl: txHash ? getExplorerTxUrl(mandate.message.chainId, txHash) : null,
      verifiedOnChain,
      coordinatorReference: `hsp-sandbox-${mandate.id}`,
      settledAt: new Date().toISOString(),
      rawDetails: {
        note: "EIP-712 payer signature cryptographically verified in local HSP sandbox mode. Configure HSP_MODE=live with HSP Coordinator credentials for live gateway settlement.",
        chainCheck
      }
    };
  }
}
