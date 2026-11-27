# ProofPay AI Architecture

ProofPay AI separates **task discovery & verification** from **payment authorization & on-chain settlement** so autonomous AI agents cannot disburse funds for unverified or over-budget deliverables.

## Monorepo Components

| Package / Directory | Responsibility |
| --- | --- |
| `contracts/src/TaskReceiptRegistry.sol` | Immutable on-chain receipt attestation registry on HSK Chain (not an escrow). Enforces unique `taskId`, unique `mandateHash`, and role-based `onlyAttester` access control. |
| `packages/shared` (`@proofpay/shared`) | Canonical deterministic JSON hashing (Keccak-256 & SHA-256), HSK Chain (177 / 133 / 31337) network configs, Zod schemas, and `evaluateSpendingPolicy` guardrails. |
| `packages/agents` (`@proofpay/agents`) | `BuyerAgent` (budget filtering + cheapest-first selection + rejection fallback), two competing providers (`AlphaFast Scraper` and `BetaVerify Research`), and `verifySubmission` deterministic + optional LLM verification engine. |
| `packages/hsp` (`@proofpay/hsp`) | Keyless EIP-712 `PaymentMandate` preparation, cryptographic signature verification (`viem`), idempotency key derivation, live HSP Coordinator HTTP client, and explicit local sandbox settlement mode. |
| `apps/api` (`@proofpay/api`) | Express REST API, SQLite persistence (`better-sqlite3`), `TaskOrchestrator` state machine, and `TaskReceiptAttester` (`viem` contract client). |
| `apps/web` (`@proofpay/web`) | React + Vite + Tailwind CSS + `wagmi`/`viem` dashboard implementing the full 7-step lifecycle and audit trail inspector. |

## Security & Trust Boundaries

1. **Zero Private Keys in Agent Prompts**: Neither the buyer, providers, verifier, nor LLM client ever receives a user signing key.
2. **Policy Gate Before Mandate Preparation**: `prepareUnsignedMandate` refuses to construct an EIP-712 mandate unless `verification.passed === true`, `quote <= maxBudget`, `asset` and `chainId` match policy, recipient is valid and non-self, and expiry is bounded.
3. **Cryptographic Signature Verification**: Before settling, `HspCoordinatorClient` recomputes the EIP-712 digest and verifies `ecrecover` against `mandate.message.payer` and `expiry`.
4. **Separation of Payer & Attester Keys**: The user signs the EIP-712 payment mandate once via their wallet. A separate backend attester key (`ATTESTER_PRIVATE_KEY`, authorized via `setAttester`) pays gas to record receipts on `TaskReceiptRegistry.sol`.
5. **Replay & Duplicate Protection**: Enforced at three layers — random 128-bit EIP-712 `nonce` + `expiry`, SQLite `UNIQUE` constraints on `idempotency_key` and `mandate_hash`, and on-chain `ReceiptAlreadyExists` / `MandateAlreadyRecorded` guards in `TaskReceiptRegistry.sol`.

## HSP Modes

- **`HSP_MODE=live`**: Submits signed EIP-712 mandates to `HSP_COORDINATOR_URL/v1/mandates/settle` with `Authorization: Bearer $HSP_API_KEY` and `Idempotency-Key`, then independently checks returned transaction hashes via HSK Chain RPC (`viem`).
- **`HSP_MODE=sandbox`**: Default for local testing without HSP Coordinator credentials. Still executes full EIP-712 cryptographic signature verification and spending policy enforcement, while transparently tagging settlements as `mode: "sandbox"`.

