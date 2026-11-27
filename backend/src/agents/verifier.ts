import crypto from "node:crypto";
import { Chess } from "chess.js";
import {
  chessTacticsSolutionSchema,
  competitorPriceReportSchema,
  deriveEvidenceHash,
  type ChessTacticsSolution,
  type CompetitorPriceProduct,
  type CompetitorPriceReport,
  type ProviderSubmission,
  type TaskRecord,
  type VerificationCheck,
  type VerificationResult
} from "../shared/index.js";
import { callLlmJson, type LlmConfig } from "./llm.js";

export interface VerifySubmissionInput {
  task: TaskRecord;
  submission: ProviderSubmission;
  llmConfig?: LlmConfig;
}

function isValidHttpUrl(value: unknown): boolean {
  if (typeof value !== "string" || value.trim().length === 0) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function buildChessChecks(task: TaskRecord, submission: ProviderSubmission): VerificationCheck[] {
  const checks: VerificationCheck[] = [];
  const chessCriteria = task.chessCriteria;

  // 1. Schema check
  const schemaResult = chessTacticsSolutionSchema.safeParse(submission.artifact);
  checks.push({
    id: "valid_chess_schema",
    label: "Valid structured chess solution JSON",
    passed: schemaResult.success,
    deterministic: true,
    reason: schemaResult.success
      ? "Deliverable matches the ChessTacticsSolution schema (startFen, movesSan, resultingFen, pgn, explanation)."
      : `Schema validation failed: ${schemaResult.error.issues
          .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
          .join("; ")}`
  });

  const solution: Partial<ChessTacticsSolution> =
    typeof submission.artifact === "object" && submission.artifact !== null
      ? (submission.artifact as Partial<ChessTacticsSolution>)
      : {};

  const targetFen = chessCriteria?.fen ?? solution.startFen ?? "";

  // 2. Start FEN validity and match
  let game: Chess | null = null;
  let fenValid = false;
  let fenReason = "";
  try {
    if (!targetFen) {
      fenReason = "Task is missing a valid starting FEN position.";
    } else if (chessCriteria && solution.startFen !== chessCriteria.fen) {
      fenReason = "Submitted startFen does not match the commissioned task FEN.";
    } else {
      game = new Chess(targetFen);
      fenValid = true;
      fenReason = "Starting FEN is valid and matches the commissioned board position.";
    }
  } catch (err) {
    fenReason = `Invalid starting FEN: ${err instanceof Error ? err.message : "parse error"}`;
  }

  checks.push({
    id: "valid_start_fen",
    label: "Valid starting FEN matching task specification",
    passed: fenValid,
    deterministic: true,
    reason: fenReason
  });

  // 3. Deterministic move legality replay via chess.js
  const moves = Array.isArray(solution.movesSan) ? solution.movesSan : [];
  let allMovesLegal = false;
  let moveReason = "";
  if (!game || moves.length === 0) {
    moveReason = !game
      ? "Skipped move replay because starting FEN failed validation."
      : "No SAN moves were provided.";
  } else {
    let illegalDetail: string | null = null;
    for (let ply = 0; ply < moves.length; ply++) {
      const san = moves[ply];
      try {
        const applied = game.move(san);
        if (!applied) {
          illegalDetail = `Illegal move "${san}" at ply ${ply + 1}.`;
          break;
        }
      } catch {
        illegalDetail = `Illegal move "${san}" at ply ${ply + 1} (rejected by FIDE chess rules engine).`;
        break;
      }
    }

    if (illegalDetail) {
      moveReason = illegalDetail;
    } else {
      allMovesLegal = true;
      moveReason = `All ${moves.length} move(s) (${moves.join(" ")}) verified 100% legal by chess.js.`;
    }
  }

  checks.push({
    id: "all_moves_legal",
    label: "All proposed moves verified legal by chess rules engine",
    passed: allMovesLegal,
    deterministic: true,
    reason: moveReason
  });

  // 4. Resulting FEN integrity check
  const resultingFenMatches = Boolean(allMovesLegal && game && solution.resultingFen === game.fen());
  checks.push({
    id: "resulting_fen_matches",
    label: "Resulting board FEN matches deterministic replay",
    passed: resultingFenMatches,
    deterministic: true,
    reason: resultingFenMatches
      ? "Reported resultingFen matches exact post-replay board state."
      : allMovesLegal && game
        ? `Resulting FEN mismatch (expected ${game.fen()}).`
        : "Cannot verify resulting board state because move sequence failed legal replay."
  });

  // 5. Tactical goal & ply budget check
  const goal = chessCriteria?.goal ?? "checkmate";
  const maxPlies = chessCriteria?.maxPlies ?? 3;
  const withinPlyBudget = moves.length > 0 && moves.length <= maxPlies;
  const goalMet =
    allMovesLegal &&
    game !== null &&
    withinPlyBudget &&
    (goal === "checkmate" ? game.isCheckmate() : true);

  checks.push({
    id: "tactical_goal_achieved",
    label:
      goal === "checkmate"
        ? `Ends in verified checkmate within ${maxPlies} ply(s)`
        : `Valid tactical line within ${maxPlies} ply(s)`,
    passed: goalMet,
    deterministic: true,
    reason: !allMovesLegal || !game
      ? "Tactical goal not achieved because move replay failed."
      : !withinPlyBudget
        ? `Line uses ${moves.length} plies, exceeding max allowed ${maxPlies} plies.`
        : goal === "checkmate" && !game.isCheckmate()
          ? `Final position is NOT checkmate (inCheck=${game.inCheck()}, isGameOver=${game.isGameOver()}).`
          : goal === "checkmate"
            ? `Deterministic engine confirmed CHECKMATE in ${moves.length} ply(s) (${moves.join(" ")}).`
            : `Verified legal tactical line of ${moves.length} ply(s).`
  });

  // 6. Explanation check
  if (chessCriteria?.requireExplanation ?? true) {
    const ok = typeof solution.explanation === "string" && solution.explanation.trim().length >= 20;
    checks.push({
      id: "explanation_present",
      label: "Substantive tactical explanation included",
      passed: ok,
      deterministic: true,
      reason: ok
        ? `Explanation present (${solution.explanation!.trim().length} characters).`
        : "Missing or too-short tactical explanation (minimum 20 characters)."
    });
  }

  return checks;
}

function buildPriceReportChecks(task: TaskRecord, submission: ProviderSubmission): VerificationCheck[] {
  const checks: VerificationCheck[] = [];

  // 1. Schema & JSON structure validation
  const schemaResult = competitorPriceReportSchema.safeParse(submission.artifact);
  checks.push({
    id: "valid_json_structure",
    label: "Valid structured JSON deliverable",
    passed: schemaResult.success,
    deterministic: true,
    reason: schemaResult.success
      ? "Deliverable matches the CompetitorPriceReport JSON schema."
      : `Schema validation failed: ${schemaResult.error.issues
          .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
          .join("; ")}`
  });

  const report: Partial<CompetitorPriceReport> =
    typeof submission.artifact === "object" && submission.artifact !== null
      ? (submission.artifact as Partial<CompetitorPriceReport>)
      : {};
  const products: CompetitorPriceProduct[] = Array.isArray(report.products) ? report.products : [];

  // 2. JSON summary check
  if (task.criteria.requireJsonSummary) {
    const summaryValid = typeof report.summary === "string" && report.summary.trim().length >= 20;
    checks.push({
      id: "json_summary_present",
      label: "Substantive JSON summary included",
      passed: summaryValid,
      deterministic: true,
      reason: summaryValid
        ? `Summary present (${report.summary!.trim().length} characters).`
        : "Missing or too-short JSON summary field (minimum 20 characters required)."
    });
  }

  // 3. Minimum product count
  const meetsMinProducts = products.length >= task.criteria.minProducts;
  checks.push({
    id: "min_product_count",
    label: `At least ${task.criteria.minProducts} products reported`,
    passed: meetsMinProducts,
    deterministic: true,
    reason: meetsMinProducts
      ? `Report includes ${products.length} products (minimum required: ${task.criteria.minProducts}).`
      : `Only ${products.length} products found; required at least ${task.criteria.minProducts}.`
  });

  // 4. Required fields check
  const missingFieldEntries: string[] = [];
  for (let idx = 0; idx < products.length; idx++) {
    const item = products[idx] as unknown as Record<string, unknown>;
    for (const field of task.criteria.requiredFields) {
      const value = item?.[field];
      const empty =
        value === undefined ||
        value === null ||
        (typeof value === "string" && value.trim().length === 0);
      if (empty) {
        missingFieldEntries.push(`product[${idx}].${field}`);
      }
    }
  }
  const fieldsOk = products.length > 0 && missingFieldEntries.length === 0;
  checks.push({
    id: "required_fields_complete",
    label: "All required product fields populated",
    passed: fieldsOk,
    deterministic: true,
    reason: fieldsOk
      ? `All ${products.length} products include required fields (${task.criteria.requiredFields.join(", ")}).`
      : products.length === 0
        ? "Cannot verify required fields because product list is empty."
        : `Missing required field values: ${missingFieldEntries.slice(0, 6).join(", ")}${
            missingFieldEntries.length > 6 ? ` (+${missingFieldEntries.length - 6} more)` : ""
          }.`
  });

  // 5. Source references validation
  if (task.criteria.requireSources) {
    const missingSources = products
      .map((p, idx) => ({ idx, name: p?.name ?? `item-${idx}`, valid: isValidHttpUrl(p?.sourceUrl) }))
      .filter((entry) => !entry.valid);

    const sourcesOk = products.length > 0 && missingSources.length === 0;
    checks.push({
      id: "source_references_valid",
      label: "Verifiable HTTP(S) source references for every product",
      passed: sourcesOk,
      deterministic: true,
      reason: sourcesOk
        ? `All ${products.length} products include valid HTTP(S) source URLs.`
        : products.length === 0
          ? "No products present to check source URLs."
          : `Missing or invalid source references on ${missingSources.length}/${products.length} products (${missingSources
              .slice(0, 4)
              .map((m) => m.name)
              .join(", ")}).`
    });
  }

  // 6. Duplicate & price sanity check
  const seenKeys = new Set<string>();
  let duplicates = 0;
  let invalidPrices = 0;
  for (const product of products) {
    const key = `${String(product?.vendor ?? "").toLowerCase()}::${String(product?.name ?? "").toLowerCase()}`;
    if (seenKeys.has(key)) duplicates += 1;
    seenKeys.add(key);
    if (typeof product?.price !== "number" || !Number.isFinite(product.price) || product.price <= 0) {
      invalidPrices += 1;
    }
  }
  const sanityOk = products.length > 0 && duplicates === 0 && invalidPrices === 0;
  checks.push({
    id: "price_sanity_and_uniqueness",
    label: "Unique product listings with positive numeric prices",
    passed: sanityOk,
    deterministic: true,
    reason: sanityOk
      ? "All product listings are unique with valid positive pricing."
      : `Sanity check failed (duplicates: ${duplicates}, invalid prices: ${invalidPrices}).`
  });

  return checks;
}

export async function verifySubmission(input: VerifySubmissionInput): Promise<VerificationResult> {
  const { task, submission, llmConfig } = input;
  const checks =
    task.taskType === "chess_tactics"
      ? buildChessChecks(task, submission)
      : buildPriceReportChecks(task, submission);

  const deterministicPassed = checks.every((c) => c.passed);

  // Optional LLM-assisted review (probabilistic second-layer check)
  let llmReview: VerificationResult["llmReview"] = {
    used: false,
    verdict: "skipped",
    reasoning: deterministicPassed
      ? "LLM_API_KEY not configured; accepted strictly on deterministic verification checks."
      : "Skipped LLM review because deterministic verification checks already failed."
  };

  let llmApproved = true;
  if (deterministicPassed && llmConfig?.apiKey) {
    const llmResponse = await callLlmJson<{ verdict: "approve" | "flag"; reasoning: string }>(
      llmConfig,
      [
        {
          role: "system",
          content:
            'You are ChessXU AI Verifier. Review whether the JSON deliverable coherently satisfies the task prompt. Reply strictly as JSON: {"verdict":"approve"|"flag","reasoning":"concise explanation"}.'
        },
        {
          role: "user",
          content: JSON.stringify({
            taskType: task.taskType,
            taskPrompt: task.prompt,
            criteria: task.taskType === "chess_tactics" ? task.chessCriteria : task.criteria,
            deliverable: submission.artifact
          })
        }
      ]
    );

    if (llmResponse.ok) {
      llmApproved = llmResponse.data.verdict === "approve";
      llmReview = {
        used: true,
        model: llmResponse.model,
        verdict: llmResponse.data.verdict,
        reasoning: llmResponse.data.reasoning
      };
      checks.push({
        id: "llm_semantic_review",
        label: "LLM semantic relevance review",
        passed: llmApproved,
        deterministic: false,
        reason: llmResponse.data.reasoning
      });
    } else {
      llmReview = {
        used: false,
        verdict: "skipped",
        reasoning: `LLM review unavailable (${llmResponse.reason}); relied on deterministic checks.`
      };
    }
  }

  const passedCount = checks.filter((c) => c.passed).length;
  const score = checks.length === 0 ? 0 : Math.round((passedCount / checks.length) * 100);
  const passed = deterministicPassed && llmApproved;
  const failedChecks = checks.filter((c) => !c.passed);

  const summary = passed
    ? `Passed ${passedCount}/${checks.length} checks (${score}/100). Deliverable satisfies all acceptance criteria and is eligible for spending policy check.`
    : `Rejected (${passedCount}/${checks.length} checks passed): ${failedChecks
        .map((c) => c.reason)
        .join(" | ")}`;

  const verifiedAt = new Date().toISOString();
  const evidenceHash = deriveEvidenceHash({
    taskId: task.id,
    taskType: task.taskType,
    submissionId: submission.id,
    artifactHash: submission.artifactHash,
    passed,
    score,
    checks,
    llmReview
  });

  return {
    id: `ver_${crypto.randomUUID().slice(0, 12)}`,
    taskId: task.id,
    submissionId: submission.id,
    providerId: submission.providerId,
    passed,
    score,
    summary,
    checks,
    llmReview,
    evidenceHash,
    verifiedAt
  };
}
