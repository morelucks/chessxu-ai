import crypto from "node:crypto";
import { hashTypedData, recoverTypedDataAddress, verifyTypedData } from "viem";
import {
  deriveIdempotencyKey,
  evaluateSpendingPolicy,
  type Hex,
  type HspTypedData,
  type PreparedMandate,
  type ProviderQuote,
  type ProviderSubmission,
  type TaskRecord,
  type VerificationResult
} from "../shared/index.js";

export const DEFAULT_HSP_VERIFYING_CONTRACT: Hex = "0x0000000000000000000000000000000000000177";

export const HSP_MANDATE_TYPES = {
  PaymentMandate: [
    { name: "taskId", type: "bytes32" },
    { name: "payer", type: "address" },
    { name: "recipient", type: "address" },
    { name: "asset", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "expiry", type: "uint256" },
    { name: "artifactHash", type: "bytes32" },
    { name: "evidenceHash", type: "bytes32" }
  ]
} as const;

export interface PrepareMandateInput {
  task: TaskRecord;
  quote: ProviderQuote;
  submission: ProviderSubmission;
  verification: VerificationResult;
  mode: "live" | "sandbox";
  verifyingContract?: Hex;
  expirySeconds?: number;
  nowUnixSeconds?: number;
  allowedCounterparties?: Hex[];
}

export function buildTypedDataForViem(typedData: HspTypedData) {
  return {
    domain: typedData.domain,
    types: HSP_MANDATE_TYPES,
    primaryType: "PaymentMandate" as const,
    message: {
      taskId: typedData.message.taskId,
      payer: typedData.message.payer,
      recipient: typedData.message.recipient,
      asset: typedData.message.asset,
      amount: BigInt(typedData.message.amount),
      nonce: BigInt(typedData.message.nonce),
      expiry: BigInt(typedData.message.expiry),
      artifactHash: typedData.message.artifactHash,
      evidenceHash: typedData.message.evidenceHash
    }
  };
}

export function computeMandateEip712Hash(typedData: HspTypedData): Hex {
  return hashTypedData(buildTypedDataForViem(typedData));
}

/**
 * Prepares an unsigned EIP-712 HSP payment mandate after enforcing spending policy
 * guardrails. Private keys are never requested or handled by this function.
 */
export function prepareUnsignedMandate(input: PrepareMandateInput): PreparedMandate {
  const { task, quote, submission, verification, mode } = input;
  const now = input.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
  const expiry = now + (input.expirySeconds ?? 900);

  const policyEvaluation = evaluateSpendingPolicy(
    {
      maxBudget: task.maxBudget,
      allowedAssetAddress: task.assetAddress,
      allowedAssetSymbol: task.assetSymbol,
      assetDecimals: task.assetDecimals,
      allowedChainId: task.chainId,
      payerAddress: task.payerAddress,
      allowedCounterparties: input.allowedCounterparties
    },
    {
      amountHuman: quote.price,
      assetAddress: task.assetAddress,
      assetSymbol: task.assetSymbol,
      chainId: task.chainId,
      recipient: quote.providerAddress,
      expiryUnixSeconds: expiry,
      verificationPassed: verification.passed,
      nowUnixSeconds: now
    }
  );

  if (!policyEvaluation.allowed) {
    const reasons = policyEvaluation.violations.map((v) => `[${v.code}] ${v.message}`).join("; ");
    throw new Error(`Spending policy blocked mandate preparation: ${reasons}`);
  }

  const nonce = BigInt(`0x${crypto.randomBytes(16).toString("hex")}`).toString();
  const verifyingContract = input.verifyingContract ?? DEFAULT_HSP_VERIFYING_CONTRACT;
  const amount = policyEvaluation.amountBaseUnits.toString();

  const typedData: HspTypedData = {
    domain: {
      name: "HashKey Settlement Platform Mandate",
      version: "1",
      chainId: task.chainId,
      verifyingContract
    },
    types: HSP_MANDATE_TYPES,
    primaryType: "PaymentMandate",
    message: {
      taskId: task.taskIdBytes32,
      payer: task.payerAddress,
      recipient: quote.providerAddress,
      asset: task.assetAddress,
      amount,
      nonce,
      expiry: String(expiry),
      artifactHash: submission.artifactHash,
      evidenceHash: verification.evidenceHash
    }
  };

  const mandateHash = computeMandateEip712Hash(typedData);
  const mandateId = `man_${crypto.randomUUID().slice(0, 12)}`;
  const idempotencyKey = deriveIdempotencyKey(task.id, submission.id, quote.providerAddress);

  return {
    id: mandateId,
    taskId: task.id,
    quoteId: quote.id,
    submissionId: submission.id,
    verificationId: verification.id,
    idempotencyKey,
    mandateHash,
    mode,
    assetSymbol: task.assetSymbol,
    assetDecimals: task.assetDecimals,
    humanAmount: quote.price,
    message: {
      mandateId,
      taskId: task.taskIdBytes32,
      payer: task.payerAddress,
      recipient: quote.providerAddress,
      asset: task.assetAddress,
      amount,
      chainId: task.chainId,
      nonce,
      expiry,
      artifactHash: submission.artifactHash,
      evidenceHash: verification.evidenceHash
    },
    typedData,
    status: "prepared",
    createdAt: new Date(now * 1000).toISOString()
  };
}

export interface SignatureVerificationOutcome {
  valid: boolean;
  recoveredSigner?: Hex;
  error?: string;
}

export async function verifyMandateSignature(
  mandate: PreparedMandate,
  signature: Hex,
  nowUnixSeconds: number = Math.floor(Date.now() / 1000)
): Promise<SignatureVerificationOutcome> {
  if (nowUnixSeconds > mandate.message.expiry) {
    return {
      valid: false,
      error: `Mandate expired at ${new Date(mandate.message.expiry * 1000).toISOString()}.`
    };
  }

  const expectedHash = computeMandateEip712Hash(mandate.typedData);
  if (expectedHash.toLowerCase() !== mandate.mandateHash.toLowerCase()) {
    return {
      valid: false,
      error: "Mandate EIP-712 digest mismatch; payload integrity check failed."
    };
  }

  const viemTypedData = buildTypedDataForViem(mandate.typedData);

  try {
    const recoveredSigner = await recoverTypedDataAddress({
      ...viemTypedData,
      signature
    });

    const valid = await verifyTypedData({
      ...viemTypedData,
      address: mandate.message.payer,
      signature
    });

    if (!valid) {
      return {
        valid: false,
        recoveredSigner,
        error: `Signature signer ${recoveredSigner} does not match authorized payer ${mandate.message.payer}.`
      };
    }

    return { valid: true, recoveredSigner };
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : "Invalid EIP-712 signature."
    };
  }
}
