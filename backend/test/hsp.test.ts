import { describe, expect, it, vi } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import {
  deriveArtifactHash,
  deriveEvidenceHash,
  deriveTaskIdBytes32,
  type ProviderQuote,
  type ProviderSubmission,
  type TaskRecord,
  type VerificationResult
} from "../src/shared/index.js";
import {
  HspCoordinatorClient,
  buildTypedDataForViem,
  prepareUnsignedMandate,
  verifyMandateSignature
} from "../src/hsp/index.js";

// Standard Anvil well-known test accounts (NEVER used with real funds)
const PAYER_ACCOUNT = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
);
const OTHER_ACCOUNT = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
);

function buildFixtures() {
  const task: TaskRecord = {
    id: "task_hsp_001",
    taskIdBytes32: deriveTaskIdBytes32("task_hsp_001"),
    taskType: "price_report",
    title: "Competitor Price Report",
    prompt: "Generate a competitor price report with 5+ products and source URLs.",
    maxBudget: "1.00",
    assetSymbol: "USDC",
    assetAddress: "0x0000000000000000000000000000000000000001",
    assetDecimals: 6,
    chainId: 133,
    payerAddress: PAYER_ACCOUNT.address,
    criteria: {
      minProducts: 5,
      requireSources: true,
      requireJsonSummary: true,
      requiredFields: ["name", "vendor", "price", "currency", "sourceUrl"]
    },
    status: "verified",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const quote: ProviderQuote = {
    id: "quo_beta_1",
    taskId: task.id,
    providerId: "provider-beta",
    providerName: "BetaVerify Research",
    providerAddress: OTHER_ACCOUNT.address,
    price: "0.60",
    estimatedSeconds: 8,
    pitch: "Verified pricing report",
    status: "completed",
    createdAt: new Date().toISOString()
  };

  const submission: ProviderSubmission = {
    id: "sub_beta_1",
    taskId: task.id,
    quoteId: quote.id,
    providerId: quote.providerId,
    providerName: quote.providerName,
    providerAddress: quote.providerAddress,
    artifact: { summary: "Verified pricing summary", products: [] },
    artifactHash: deriveArtifactHash({ summary: "Verified pricing summary" }),
    artifactSha256: "0x1111111111111111111111111111111111111111111111111111111111111111",
    submittedAt: new Date().toISOString()
  };

  const verification: VerificationResult = {
    id: "ver_beta_1",
    taskId: task.id,
    submissionId: submission.id,
    providerId: quote.providerId,
    passed: true,
    score: 100,
    summary: "All checks passed",
    checks: [],
    evidenceHash: deriveEvidenceHash({ passed: true }),
    verifiedAt: new Date().toISOString()
  };

  return { task, quote, submission, verification };
}

describe("backend/hsp", () => {
  it("prepares an unsigned EIP-712 mandate and verifies a real payer wallet signature", async () => {
    const { task, quote, submission, verification } = buildFixtures();
    const now = 1_764_200_000;

    const mandate = prepareUnsignedMandate({
      task,
      quote,
      submission,
      verification,
      mode: "sandbox",
      nowUnixSeconds: now
    });

    expect(mandate.mandateHash).toMatch(/^0x[a-f0-9]{64}$/);
    expect(mandate.message.amount).toBe("600000");

    const signature = await PAYER_ACCOUNT.signTypedData(buildTypedDataForViem(mandate.typedData));
    const check = await verifyMandateSignature(mandate, signature, now + 30);
    expect(check.valid).toBe(true);
    expect(check.recoveredSigner?.toLowerCase()).toBe(PAYER_ACCOUNT.address.toLowerCase());

    // Wrong signer must be rejected
    const wrongSig = await OTHER_ACCOUNT.signTypedData(buildTypedDataForViem(mandate.typedData));
    const badCheck = await verifyMandateSignature(mandate, wrongSig, now + 30);
    expect(badCheck.valid).toBe(false);

    // Expired mandate must be rejected
    const expiredCheck = await verifyMandateSignature(mandate, signature, now + 10_000);
    expect(expiredCheck.valid).toBe(false);
    expect(expiredCheck.error).toContain("expired");
  });

  it("refuses to prepare a mandate if verification failed or budget is exceeded", () => {
    const { task, quote, submission, verification } = buildFixtures();
    expect(() =>
      prepareUnsignedMandate({
        task,
        quote,
        submission,
        verification: { ...verification, passed: false },
        mode: "sandbox"
      })
    ).toThrow("VERIFICATION_NOT_PASSED");

    expect(() =>
      prepareUnsignedMandate({
        task,
        quote: { ...quote, price: "2.50" },
        submission,
        verification,
        mode: "sandbox"
      })
    ).toThrow("BUDGET_EXCEEDED");
  });

  it("settles verified mandates idempotently in sandbox mode and supports live coordinator API", async () => {
    const { task, quote, submission, verification } = buildFixtures();
    const now = 1_764_200_000;
    const mandate = prepareUnsignedMandate({
      task,
      quote,
      submission,
      verification,
      mode: "sandbox",
      nowUnixSeconds: now
    });
    const signature = await PAYER_ACCOUNT.signTypedData(buildTypedDataForViem(mandate.typedData));

    const sandboxClient = new HspCoordinatorClient({ mode: "sandbox", chainId: 133 });
    const first = await sandboxClient.submitSignedMandate(mandate, signature, {
      nowUnixSeconds: now + 10
    });
    expect(first.status).toBe("settled");
    expect(first.mode).toBe("sandbox");

    // Re-submission with existing settlement returns idempotently
    const second = await sandboxClient.submitSignedMandate(mandate, signature, {
      existingSettlement: first,
      nowUnixSeconds: now + 20
    });
    expect(second.id).toBe(first.id);

    // Live coordinator HTTP flow with mocked fetch
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          status: "settled",
          settlementRef: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          coordinatorReference: "hsp-live-ref-42"
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const liveClient = new HspCoordinatorClient({
      mode: "live",
      coordinatorUrl: "https://coordinator.example.test",
      apiKey: "test-api-key",
      chainId: 133,
      fetchImpl: mockFetch
    });

    const liveSettlement = await liveClient.submitSignedMandate(mandate, signature, {
      nowUnixSeconds: now + 15
    });
    expect(liveSettlement.mode).toBe("live");
    expect(liveSettlement.status).toBe("settled");
    expect(liveSettlement.coordinatorReference).toBe("hsp-live-ref-42");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
