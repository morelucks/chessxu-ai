# ProofPay AI

### Autonomous AI-to-AI services with verified delivery and HSP settlement

**Tagline:** *Verify the work. Authorize the spend. Settle on-chain.*

**Hackathon:** HSK Chain Seoul AI × DeFi Hackathon 2026  
**Track:** Agent Payments & A2A Settlement (HSP)  
**Network:** HSK Chain  
**Project status:** In development — features and commands below describe the intended MVP, not a claim of a completed deployment.

---

## Overview

**ProofPay AI** is a proof-of-work-driven agent payment protocol that lets one AI agent commission a task from another, check the result against an agreed specification, and pay through **HashKey Settlement Platform (HSP)** on **HSK Chain**.

The idea is simple: **a service should not be paid for merely because an agent claims it is complete.** A buyer agent defines deliverables, a provider agent submits a result, a verifier evaluates the result, and the payment flow begins only after the task satisfies the agreed checks and the payer authorizes the transaction.

ProofPay AI combines agent-to-agent (A2A) coordination, budget controls, HSP payment mandates, independent settlement verification, and an on-chain evidence registry.

> **Important:** AI verification is probabilistic and cannot guarantee that a result is correct. The MVP uses deterministic validation where possible, records why a result passed or failed, and requires explicit wallet authorization for payment. It does **not** claim that HSP itself provides escrow or automatically enforces task-quality conditions.

## The problem

Autonomous agents can research, generate code, fetch data, and call APIs. But paying other agents introduces new risks:

- **Unverified delivery:** A provider may return incomplete, fabricated, or unusable work.
- **Uncontrolled spending:** An agent may accept a quote beyond the user's budget.
- **Weak accountability:** It can be difficult to connect a payment to a specific task and delivered artifact.
- **Poor auditability:** Users need a clear record of who did what, which checks passed, and when settlement happened.
- **Payment coordination:** Agents need a standard way to construct payment requests, obtain an authorized signature, and confirm the actual on-chain outcome.

## Our solution

ProofPay AI separates **task verification** from **payment authorization and settlement**.

1. A user creates a task with a budget and acceptance criteria.
2. A **Buyer Agent** requests offers from available **Provider Agents**.
3. The Buyer Agent selects an offer that meets the user's policy.
4. The chosen Provider Agent delivers the requested work.
5. A **Verifier Agent** runs deterministic checks and, when appropriate, LLM-assisted evaluation.
6. Only a passing result proceeds to payment preparation. The payer reviews and signs the HSP mandate using an external wallet.
7. HSP handles mandate validation and settlement; ProofPay independently checks the returned settlement status and transaction evidence.
8. A minimal HSK Chain smart contract records a task identifier, artifact hash, and payment reference for later auditing.

### Architecture

```mermaid
flowchart TD
    U[User / Wallet] --> W[React Dashboard]
    W --> A[API & Task Orchestrator]
    A --> B[Buyer Agent]
    B <--> P[Provider Agent]
    P --> V[Verification Engine]
    V -->|Reject with reasons| B
    V -->|Accept| G[Policy & Spending Guard]
    G --> H[HSP Integration Layer]
    U -->|Wallet signature| H
    H --> S[HSP Coordinator / Gateway]
    S --> C[HSK Chain Settlement]
    S --> R[Receipt Validation]
    R --> T[TaskReceiptRegistry on HSK Chain]
    A --> D[(Task and Audit Database)]
    V --> D
    R --> D
```

## Core features (MVP scope)

| Feature | Purpose |
| --- | --- |
| Multi-agent task marketplace | Buyer requests quotes and provider agents accept jobs |
| Budget-aware negotiation | Rejects offers outside user-defined price limits |
| Task verification | Uses schema checks, required evidence, and optional LLM review |
| Explainable decisions | Shows why a task was accepted or rejected |
| HSP payment mandates | Prepares a mandate for an authorized wallet signature |
| Verified settlement | Checks HSP results and relevant on-chain transaction details |
| On-chain task receipts | Associates task evidence and settlement references |
| User dashboard | Shows tasks, quotes, approvals, payments, and receipts |

**Initial demo scope:** one buyer agent, two provider agents, one verifier, one supported payment asset, and one receipt-registry contract. The project will prioritize a working end-to-end flow over breadth.

## Example use case

A user asks:

> “Find a provider to generate a competitor-price report. My maximum budget is 1 unit of the supported payment token. Pay only after the report includes at least five products, source references, and a valid JSON summary.”

**Illustrative flow (not a completed transaction):**

1. Provider A bids `0.40` but submits a report missing source references.
2. The verifier rejects A's result and explains the missing evidence.
3. Provider B bids `0.60` and submits a valid report that meets the checks.
4. The Buyer Agent recommends payment of `0.60`, within the user's budget.
5. The wallet signs the HSP payment mandate after user approval.
6. HSP settles the payment; the application validates settlement status and records a receipt.
7. The dashboard displays the evidence hash, payment reference, and HSK Chain explorer link.

This proves the difference between **an agent that can send money** and **an agent system that can justify why a payment should be sent**.

## HSP integration

ProofPay AI is designed specifically for the **Agent Payments & A2A Settlement** track.

The intended integration follows the HSP developer documentation:

- Build a payment mandate containing the required payer, recipient, asset, amount, chain, and applicable requirements.
- Prepare an **unsigned** mandate and settlement operation through the HSP SDK / tools.
- Have an authorized wallet sign the required message or transaction. Do not allow the LLM to access private keys.
- Submit the signed data through the supported HSP Coordinator/Gateway flow.
- Confirm the result using HSP verification / settlement responses and chain evidence; handle pending, failed, and duplicate results safely.
- Store the mandate hash or payment reference alongside the delivered-task evidence.

The implementation will use HSP's documented APIs and message formats rather than inventing custom settlement endpoints. The official guide documents `@hsp/sdk`, HSP MCP tools, EIP-712 mandates, and a keyless prepare → wallet sign → submit workflow.

**Documentation:** https://hsp-hackathon.hashkeymerchant.com/docs  
**HSP open-source SDK:** https://github.com/project-hsp/hsp

## Smart contract: `TaskReceiptRegistry.sol`

The on-chain component is an auditable receipt registry, **not an escrow contract**.

### Intended responsibilities

- Register a unique task identifier.
- Commit a hash of the delivered artifact and acceptance evidence.
- Associate the task with a mandate hash / settlement reference.
- Emit events for task recording and settlement attestation.
- Prevent accidental duplicate receipt registration.
- Apply access control to receipt attestation.

The registry must **not** treat a self-reported payment as cryptographic proof of settlement. The backend should verify the HSP result first, and the contract's record should be described as an attestation unless on-chain verification is implemented.

## Tech stack

| Layer | Technology |
| --- | --- |
| Blockchain | HSK Chain (EVM-compatible) |
| Contracts & tests | Solidity, Foundry |
| Agent orchestration | TypeScript, LLM tool-calling |
| Backend API | Node.js, Express |
| Frontend | React, Vite, Tailwind CSS |
| Wallets | viem / wagmi and an HSP-compatible signing wallet |
| Payments | HSP SDK / Coordinator integration |
| Database | PostgreSQL (or SQLite for a local MVP) |
| Evidence hashing | Keccak-256 or SHA-256, consistently defined per record |

## Proposed repository layout

```text
proofpay-ai/
├── apps/
│   ├── web/                 # React dashboard
│   └── api/                 # Express API and task orchestration
├── packages/
│   ├── agents/              # Buyer, provider and verifier agents
│   ├── hsp/                 # HSP payment adapter and verification
│   └── shared/              # Types, schemas and policy rules
├── contracts/
│   ├── src/
│   │   └── TaskReceiptRegistry.sol
│   ├── test/
│   └── script/
├── docs/                    # Screenshots, architecture, demo notes
├── .env.example
└── README.md
```

> This is a proposed structure; directories and package scripts will be added as implementation progresses.

## Getting started (planned development workflow)

### Prerequisites

- Node.js 20+ and npm
- Foundry (`forge` and `cast`)
- An LLM API key or locally hosted model
- HSP Coordinator access / required API credentials
- A wallet configured for HSK Chain
- Test HSK for development and HSK for mainnet deployment gas

### Install

After the monorepo is scaffolded:

```bash
npm install
cp .env.example .env
```

Populate the environment values, then run the scripts once implemented:

```bash
npm run dev
```

### Planned environment variables

```dotenv
# Application
PORT=4000
DATABASE_URL=postgresql://user:password@localhost:5432/proofpay

# AI model (provider-specific)
LLM_API_KEY=replace_me

# HSK Chain
HSK_RPC_URL=https://testnet.hsk.xyz
HSK_CHAIN_ID=133

# HSP - use the exact values supplied by the HSP documentation/account
HSP_COORDINATOR_URL=replace_me
HSP_API_KEY=replace_me

# Filled after contract deployment
TASK_RECEIPT_REGISTRY_ADDRESS=
```

These are **proposed application configuration names**, not a claim that HSP requires environment variables with these exact names. Never commit `.env`, signing keys, wallet recovery phrases, or API tokens.

### Build and test contracts

Once contract files exist:

```bash
cd contracts
forge build
forge test -vvv
```

The deployment script and verification commands will be documented after the registry is implemented.

## HSK Chain network configuration

| Network | Chain ID | RPC endpoint | Explorer |
| --- | ---: | --- | --- |
| HSK Mainnet | `177` | `https://mainnet.hsk.xyz` | `https://hsk.blockscout.com` |
| HSK Testnet | `133` | `https://testnet.hsk.xyz` | `https://testnet-explorer.hskchain.net` |

Source: [HSK Chain network information](https://docs.hskchain.net/docs/Build-on-HashKey-Chain/network-info).

**Hackathon requirement:** A smart contract must be deployed on **HSK Chain mainnet** for demo-selection eligibility. A testnet-only deployment does not satisfy the requirement.

**Mainnet registry address:** `TBD — update after deployment`  
**Mainnet deployment transaction:** `TBD — update after deployment`  
**Live demo:** `TBD — update when hosted`  
**Demo video:** `TBD — update before submission`

## Safety and trust model

- **Human authorization:** Payment requires a wallet signature; AI agents do not directly possess user signing secrets.
- **Spending controls:** Enforce budget, allowed asset, counterparty, chain, amount, and deadline before preparing payment.
- **Verification limits:** Prefer deterministic checks; flag ambiguous results for manual review.
- **Idempotency:** Associate each task with a unique payment or mandate identifier to avoid accidental duplicate settlement.
- **HSP result verification:** Never mark a task paid solely because the frontend received a success message.
- **Replay and expiry protection:** Follow HSP mandate nonce, expiry, and signature requirements.
- **No fake on-chain guarantees:** The receipt registry does not independently guarantee the quality of off-chain work or perform escrow.
- **Safe demonstrations:** Use testnet during development and minimal-value payments on mainnet after reviewing gas costs and payment terms.

## Demo walkthrough

The judges should be able to see the complete journey in a short live presentation:

1. **Create task** — user enters requirements and a maximum budget.
2. **Watch agents negotiate** — two providers submit different offers.
3. **See a failed verification** — one submission is rejected with an explanation.
4. **Approve the successful result** — buyer verifies a compliant deliverable.
5. **Sign and pay via HSP** — display prepared mandate, user signature, and settlement result.
6. **Verify on-chain** — open the explorer transaction and the task receipt registry entry.
7. **Inspect audit trail** — display quoted price, evidence hash, verification reasoning, and final status.

## Hackathon compliance checklist

- [ ] Original work built or rebuilt during the event
- [ ] HSP integration demonstrated in a real payment flow
- [ ] Smart contract deployed on **HSK Chain mainnet**
- [ ] Mainnet contract address and deployment transaction documented
- [ ] End-to-end demo tested
- [ ] Source code and setup instructions published
- [ ] Demo video and submission materials prepared
- [ ] Registration and submission completed before **December 3, 2026 at 13:00 KST** (05:00 WAT)

## Roadmap

**Phase 1 — Hackathon MVP:** Buyer/provider negotiation, bounded budget, task verifier, HSP settlement, on-chain receipt, live demo.

**Phase 2 — Reliability:** Provider registry, reputation scoring, dispute handling, robust queues, replay-safe retries, monitoring, stronger evidence policies.

**Phase 3 — Open agent economy:** Multiple service categories, agent discovery, developer APIs, reusable verification templates, and configurable enterprise spending policies.

## Why ProofPay AI?

Most autonomous payment demos answer: **“Can an agent send money?”**

ProofPay AI asks a more important question: **“Can an agent explain, verify, and prove why the money was sent?”**

By connecting task outcomes, payment mandates, wallet authorization, HSP settlement, and on-chain evidence, ProofPay AI makes autonomous agent commerce more transparent and accountable.

## Resources

- [HSP Developer Guide](https://hsp-hackathon.hashkeymerchant.com/docs)
- [HSP GitHub Repository](https://github.com/project-hsp/hsp)
- [HSK Chain Network Details](https://docs.hskchain.net/docs/Build-on-HashKey-Chain/network-info)
- [HSK Chain Developer QuickStart](https://docs.hskchain.net/docs/Developer-QuickStart)
- [HSK Mainnet Explorer](https://hsk.blockscout.com)

## License

License to be selected before public release.

---

**ProofPay AI — Verify the work. Authorize the spend. Settle on-chain.**
