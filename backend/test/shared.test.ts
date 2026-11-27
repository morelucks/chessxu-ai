import { describe, expect, it } from "vitest";
import {
  HSK_MAINNET,
  HSK_TESTNET,
  canonicalizeJson,
  computeKeccak256Hash,
  computeSha256Hash,
  createTaskInputSchema,
  deriveArtifactHash,
  deriveIdempotencyKey,
  deriveTaskIdBytes32,
  evaluateSpendingPolicy,
  getChainConfig,
  getExplorerTxUrl
} from "../src/shared/index.js";

const PAYER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" as const;
const PROVIDER = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as const;
const ASSET = "0x0000000000000000000000000000000000000001" as const;

describe("backend/shared", () => {
  it("resolves HSK Mainnet and Testnet chain metadata and explorer links", () => {
    expect(getChainConfig(177).name).toBe(HSK_MAINNET.name);
    expect(getChainConfig(133).rpcUrl).toBe(HSK_TESTNET.rpcUrl);
    expect(getExplorerTxUrl(177, "0xabc")).toBe("https://hsk.blockscout.com/tx/0xabc");
    expect(getExplorerTxUrl(31337, "0xabc")).toBeNull();
    expect(() => getChainConfig(999999)).toThrow("Unsupported chain ID");
  });

  it("canonicalizes JSON deterministically regardless of key order", () => {
    const a = { b: 2, a: { y: true, x: 1 } };
    const b = { a: { x: 1, y: true }, b: 2 };
    expect(canonicalizeJson(a)).toBe(canonicalizeJson(b));
    expect(computeKeccak256Hash(a)).toBe(computeKeccak256Hash(b));
    expect(computeSha256Hash(a)).toBe(computeSha256Hash(b));
    expect(deriveArtifactHash(a)).toMatch(/^0x[a-f0-9]{64}$/);
    expect(deriveTaskIdBytes32("task-1")).not.toBe(deriveTaskIdBytes32("task-2"));
    expect(deriveIdempotencyKey("t1", "s1", PROVIDER)).toMatch(/^0x[a-f0-9]{64}$/);
  });

  it("validates task creation inputs with Zod", () => {
    const parsed = createTaskInputSchema.parse({
      prompt: "Generate a competitor price report with at least 5 products and source URLs.",
      maxBudget: "1.00",
      chainId: 133,
      payerAddress: PAYER
    });
    expect(parsed.criteria.minProducts).toBe(5);
    expect(parsed.assetSymbol).toBe("USDC");
  });

  it("permits a compliant spending request within budget after verification", () => {
    const now = 1_764_200_000;
    const result = evaluateSpendingPolicy(
      {
        maxBudget: "1.00",
        allowedAssetAddress: ASSET,
        allowedAssetSymbol: "USDC",
        assetDecimals: 6,
        allowedChainId: 133,
        payerAddress: PAYER
      },
      {
        amountHuman: "0.60",
        assetAddress: ASSET,
        assetSymbol: "USDC",
        chainId: 133,
        recipient: PROVIDER,
        expiryUnixSeconds: now + 900,
        verificationPassed: true,
        nowUnixSeconds: now
      }
    );

    expect(result.allowed).toBe(true);
    expect(result.violations).toHaveLength(0);
    expect(result.amountBaseUnits).toBe(600_000n);
    expect(result.maxBudgetBaseUnits).toBe(1_000_000n);
  });

  it("blocks over-budget, unverified, wrong-chain, and self-payment requests", () => {
    const now = 1_764_200_000;
    const result = evaluateSpendingPolicy(
      {
        maxBudget: "1.00",
        allowedAssetAddress: ASSET,
        allowedAssetSymbol: "USDC",
        assetDecimals: 6,
        allowedChainId: 133,
        payerAddress: PAYER,
        allowedCounterparties: [PROVIDER]
      },
      {
        amountHuman: "1.50",
        assetAddress: "0x0000000000000000000000000000000000000002",
        assetSymbol: "USDT",
        chainId: 177,
        recipient: PAYER,
        expiryUnixSeconds: now - 10,
        verificationPassed: false,
        nowUnixSeconds: now
      }
    );

    expect(result.allowed).toBe(false);
    const codes = result.violations.map((v) => v.code);
    expect(codes).toContain("VERIFICATION_NOT_PASSED");
    expect(codes).toContain("BUDGET_EXCEEDED");
    expect(codes).toContain("UNSUPPORTED_CHAIN");
    expect(codes).toContain("UNSUPPORTED_ASSET");
    expect(codes).toContain("SELF_PAYMENT_BLOCKED");
    expect(codes).toContain("COUNTERPARTY_NOT_ALLOWED");
    expect(codes).toContain("INVALID_EXPIRY");
  });
});
