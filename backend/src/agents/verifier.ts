import crypto from "node:crypto";
import {
  competitorPriceReportSchema,
  deriveEvidenceHash,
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

export async function verifySubmission(input: VerifySubmissionInput): Promise<VerificationResult> {
  const { task, submission, llmConfig } = input;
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

  const deterministicPassed = checks.every((c) => c.passed);

  // Optional LLM-assisted review (probabilistic second-layer check)
  let llmReview: VerificationResult["llmReview"] = {
    used: false,
    verdict: "skipped",
    reasoning: deterministicPassed
      ? "LLM_API_KEY not configured; accepted on deterministic schema and evidence checks."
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
            'You are ProofPay Verifier. Review whether the JSON deliverable coherently satisfies the task prompt. Reply strictly as JSON: {"verdict":"approve"|"flag","reasoning":"concise explanation"}.'
        },
        {
          role: "user",
          content: JSON.stringify({
            taskPrompt: task.prompt,
            criteria: task.criteria,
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
