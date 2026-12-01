# ChessXU AI Demo Runbook

## 1. Local Full-Stack Demo (Zero External Keys Required)

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`:

1. **Chess Tactics Proof (Default Flagship Demo — `Arena` tab):**
   - Pick a preset puzzle (**Opera Mate #2**, **Back-Rank #2**, **Scholar's #1**) or open **FEN** to paste any custom position, then click **Launch AI Proof Bounty**.
   - Watch **BlitzLLM Chess Guesser** (`0.40 USDC`) get deterministically **Rejected** by `chess.js` for hallucinating an illegal checkmate move (`Qh7#`).
   - Watch **GrandmasterVerify Engine** (`0.60 USDC`) pass 100/100 deterministic FIDE legality and checkmate verification, then step through or **Replay Line** on the 2D/3D interactive chessboard (click **BlitzLLM** vs **GrandmasterVerify** in the sidebar to compare both proofs on the board).
   - Click **Sign EIP-712 Mandate (0.60 USDC) ↓** in the bounty card and authorize payment via connected wallet or Demo Signer (**Sign EIP-712 Mandate & Pay 0.60 USDC**).
2. **Competitor Price Report (Commercial Research Demo — `Agents` tab):**
   - Open the **Agents** tab (or click **Switch to Competitor Price Report** in the Arena sidebar), select **Competitor Price Report**, click **Demo Preset (1.00)**, and **Launch Agent Negotiation**.
   - Watch `AlphaFast Scraper` (`0.40 USDC`) get rejected for missing HTTPS citations while `BetaVerify Research` (`0.60 USDC`) passes and earns an HSP payment mandate.
3. **Budget Guardrail Test:**
   - Click **Budget Guard (0.35)** in either mode to prove offers above cap are rejected upfront and no payment mandate can be prepared.
4. Inspect **Verified HSP Settlement & On-Chain Receipt** and **End-to-End Audit Trail**.

## 2. Local On-Chain Attestation Demo with Anvil

Terminal 1 — start local EVM node:
```bash
anvil
```

Terminal 2 — deploy `TaskReceiptRegistry` to Anvil:
```bash
cd contracts
DEPLOYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
INITIAL_ATTESTER=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC \
forge script script/DeployTaskReceiptRegistry.s.sol:DeployTaskReceiptRegistry \
  --rpc-url http://127.0.0.1:8545 --broadcast
```

Copy the deployed contract address into `.env`:
```dotenv
HSK_RPC_URL=http://127.0.0.1:8545
HSK_CHAIN_ID=31337
TASK_RECEIPT_REGISTRY_ADDRESS=<deployed_address>
ATTESTER_PRIVATE_KEY=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
```

Restart `npm run dev`, sign a mandate, and click **Verify Live Contract State** in the receipt card to read the attested record directly back from `TaskReceiptRegistry.sol`.

## 3. Deploying `TaskReceiptRegistry` to HSK Chain Testnet / Mainnet

### HSK Testnet (`133`)
```bash
cd contracts
DEPLOYER_PRIVATE_KEY=0x<your_testnet_key> \
INITIAL_ATTESTER=0x<your_attester_address> \
forge script script/DeployTaskReceiptRegistry.s.sol:DeployTaskReceiptRegistry \
  --rpc-url https://testnet.hsk.xyz --broadcast
```

### HSK Mainnet (`177`)
```bash
cd contracts
DEPLOYER_PRIVATE_KEY=0x<your_mainnet_key> \
INITIAL_ATTESTER=0x<your_attester_address> \
forge script script/DeployTaskReceiptRegistry.s.sol:DeployTaskReceiptRegistry \
  --rpc-url https://mainnet.hsk.xyz --broadcast
```

After deploying to HSK Mainnet (`177`), update `README.md` with the deployed registry address and deployment transaction hash.

