import { describe, expect, it } from "vitest";
import { deriveTaskIdBytes32, type TaskRecord } from "../src/shared/index.js";
import { BuyerAgent, createAlphaFastProvider, createBetaVerifyProvider } from "../src/agents/index.js";

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  const id = "task_demo_001";
  return {
    id,
    taskIdBytes32: deriveTaskIdBytes32(id),
    taskType: "price_report",
    title: "Competitor Price Report",
    prompt: "Find a provider to generate a competitor-price report with at least 5 products, source references, and a valid JSON summary.",
    maxBudget: "1.00",
    assetSymbol: "USDC",
    assetAddress: "0x0000000000000000000000000000000000000001",
    assetDecimals: 6,
    chainId: 133,
    payerAddress: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
    criteria: {
      minProducts: 5,
      requireSources: true,
      requireJsonSummary: true,
      requiredFields: ["name", "vendor", "price", "currency", "sourceUrl"]
    },
    status: "created",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides
  };
}

describe("backend/agents", () => {
  it("rejects Provider A for missing source links and falls back to compliant Provider B", async () => {
    const buyer = new BuyerAgent([createAlphaFastProvider(), createBetaVerifyProvider()]);
    const outcome = await buyer.runTaskNegotiation(makeTask());

    expect(outcome.quotes).toHaveLength(2);
    expect(outcome.submissions).toHaveLength(2);
    expect(outcome.verifications).toHaveLength(2);

    // Provider A (0.40) tried first and rejected on missing source references
    const alphaQuote = outcome.quotes.find((q) => q.providerId === "provider-alpha")!;
    const alphaVer = outcome.verifications.find((v) => v.providerId === "provider-alpha")!;
    expect(alphaQuote.status).toBe("rejected_verification");
    expect(alphaVer.passed).toBe(false);
    expect(
      alphaVer.checks.find((c) => c.id === "source_references_valid")?.passed
    ).toBe(false);

    // Provider B (0.60) accepted with 100/100 score
    expect(outcome.acceptedQuote?.providerId).toBe("provider-beta");
    expect(outcome.acceptedQuote?.price).toBe("0.60");
    expect(outcome.acceptedVerification?.passed).toBe(true);
    expect(outcome.acceptedVerification?.score).toBe(100);
  });

  it("enforces max budget by rejecting quotes above cap upfront", async () => {
    const buyer = new BuyerAgent([createAlphaFastProvider(), createBetaVerifyProvider()]);
    const outcome = await buyer.runTaskNegotiation(makeTask({ maxBudget: "0.50" }));

    const betaQuote = outcome.quotes.find((q) => q.providerId === "provider-beta")!;
    expect(betaQuote.status).toBe("rejected_budget");
    expect(outcome.acceptedQuote).toBeUndefined();
    expect(outcome.submissions).toHaveLength(1);
    expect(outcome.verifications[0]?.passed).toBe(false);
  });

  it("allows Provider A when task does not require source references", async () => {
    const buyer = new BuyerAgent([createAlphaFastProvider(), createBetaVerifyProvider()]);
    const outcome = await buyer.runTaskNegotiation(
      makeTask({
        criteria: {
          minProducts: 5,
          requireSources: false,
          requireJsonSummary: true,
          requiredFields: ["name", "vendor", "price", "currency"]
        }
      })
    );

    expect(outcome.acceptedQuote?.providerId).toBe("provider-alpha");
    expect(outcome.acceptedQuote?.price).toBe("0.40");
    expect(outcome.submissions).toHaveLength(1);
  });
});
