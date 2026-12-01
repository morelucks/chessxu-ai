import { parseUnits } from "viem";
import type {
  ProviderQuote,
  ProviderSubmission,
  TaskRecord,
  VerificationResult
} from "../shared/index.js";
import type { LlmConfig } from "./llm.js";
import { createDefaultProviders, type ProviderAgent } from "./providers.js";
import { verifySubmission } from "./verifier.js";

export interface NegotiationLogEntry {
  type: string;
  actor: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

export interface NegotiationOutcome {
  quotes: ProviderQuote[];
  submissions: ProviderSubmission[];
  verifications: VerificationResult[];
  acceptedQuote?: ProviderQuote;
  acceptedSubmission?: ProviderSubmission;
  acceptedVerification?: VerificationResult;
  logs: NegotiationLogEntry[];
}

export class BuyerAgent {
  private readonly providers: ProviderAgent[];

  constructor(providers: ProviderAgent[] = createDefaultProviders()) {
    this.providers = providers;
  }

  async runTaskNegotiation(
    task: TaskRecord,
    llmConfig?: LlmConfig
  ): Promise<NegotiationOutcome> {
    const logs: NegotiationLogEntry[] = [];
    const maxBudgetUnits = parseUnits(task.maxBudget, task.assetDecimals);

    const quotes: ProviderQuote[] = this.providers.map((provider) => {
      const quote = provider.createQuote(task);
      const quoteUnits = parseUnits(quote.price, task.assetDecimals);
      if (quoteUnits > maxBudgetUnits) {
        quote.status = "rejected_budget";
        quote.rejectionReason = `Quoted price ${quote.price} ${task.assetSymbol} exceeds maximum budget ${task.maxBudget} ${task.assetSymbol}.`;
        logs.push({
          type: "QUOTE_REJECTED_BUDGET",
          actor: "buyer-agent",
          summary: `Rejected ${quote.providerName} offer (${quote.price} ${task.assetSymbol}) for exceeding max budget (${task.maxBudget} ${task.assetSymbol}).`,
          metadata: { quoteId: quote.id, providerId: quote.providerId, price: quote.price }
        });
      } else {
        logs.push({
          type: "QUOTE_RECEIVED",
          actor: quote.providerId,
          summary: `${quote.providerName} submitted quote of ${quote.price} ${task.assetSymbol} (within budget ${task.maxBudget} ${task.assetSymbol}).`,
          metadata: { quoteId: quote.id, providerId: quote.providerId, price: quote.price }
        });
      }
      return quote;
    });

    const eligibleQuotes = quotes
      .filter((q) => q.status === "offered")
      .sort((a, b) => {
        const aUnits = parseUnits(a.price, task.assetDecimals);
        const bUnits = parseUnits(b.price, task.assetDecimals);
        return aUnits < bUnits ? -1 : aUnits > bUnits ? 1 : 0;
      });

    const submissions: ProviderSubmission[] = [];
    const verifications: VerificationResult[] = [];
    let acceptedQuote: ProviderQuote | undefined;
    let acceptedSubmission: ProviderSubmission | undefined;
    let acceptedVerification: VerificationResult | undefined;

    for (const quote of eligibleQuotes) {
      const provider = this.providers.find((p) => p.id === quote.providerId);
      if (!provider) continue;

      quote.status = "selected";
      logs.push({
        type: "PROVIDER_SELECTED",
        actor: "buyer-agent",
        summary: `Buyer Agent commissioned ${quote.providerName} at ${quote.price} ${task.assetSymbol}.`,
        metadata: { quoteId: quote.id, providerId: quote.providerId, price: quote.price }
      });

      const submission = await provider.deliver(task, quote, llmConfig);
      submissions.push(submission);
      logs.push({
        type: "DELIVERABLE_SUBMITTED",
        actor: provider.id,
        summary: `${quote.providerName} submitted deliverable (artifactHash=${submission.artifactHash.slice(0, 14)}...).`,
        metadata: {
          submissionId: submission.id,
          artifactHash: submission.artifactHash,
          artifactSha256: submission.artifactSha256
        }
      });

      const verification = await verifySubmission({ task, submission, llmConfig });
      verifications.push(verification);

      if (verification.passed) {
        quote.status = "completed";
        acceptedQuote = quote;
        acceptedSubmission = submission;
        acceptedVerification = verification;
        logs.push({
          type: "VERIFICATION_PASSED",
          actor: "verifier-agent",
          summary: `Verifier approved ${quote.providerName} (${verification.score}/100). Buyer Agent recommends paying ${quote.price} ${task.assetSymbol}.`,
          metadata: {
            verificationId: verification.id,
            evidenceHash: verification.evidenceHash,
            score: verification.score
          }
        });
        break;
      }

      quote.status = "rejected_verification";
      quote.rejectionReason = verification.summary;
      logs.push({
        type: "VERIFICATION_REJECTED",
        actor: "verifier-agent",
        summary: `Verifier rejected ${quote.providerName}: ${verification.summary}`,
        metadata: {
          verificationId: verification.id,
          evidenceHash: verification.evidenceHash,
          failedChecks: verification.checks.filter((c) => !c.passed).map((c) => c.id)
        }
      });
    }

    if (!acceptedQuote) {
      logs.push({
        type: "NEGOTIATION_EXHAUSTED",
        actor: "buyer-agent",
        summary: "No provider satisfied both budget and verification criteria. Payment authorization blocked."
      });
    }

    return {
      quotes,
      submissions,
      verifications,
      acceptedQuote,
      acceptedSubmission,
      acceptedVerification,
      logs
    };
  }
}
