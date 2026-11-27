import crypto from "node:crypto";
import type {
  AuditEvent,
  ChessTacticsCriteria,
  Hex,
  HspMandateMessage,
  HspTypedData,
  OnChainReceiptRecord,
  PreparedMandate,
  ProviderQuote,
  ProviderSubmission,
  SettlementResult,
  TaskCriteria,
  TaskDetailResponse,
  TaskRecord,
  TaskStatus,
  TaskType,
  VerificationCheck,
  VerificationResult
} from "../shared/index.js";
import type { SqliteDatabase } from "./db.js";

interface TaskRow {
  id: string;
  task_id_bytes32: string;
  task_type: string;
  title: string;
  prompt: string;
  max_budget: string;
  asset_symbol: string;
  asset_address: string;
  asset_decimals: number;
  chain_id: number;
  payer_address: string;
  criteria_json: string;
  chess_criteria_json: string | null;
  status: string;
  selected_provider_id: string | null;
  selected_quote_id: string | null;
  created_at: string;
  updated_at: string;
}

export class ProofPayRepository {
  constructor(private readonly db: SqliteDatabase) {}

  private mapTask(row: TaskRow): TaskRecord {
    return {
      id: row.id,
      taskIdBytes32: row.task_id_bytes32 as Hex,
      taskType: (row.task_type as TaskType) || "price_report",
      title: row.title,
      prompt: row.prompt,
      maxBudget: row.max_budget,
      assetSymbol: row.asset_symbol,
      assetAddress: row.asset_address as Hex,
      assetDecimals: row.asset_decimals,
      chainId: row.chain_id,
      payerAddress: row.payer_address as Hex,
      criteria: JSON.parse(row.criteria_json) as TaskCriteria,
      chessCriteria: row.chess_criteria_json
        ? (JSON.parse(row.chess_criteria_json) as ChessTacticsCriteria)
        : undefined,
      status: row.status as TaskStatus,
      selectedProviderId: row.selected_provider_id ?? undefined,
      selectedQuoteId: row.selected_quote_id ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  createTask(task: TaskRecord): void {
    this.db
      .prepare(
        `INSERT INTO tasks (
          id, task_id_bytes32, task_type, title, prompt, max_budget, asset_symbol, asset_address,
          asset_decimals, chain_id, payer_address, criteria_json, chess_criteria_json, status,
          selected_provider_id, selected_quote_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        task.id,
        task.taskIdBytes32,
        task.taskType,
        task.title,
        task.prompt,
        task.maxBudget,
        task.assetSymbol,
        task.assetAddress,
        task.assetDecimals,
        task.chainId,
        task.payerAddress,
        JSON.stringify(task.criteria),
        task.chessCriteria ? JSON.stringify(task.chessCriteria) : null,
        task.status,
        task.selectedProviderId ?? null,
        task.selectedQuoteId ?? null,
        task.createdAt,
        task.updatedAt
      );
  }

  updateTaskStatus(
    taskId: string,
    status: TaskStatus,
    selection?: { providerId?: string; quoteId?: string }
  ): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE tasks
         SET status = ?,
             selected_provider_id = COALESCE(?, selected_provider_id),
             selected_quote_id = COALESCE(?, selected_quote_id),
             updated_at = ?
         WHERE id = ?`
      )
      .run(status, selection?.providerId ?? null, selection?.quoteId ?? null, now, taskId);
  }

  getTask(taskId: string): TaskRecord | undefined {
    const row = this.db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) as
      | TaskRow
      | undefined;
    return row ? this.mapTask(row) : undefined;
  }

  listTasks(): TaskRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM tasks ORDER BY created_at DESC LIMIT 50")
      .all() as TaskRow[];
    return rows.map((row) => this.mapTask(row));
  }

  saveQuote(quote: ProviderQuote): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO quotes (
          id, task_id, provider_id, provider_name, provider_address,
          price, estimated_seconds, pitch, status, rejection_reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        quote.id,
        quote.taskId,
        quote.providerId,
        quote.providerName,
        quote.providerAddress,
        quote.price,
        quote.estimatedSeconds,
        quote.pitch,
        quote.status,
        quote.rejectionReason ?? null,
        quote.createdAt
      );
  }

  saveSubmission(submission: ProviderSubmission): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO submissions (
          id, task_id, quote_id, provider_id, provider_name, provider_address,
          artifact_json, artifact_hash, artifact_sha256, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        submission.id,
        submission.taskId,
        submission.quoteId,
        submission.providerId,
        submission.providerName,
        submission.providerAddress,
        JSON.stringify(submission.artifact),
        submission.artifactHash,
        submission.artifactSha256,
        submission.submittedAt
      );
  }

  saveVerification(verification: VerificationResult): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO verifications (
          id, task_id, submission_id, provider_id, passed, score, summary,
          checks_json, llm_review_json, evidence_hash, verified_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        verification.id,
        verification.taskId,
        verification.submissionId,
        verification.providerId,
        verification.passed ? 1 : 0,
        verification.score,
        verification.summary,
        JSON.stringify(verification.checks),
        verification.llmReview ? JSON.stringify(verification.llmReview) : null,
        verification.evidenceHash,
        verification.verifiedAt
      );
  }

  saveMandate(mandate: PreparedMandate): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO mandates (
          id, task_id, quote_id, submission_id, verification_id, idempotency_key,
          mandate_hash, mode, asset_symbol, asset_decimals, human_amount,
          message_json, typed_data_json, status, signature, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        mandate.id,
        mandate.taskId,
        mandate.quoteId,
        mandate.submissionId,
        mandate.verificationId,
        mandate.idempotencyKey,
        mandate.mandateHash,
        mandate.mode,
        mandate.assetSymbol,
        mandate.assetDecimals,
        mandate.humanAmount,
        JSON.stringify(mandate.message),
        JSON.stringify(mandate.typedData),
        mandate.status,
        mandate.signature ?? null,
        mandate.createdAt
      );
  }

  updateMandateStatus(
    mandateId: string,
    status: PreparedMandate["status"],
    signature?: Hex
  ): void {
    this.db
      .prepare(
        `UPDATE mandates
         SET status = ?, signature = COALESCE(?, signature)
         WHERE id = ?`
      )
      .run(status, signature ?? null, mandateId);
  }

  saveSettlement(settlement: SettlementResult): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO settlements (
          id, task_id, mandate_id, mandate_hash, mode, status, settlement_ref,
          tx_hash, explorer_url, verified_on_chain, coordinator_reference,
          settled_at, raw_details_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        settlement.id,
        settlement.taskId,
        settlement.mandateId,
        settlement.mandateHash,
        settlement.mode,
        settlement.status,
        settlement.settlementRef,
        settlement.txHash ?? null,
        settlement.explorerUrl ?? null,
        settlement.verifiedOnChain ? 1 : 0,
        settlement.coordinatorReference,
        settlement.settledAt,
        settlement.rawDetails ? JSON.stringify(settlement.rawDetails) : null
      );
  }

  saveReceipt(receipt: OnChainReceiptRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO receipts (
          id, task_id, task_id_bytes32, registry_address, chain_id, tx_hash,
          block_number, attester_address, artifact_hash, evidence_hash,
          mandate_hash, settlement_ref, explorer_url, attested_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        receipt.id,
        receipt.taskId,
        receipt.taskIdBytes32,
        receipt.registryAddress,
        receipt.chainId,
        receipt.txHash,
        receipt.blockNumber,
        receipt.attesterAddress,
        receipt.artifactHash,
        receipt.evidenceHash,
        receipt.mandateHash,
        receipt.settlementRef,
        receipt.explorerUrl ?? null,
        receipt.attestedAt
      );
  }

  appendAuditEvent(
    taskId: string,
    type: string,
    actor: string,
    summary: string,
    metadata?: Record<string, unknown>
  ): AuditEvent {
    const event: AuditEvent = {
      id: `evt_${crypto.randomUUID().slice(0, 12)}`,
      taskId,
      type,
      actor,
      summary,
      metadata,
      createdAt: new Date().toISOString()
    };
    this.db
      .prepare(
        `INSERT INTO audit_events (id, task_id, type, actor, summary, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        event.id,
        event.taskId,
        event.type,
        event.actor,
        event.summary,
        metadata ? JSON.stringify(metadata) : null,
        event.createdAt
      );
    return event;
  }

  getTaskDetail(taskId: string): TaskDetailResponse | undefined {
    const task = this.getTask(taskId);
    if (!task) return undefined;

    const quoteRows = this.db
      .prepare("SELECT * FROM quotes WHERE task_id = ? ORDER BY created_at ASC")
      .all(taskId) as Array<Record<string, unknown>>;

    const quotes: ProviderQuote[] = quoteRows.map((r) => ({
      id: r.id as string,
      taskId: r.task_id as string,
      providerId: r.provider_id as string,
      providerName: r.provider_name as string,
      providerAddress: r.provider_address as Hex,
      price: r.price as string,
      estimatedSeconds: r.estimated_seconds as number,
      pitch: r.pitch as string,
      status: r.status as ProviderQuote["status"],
      rejectionReason: (r.rejection_reason as string | null) ?? undefined,
      createdAt: r.created_at as string
    }));

    const subRows = this.db
      .prepare("SELECT * FROM submissions WHERE task_id = ? ORDER BY submitted_at ASC")
      .all(taskId) as Array<Record<string, unknown>>;

    const submissions: ProviderSubmission[] = subRows.map((r) => ({
      id: r.id as string,
      taskId: r.task_id as string,
      quoteId: r.quote_id as string,
      providerId: r.provider_id as string,
      providerName: r.provider_name as string,
      providerAddress: r.provider_address as Hex,
      artifact: JSON.parse(r.artifact_json as string),
      artifactHash: r.artifact_hash as Hex,
      artifactSha256: r.artifact_sha256 as Hex,
      submittedAt: r.submitted_at as string
    }));

    const verRows = this.db
      .prepare("SELECT * FROM verifications WHERE task_id = ? ORDER BY verified_at ASC")
      .all(taskId) as Array<Record<string, unknown>>;

    const verifications: VerificationResult[] = verRows.map((r) => ({
      id: r.id as string,
      taskId: r.task_id as string,
      submissionId: r.submission_id as string,
      providerId: r.provider_id as string,
      passed: Boolean(r.passed),
      score: r.score as number,
      summary: r.summary as string,
      checks: JSON.parse(r.checks_json as string) as VerificationCheck[],
      llmReview: r.llm_review_json
        ? (JSON.parse(r.llm_review_json as string) as VerificationResult["llmReview"])
        : undefined,
      evidenceHash: r.evidence_hash as Hex,
      verifiedAt: r.verified_at as string
    }));

    const mandateRow = this.db
      .prepare("SELECT * FROM mandates WHERE task_id = ?")
      .get(taskId) as Record<string, unknown> | undefined;

    const mandate: PreparedMandate | undefined = mandateRow
      ? {
          id: mandateRow.id as string,
          taskId: mandateRow.task_id as string,
          quoteId: mandateRow.quote_id as string,
          submissionId: mandateRow.submission_id as string,
          verificationId: mandateRow.verification_id as string,
          idempotencyKey: mandateRow.idempotency_key as Hex,
          mandateHash: mandateRow.mandate_hash as Hex,
          mode: mandateRow.mode as "live" | "sandbox",
          assetSymbol: mandateRow.asset_symbol as string,
          assetDecimals: mandateRow.asset_decimals as number,
          humanAmount: mandateRow.human_amount as string,
          message: JSON.parse(mandateRow.message_json as string) as HspMandateMessage,
          typedData: JSON.parse(mandateRow.typed_data_json as string) as HspTypedData,
          status: mandateRow.status as PreparedMandate["status"],
          signature: (mandateRow.signature as Hex | null) ?? undefined,
          createdAt: mandateRow.created_at as string
        }
      : undefined;

    const settlementRow = this.db
      .prepare("SELECT * FROM settlements WHERE task_id = ?")
      .get(taskId) as Record<string, unknown> | undefined;

    const settlement: SettlementResult | undefined = settlementRow
      ? {
          id: settlementRow.id as string,
          taskId: settlementRow.task_id as string,
          mandateId: settlementRow.mandate_id as string,
          mandateHash: settlementRow.mandate_hash as Hex,
          mode: settlementRow.mode as "live" | "sandbox",
          status: settlementRow.status as SettlementResult["status"],
          settlementRef: settlementRow.settlement_ref as Hex,
          txHash: (settlementRow.tx_hash as Hex | null) ?? undefined,
          explorerUrl: (settlementRow.explorer_url as string | null) ?? null,
          verifiedOnChain: Boolean(settlementRow.verified_on_chain),
          coordinatorReference: settlementRow.coordinator_reference as string,
          settledAt: settlementRow.settled_at as string,
          rawDetails: settlementRow.raw_details_json
            ? (JSON.parse(settlementRow.raw_details_json as string) as Record<string, unknown>)
            : undefined
        }
      : undefined;

    const receiptRow = this.db
      .prepare("SELECT * FROM receipts WHERE task_id = ?")
      .get(taskId) as Record<string, unknown> | undefined;

    const receipt: OnChainReceiptRecord | undefined = receiptRow
      ? {
          id: receiptRow.id as string,
          taskId: receiptRow.task_id as string,
          taskIdBytes32: receiptRow.task_id_bytes32 as Hex,
          registryAddress: receiptRow.registry_address as Hex,
          chainId: receiptRow.chain_id as number,
          txHash: receiptRow.tx_hash as Hex,
          blockNumber: receiptRow.block_number as number,
          attesterAddress: receiptRow.attester_address as Hex,
          artifactHash: receiptRow.artifact_hash as Hex,
          evidenceHash: receiptRow.evidence_hash as Hex,
          mandateHash: receiptRow.mandate_hash as Hex,
          settlementRef: receiptRow.settlement_ref as Hex,
          explorerUrl: (receiptRow.explorer_url as string | null) ?? null,
          attestedAt: receiptRow.attested_at as string
        }
      : undefined;

    const auditRows = this.db
      .prepare("SELECT * FROM audit_events WHERE task_id = ? ORDER BY rowid ASC")
      .all(taskId) as Array<Record<string, unknown>>;

    const auditTrail: AuditEvent[] = auditRows.map((r) => ({
      id: r.id as string,
      taskId: r.task_id as string,
      type: r.type as string,
      actor: r.actor as string,
      summary: r.summary as string,
      metadata: r.metadata_json
        ? (JSON.parse(r.metadata_json as string) as Record<string, unknown>)
        : undefined,
      createdAt: r.created_at as string
    }));

    return {
      task,
      quotes,
      submissions,
      verifications,
      mandate,
      settlement,
      receipt,
      auditTrail
    };
  }
}

