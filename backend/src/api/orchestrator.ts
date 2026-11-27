import crypto from "node:crypto";
import {
  deriveTaskIdBytes32,
  type CreateTaskInput,
  type SubmitSignedMandateInput,
  type TaskDetailResponse,
  type TaskRecord
} from "../shared/index.js";
import { BuyerAgent, CURATED_CHESS_PUZZLES } from "../agents/index.js";
import { HspCoordinatorClient, prepareUnsignedMandate } from "../hsp/index.js";
import type { AppConfig } from "./config.js";
import type { ProofPayRepository } from "./repository.js";
import type { TaskReceiptAttester } from "./receiptAttester.js";

export class TaskOrchestrator {
  constructor(
    private readonly repo: ProofPayRepository,
    private readonly buyer: BuyerAgent,
    private readonly hsp: HspCoordinatorClient,
    private readonly attester: TaskReceiptAttester,
    private readonly config: AppConfig
  ) {}

  listTasks(): TaskRecord[] {
    return this.repo.listTasks();
  }

  getTaskDetail(taskId: string): TaskDetailResponse | undefined {
    return this.repo.getTaskDetail(taskId);
  }

  createTask(input: CreateTaskInput): TaskDetailResponse {
    const now = new Date().toISOString();
    const id = `task_${crypto.randomUUID().slice(0, 12)}`;
    const chessCriteria =
      input.taskType === "chess_tactics"
        ? (input.chessCriteria ?? {
            fen: CURATED_CHESS_PUZZLES[0].fen,
            goal: "checkmate" as const,
            maxPlies: CURATED_CHESS_PUZZLES[0].maxPlies,
            requireExplanation: true
          })
        : undefined;

    const task: TaskRecord = {
      id,
      taskIdBytes32: deriveTaskIdBytes32(id),
      taskType: input.taskType,
      title: input.title,
      prompt: input.prompt,
      maxBudget: input.maxBudget,
      assetSymbol: input.assetSymbol,
      assetAddress: input.assetAddress,
      assetDecimals: input.assetDecimals,
      chainId: input.chainId,
      payerAddress: input.payerAddress,
      criteria: input.criteria,
      chessCriteria,
      status: "created",
      createdAt: now,
      updatedAt: now
    };

    this.repo.createTask(task);
    this.repo.appendAuditEvent(
      task.id,
      "TASK_CREATED",
      task.payerAddress,
      `Created ${task.taskType === "chess_tactics" ? "chess tactics" : "price report"} task "${task.title}" with max budget ${task.maxBudget} ${task.assetSymbol} on chain ${task.chainId}.`,
      {
        taskType: task.taskType,
        criteria: task.taskType === "chess_tactics" ? task.chessCriteria : task.criteria,
        taskIdBytes32: task.taskIdBytes32
      }
    );

    return this.repo.getTaskDetail(task.id)!;
  }

  async runNegotiationAndVerification(taskId: string): Promise<TaskDetailResponse> {
    const existing = this.repo.getTaskDetail(taskId);
    if (!existing) {
      throw new Error(`Task '${taskId}' not found.`);
    }
    if (existing.quotes.length > 0) {
      return existing;
    }

    this.repo.updateTaskStatus(taskId, "quoting");
    const outcome = await this.buyer.runTaskNegotiation(existing.task, this.config.llmConfig);

    for (const quote of outcome.quotes) {
      this.repo.saveQuote(quote);
    }
    for (const submission of outcome.submissions) {
      this.repo.saveSubmission(submission);
    }
    for (const verification of outcome.verifications) {
      this.repo.saveVerification(verification);
    }
    for (const entry of outcome.logs) {
      this.repo.appendAuditEvent(taskId, entry.type, entry.actor, entry.summary, entry.metadata);
    }

    if (
      !outcome.acceptedQuote ||
      !outcome.acceptedSubmission ||
      !outcome.acceptedVerification
    ) {
      this.repo.updateTaskStatus(taskId, "rejected");
      return this.repo.getTaskDetail(taskId)!;
    }

    this.repo.updateTaskStatus(taskId, "verified", {
      providerId: outcome.acceptedQuote.providerId,
      quoteId: outcome.acceptedQuote.id
    });

    const refreshedTask = this.repo.getTask(taskId)!;
    const mandate = prepareUnsignedMandate({
      task: refreshedTask,
      quote: outcome.acceptedQuote,
      submission: outcome.acceptedSubmission,
      verification: outcome.acceptedVerification,
      mode: this.hsp.mode,
      verifyingContract: this.attester.registryAddress
    });

    this.repo.saveMandate(mandate);
    this.repo.updateTaskStatus(taskId, "mandate_prepared");
    this.repo.appendAuditEvent(
      taskId,
      "MANDATE_PREPARED",
      "policy-guard",
      `Spending policy passed. Prepared unsigned EIP-712 HSP mandate for ${mandate.humanAmount} ${mandate.assetSymbol} to ${outcome.acceptedQuote.providerName}. Awaiting payer wallet signature.`,
      {
        mandateId: mandate.id,
        mandateHash: mandate.mandateHash,
        idempotencyKey: mandate.idempotencyKey,
        mode: mandate.mode
      }
    );

    return this.repo.getTaskDetail(taskId)!;
  }

  async submitSignedMandateAndSettle(
    taskId: string,
    input: SubmitSignedMandateInput
  ): Promise<TaskDetailResponse> {
    const detail = this.repo.getTaskDetail(taskId);
    if (!detail) {
      throw new Error(`Task '${taskId}' not found.`);
    }
    if (!detail.mandate) {
      throw new Error("No prepared payment mandate exists for this task.");
    }
    if (detail.mandate.id !== input.mandateId) {
      throw new Error(`Mandate ID mismatch: expected '${detail.mandate.id}'.`);
    }

    // Safe idempotency if already settled or attested
    if (detail.settlement && detail.settlement.status === "settled") {
      return detail;
    }

    this.repo.updateTaskStatus(taskId, "settling");
    this.repo.updateMandateStatus(detail.mandate.id, "signed", input.signature);
    this.repo.appendAuditEvent(
      taskId,
      "MANDATE_SIGNED",
      detail.task.payerAddress,
      `Received EIP-712 payer signature for mandate ${detail.mandate.id}. Submitting to HSP (${this.hsp.mode} mode).`,
      { mandateHash: detail.mandate.mandateHash }
    );

    let settlement;
    try {
      settlement = await this.hsp.submitSignedMandate(detail.mandate, input.signature, {
        txHash: input.txHash,
        existingSettlement: detail.settlement
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Settlement submission failed";
      this.repo.updateMandateStatus(detail.mandate.id, "failed");
      this.repo.updateTaskStatus(taskId, "mandate_prepared");
      this.repo.appendAuditEvent(taskId, "HSP_SETTLEMENT_FAILED", "hsp-adapter", reason);
      throw error;
    }

    this.repo.saveSettlement(settlement);
    this.repo.updateMandateStatus(
      detail.mandate.id,
      settlement.status === "settled" ? "settled" : "failed",
      input.signature
    );

    if (settlement.status !== "settled") {
      this.repo.updateTaskStatus(taskId, settlement.status === "pending" ? "settling" : "failed");
      this.repo.appendAuditEvent(
        taskId,
        "HSP_SETTLEMENT_STATUS",
        "hsp-adapter",
        `HSP returned status '${settlement.status}' (ref=${settlement.coordinatorReference}).`
      );
      return this.repo.getTaskDetail(taskId)!;
    }

    this.repo.updateTaskStatus(taskId, "settled");
    this.repo.appendAuditEvent(
      taskId,
      "HSP_SETTLED",
      "hsp-adapter",
      `HSP settlement confirmed (${settlement.mode} mode, ref=${settlement.settlementRef.slice(0, 14)}..., onChainVerified=${settlement.verifiedOnChain}).`,
      {
        settlementId: settlement.id,
        settlementRef: settlement.settlementRef,
        txHash: settlement.txHash,
        mode: settlement.mode,
        verifiedOnChain: settlement.verifiedOnChain
      }
    );

    if (this.attester.isConfigured) {
      await this.tryAttestReceipt(taskId);
    } else {
      this.repo.appendAuditEvent(
        taskId,
        "RECEIPT_ATTESTATION_PENDING",
        "receipt-attester",
        "Settlement verified. Configure TASK_RECEIPT_REGISTRY_ADDRESS and ATTESTER_PRIVATE_KEY to record the immutable receipt on HSK Chain."
      );
    }

    return this.repo.getTaskDetail(taskId)!;
  }

  async attestTaskReceipt(taskId: string): Promise<TaskDetailResponse> {
    const detail = this.repo.getTaskDetail(taskId);
    if (!detail) {
      throw new Error(`Task '${taskId}' not found.`);
    }
    if (detail.receipt) {
      return detail;
    }
    if (!detail.settlement || detail.settlement.status !== "settled") {
      throw new Error("Task must have a confirmed HSP settlement before on-chain attestation.");
    }
    if (!this.attester.isConfigured) {
      throw new Error(
        "On-chain receipt attester is not configured. Set TASK_RECEIPT_REGISTRY_ADDRESS and ATTESTER_PRIVATE_KEY."
      );
    }

    await this.tryAttestReceipt(taskId, true);
    return this.repo.getTaskDetail(taskId)!;
  }

  async verifyOnChainReceipt(taskId: string) {
    const detail = this.repo.getTaskDetail(taskId);
    if (!detail) {
      throw new Error(`Task '${taskId}' not found.`);
    }
    return this.attester.readOnChainReceipt(detail.task.taskIdBytes32);
  }

  private async tryAttestReceipt(taskId: string, rethrow = false): Promise<void> {
    const detail = this.repo.getTaskDetail(taskId)!;
    if (detail.receipt || !detail.mandate || !detail.settlement) return;

    const submission = detail.submissions.find((s) => s.id === detail.mandate!.submissionId);
    const verification = detail.verifications.find((v) => v.id === detail.mandate!.verificationId);
    if (!submission || !verification) {
      throw new Error("Missing accepted submission or verification record for attestation.");
    }

    try {
      const receipt = await this.attester.attestOnChain({
        task: detail.task,
        submission,
        verification,
        mandate: detail.mandate,
        settlement: detail.settlement
      });
      this.repo.saveReceipt(receipt);
      this.repo.updateTaskStatus(taskId, "attested");
      this.repo.appendAuditEvent(
        taskId,
        "RECEIPT_ATTESTED_ONCHAIN",
        receipt.attesterAddress,
        `Attested task receipt on TaskReceiptRegistry (${receipt.registryAddress}) in tx ${receipt.txHash.slice(0, 14)}... (block #${receipt.blockNumber}).`,
        {
          txHash: receipt.txHash,
          blockNumber: receipt.blockNumber,
          registryAddress: receipt.registryAddress
        }
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : "On-chain attestation error";
      this.repo.appendAuditEvent(
        taskId,
        "RECEIPT_ATTESTATION_DEFERRED",
        "receipt-attester",
        `On-chain attestation deferred: ${reason}`
      );
      if (rethrow) throw error;
    }
  }
}
