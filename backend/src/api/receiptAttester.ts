import crypto from "node:crypto";
import { createPublicClient, createWalletClient, defineChain, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  getChainConfig,
  getExplorerTxUrl,
  type Hex,
  type OnChainReceiptRecord,
  type PreparedMandate,
  type ProviderSubmission,
  type SettlementResult,
  type TaskRecord,
  type VerificationResult
} from "../shared/index.js";

export const TASK_RECEIPT_REGISTRY_ABI = parseAbi([
  "function attestReceipt(bytes32 taskId, bytes32 artifactHash, bytes32 evidenceHash, bytes32 mandateHash, bytes32 settlementRef, address payer, address provider, address asset, uint256 amount) external",
  "function hasReceipt(bytes32 taskId) external view returns (bool)",
  "function totalReceipts() external view returns (uint256)",
  "function getTaskIdByMandate(bytes32 mandateHash) external view returns (bytes32)",
  "function getReceipt(bytes32 taskId) external view returns ((bytes32 taskId, bytes32 artifactHash, bytes32 evidenceHash, bytes32 mandateHash, bytes32 settlementRef, address payer, address provider, address asset, uint256 amount, address attester, uint64 recordedAt, bool exists))"
]);

export interface ReceiptAttesterConfig {
  rpcUrl: string;
  chainId: number;
  registryAddress?: Hex;
  attesterPrivateKey?: Hex;
}

export interface AttestReceiptInput {
  task: TaskRecord;
  submission: ProviderSubmission;
  verification: VerificationResult;
  mandate: PreparedMandate;
  settlement: SettlementResult;
}

export class TaskReceiptAttester {
  private readonly config: ReceiptAttesterConfig;

  constructor(config: ReceiptAttesterConfig) {
    this.config = config;
  }

  get isConfigured(): boolean {
    return Boolean(this.config.registryAddress && this.config.attesterPrivateKey);
  }

  get registryAddress(): Hex | undefined {
    return this.config.registryAddress;
  }

  private buildViemChain(chainId: number) {
    const meta = getChainConfig(chainId);
    return defineChain({
      id: meta.chainId,
      name: meta.name,
      nativeCurrency: meta.nativeCurrency,
      rpcUrls: {
        default: { http: [this.config.rpcUrl || meta.rpcUrl] }
      }
    });
  }

  async attestOnChain(input: AttestReceiptInput): Promise<OnChainReceiptRecord> {
    if (!this.config.registryAddress || !this.config.attesterPrivateKey) {
      throw new Error(
        "On-chain attestation requires TASK_RECEIPT_REGISTRY_ADDRESS and ATTESTER_PRIVATE_KEY."
      );
    }

    const { task, submission, verification, mandate, settlement } = input;
    const chain = this.buildViemChain(this.config.chainId);
    const transport = http(this.config.rpcUrl || getChainConfig(this.config.chainId).rpcUrl);
    const account = privateKeyToAccount(this.config.attesterPrivateKey);

    const publicClient = createPublicClient({ chain, transport });
    const walletClient = createWalletClient({ account, chain, transport });

    const txHash = await walletClient.writeContract({
      address: this.config.registryAddress,
      abi: TASK_RECEIPT_REGISTRY_ABI,
      functionName: "attestReceipt",
      args: [
        task.taskIdBytes32,
        submission.artifactHash,
        verification.evidenceHash,
        mandate.mandateHash,
        settlement.settlementRef,
        mandate.message.payer,
        mandate.message.recipient,
        mandate.message.asset,
        BigInt(mandate.message.amount)
      ]
    });

    const txReceipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (txReceipt.status !== "success") {
      throw new Error(`TaskReceiptRegistry.attestReceipt reverted in tx ${txHash}`);
    }

    return {
      id: `rcpt_${crypto.randomUUID().slice(0, 12)}`,
      taskId: task.id,
      taskIdBytes32: task.taskIdBytes32,
      registryAddress: this.config.registryAddress,
      chainId: this.config.chainId,
      txHash,
      blockNumber: Number(txReceipt.blockNumber),
      attesterAddress: account.address,
      artifactHash: submission.artifactHash,
      evidenceHash: verification.evidenceHash,
      mandateHash: mandate.mandateHash,
      settlementRef: settlement.settlementRef,
      explorerUrl: getExplorerTxUrl(this.config.chainId, txHash),
      attestedAt: new Date().toISOString()
    };
  }

  async readOnChainReceipt(taskIdBytes32: Hex) {
    if (!this.config.registryAddress) {
      return { configured: false as const, exists: false as const };
    }

    const chain = this.buildViemChain(this.config.chainId);
    const transport = http(this.config.rpcUrl || getChainConfig(this.config.chainId).rpcUrl);
    const publicClient = createPublicClient({ chain, transport });

    const exists = await publicClient.readContract({
      address: this.config.registryAddress,
      abi: TASK_RECEIPT_REGISTRY_ABI,
      functionName: "hasReceipt",
      args: [taskIdBytes32]
    });

    if (!exists) {
      return { configured: true as const, exists: false as const };
    }

    const onChain = await publicClient.readContract({
      address: this.config.registryAddress,
      abi: TASK_RECEIPT_REGISTRY_ABI,
      functionName: "getReceipt",
      args: [taskIdBytes32]
    });

    return {
      configured: true as const,
      exists: true as const,
      receipt: {
        taskId: onChain.taskId,
        artifactHash: onChain.artifactHash,
        evidenceHash: onChain.evidenceHash,
        mandateHash: onChain.mandateHash,
        settlementRef: onChain.settlementRef,
        payer: onChain.payer,
        provider: onChain.provider,
        asset: onChain.asset,
        amount: onChain.amount.toString(),
        attester: onChain.attester,
        recordedAt: Number(onChain.recordedAt)
      }
    };
  }
}
