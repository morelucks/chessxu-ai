import { keccak256, sha256, stringToBytes } from "viem";
import type { Hex } from "./types.js";

/**
 * Produces deterministic JSON with object keys sorted lexicographically so
 * identical payloads always produce identical cryptographic hashes.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalizeJson(v)}`).join(",")}}`;
}

export function computeKeccak256Hash(value: unknown): Hex {
  const payload = typeof value === "string" ? value : canonicalizeJson(value);
  return keccak256(stringToBytes(payload));
}

export function computeSha256Hash(value: unknown): Hex {
  const payload = typeof value === "string" ? value : canonicalizeJson(value);
  return sha256(stringToBytes(payload));
}

export function deriveTaskIdBytes32(taskId: string): Hex {
  return keccak256(stringToBytes(`proofpay:task:${taskId}`));
}

export function deriveArtifactHash(artifact: unknown): Hex {
  return computeKeccak256Hash({ kind: "proofpay:artifact:v1", artifact });
}

export function deriveEvidenceHash(evidence: unknown): Hex {
  return computeKeccak256Hash({ kind: "proofpay:evidence:v1", evidence });
}

export function deriveIdempotencyKey(taskId: string, submissionId: string, recipient: Hex): Hex {
  return keccak256(
    stringToBytes(`proofpay:mandate:${taskId}:${submissionId}:${recipient.toLowerCase()}`)
  );
}

