import { formatUnits, isAddress, parseUnits } from "viem";
import type { Hex } from "./types.js";

export interface SpendingPolicyConfig {
  maxBudget: string;
  allowedAssetAddress: Hex;
  allowedAssetSymbol: string;
  assetDecimals: number;
  allowedChainId: number;
  payerAddress: Hex;
  allowedCounterparties?: Hex[];
  maxExpirySeconds?: number;
}

export interface SpendingPolicyInput {
  amountHuman: string;
  assetAddress: Hex;
  assetSymbol: string;
  chainId: number;
  recipient: Hex;
  expiryUnixSeconds: number;
  verificationPassed: boolean;
  nowUnixSeconds?: number;
}

export interface PolicyViolation {
  code:
    | "VERIFICATION_NOT_PASSED"
    | "INVALID_AMOUNT"
    | "BUDGET_EXCEEDED"
    | "UNSUPPORTED_CHAIN"
    | "UNSUPPORTED_ASSET"
    | "INVALID_RECIPIENT"
    | "SELF_PAYMENT_BLOCKED"
    | "COUNTERPARTY_NOT_ALLOWED"
    | "INVALID_EXPIRY";
  message: string;
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  violations: PolicyViolation[];
  amountBaseUnits: bigint;
  maxBudgetBaseUnits: bigint;
}

export function evaluateSpendingPolicy(
  policy: SpendingPolicyConfig,
  input: SpendingPolicyInput
): PolicyEvaluationResult {
  const violations: PolicyViolation[] = [];
  const now = input.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
  const maxExpiryWindow = policy.maxExpirySeconds ?? 3600; // default 1 hour max mandate lifetime

  const maxBudgetBaseUnits = parseUnits(policy.maxBudget, policy.assetDecimals);
  let amountBaseUnits = 0n;

  if (!input.verificationPassed) {
    violations.push({
      code: "VERIFICATION_NOT_PASSED",
      message: "Payment cannot be authorized before task verification passes."
    });
  }

  try {
    amountBaseUnits = parseUnits(input.amountHuman, policy.assetDecimals);
    if (amountBaseUnits <= 0n) {
      violations.push({
        code: "INVALID_AMOUNT",
        message: "Payment amount must be greater than zero."
      });
    }
  } catch {
    violations.push({
      code: "INVALID_AMOUNT",
      message: `Amount '${input.amountHuman}' is not valid for ${policy.assetDecimals} decimals.`
    });
  }

  if (amountBaseUnits > maxBudgetBaseUnits) {
    violations.push({
      code: "BUDGET_EXCEEDED",
      message: `Requested amount ${input.amountHuman} ${input.assetSymbol} exceeds maximum budget ${policy.maxBudget} ${policy.allowedAssetSymbol}.`
    });
  }

  if (input.chainId !== policy.allowedChainId) {
    violations.push({
      code: "UNSUPPORTED_CHAIN",
      message: `Requested chain ID ${input.chainId} does not match policy chain ID ${policy.allowedChainId}.`
    });
  }

  if (
    input.assetAddress.toLowerCase() !== policy.allowedAssetAddress.toLowerCase() ||
    input.assetSymbol.toUpperCase() !== policy.allowedAssetSymbol.toUpperCase()
  ) {
    violations.push({
      code: "UNSUPPORTED_ASSET",
      message: `Asset ${input.assetSymbol} (${input.assetAddress}) is not permitted by spending policy.`
    });
  }

  if (!isAddress(input.recipient)) {
    violations.push({
      code: "INVALID_RECIPIENT",
      message: "Provider recipient address is not a valid EVM address."
    });
  } else {
    if (input.recipient.toLowerCase() === policy.payerAddress.toLowerCase()) {
      violations.push({
        code: "SELF_PAYMENT_BLOCKED",
        message: "Payer and provider recipient addresses cannot be identical."
      });
    }

    if (policy.allowedCounterparties && policy.allowedCounterparties.length > 0) {
      const permitted = policy.allowedCounterparties.some(
        (addr) => addr.toLowerCase() === input.recipient.toLowerCase()
      );
      if (!permitted) {
        violations.push({
          code: "COUNTERPARTY_NOT_ALLOWED",
          message: `Counterparty ${input.recipient} is not on the approved allowlist.`
        });
      }
    }
  }

  if (input.expiryUnixSeconds <= now) {
    violations.push({
      code: "INVALID_EXPIRY",
      message: "Mandate expiry timestamp must be in the future."
    });
  } else if (input.expiryUnixSeconds > now + maxExpiryWindow) {
    violations.push({
      code: "INVALID_EXPIRY",
      message: `Mandate expiry exceeds maximum allowed window of ${maxExpiryWindow} seconds.`
    });
  }

  return {
    allowed: violations.length === 0,
    violations,
    amountBaseUnits,
    maxBudgetBaseUnits
  };
}

export function formatTokenAmount(baseUnits: bigint, decimals: number): string {
  return formatUnits(baseUnits, decimals);
}
