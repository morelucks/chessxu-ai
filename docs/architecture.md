# ProofPay AI Architecture

ProofPay AI separates **task discovery & verification** from **payment authorization & on-chain settlement** so autonomous AI agents cannot disburse funds for unverified or over-budget deliverables.

## Top-Level Project Structure

| Directory | Responsibility |
| --- | --- |
| `frontend/` | Standalone React + Vite + Tailwind CSS + `wagmi`/`viem` dashboard implementing the 7-step lifecycle, wallet signing, receipt inspector, and audit timeline. Ready to deploy directly to Vercel, Netlify, or Cloudflare Pages (`Root Directory = frontend`). |
| `backend/` | Standalone TypeScript Express API, SQLite audit store (`better-sqlite3`), task orchestrator, on-chain receipt attester (`viem`), plus internal domain modules: `src/shared/` (types, Zod schemas, hashing, spending policy), `src/agents/` (buyer, competing providers, deterministic + LLM verifier), and `src/hsp/` (EIP-712 mandates & HSP Coordinator adapter). Ready to deploy directly to Render or Railway (`Root Directory = backend`). |
| `contracts/` | Foundry Solidity workspace containing `TaskReceiptRegistry.sol`, unit + fuzz tests, and the HSK Chain deployment script. |

## Security & Trust Boundaries

1. **Zero Private Keys in Agent Prompts**: Neither the buyer, providers, verifier, nor LLM client ever receives a user signing key.
2. **Policy Gate Before Mandate Preparation**: `prepareUnsignedMandate` refuses to construct an EIP-712 mandate unless `verification.passed === true`, `quote <= maxBudget`, `asset` and `chainId` match policy, recipient is valid and non-self, and expiry is bounded.
3. **Cryptographic Signature Verification**: Before settling, `HspCoordinatorClient` recomputes the EIP-712 digest and verifies `ecrecover` against `mandate.message.payer` and `expiry`.
4. **Separation of Payer & Attester Keys**: The user signs the EIP-712 payment mandate once via their wallet. A separate backend attester key (`ATTESTER_PRIVATE_KEY`, authorized via `setAttester`) pays gas to record receipts on `TaskReceiptRegistry.sol`.
5. **Replay & Duplicate Protection**: Enforced at three layers — random 128-bit EIP-712 `nonce` + `expiry`, SQLite `UNIQUE` constraints on `idempotency_key` and `mandate_hash`, and on-chain `ReceiptAlreadyExists` / `MandateAlreadyRecorded` guards in `TaskReceiptRegistry.sol`.

## HSP Modes

- **`HSP_MODE=live`**: Submits signed EIP-712 mandates to `HSP_COORDINATOR_URL/v1/mandates/settle` with `Authorization: Bearer $HSP_API_KEY` and `Idempotency-Key`, then independently checks returned transaction hashes via HSK Chain RPC (`viem`).
- **`HSP_MODE=sandbox`**: Default for local testing without HSP Coordinator credentials. Still executes full EIP-712 cryptographic signature verification and spending policy enforcement, while transparently tagging settlements as `mode: "sandbox"`.
