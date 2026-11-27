# ProofPay AI Demo Runbook

## 1. Local Full-Stack Demo (Zero External Keys Required)

```bash
npm install
npm run build:libs
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`:

1. Click **Demo Preset (1.00)** and **Launch Agent Negotiation**.
2. Inspect **Provider Quotes & Budget Negotiation**:
   - `AlphaFast Scraper` bids `0.40 USDC` (cheapest, selected first) and is **Rejected — Failed Verification**.
   - `BetaVerify Research` bids `0.60 USDC` (within `1.00 USDC` cap) and is **Verified & Recommended**.
3. Inspect **Explainable Verification Engine**:
   - Expand `AlphaFast Scraper` to see missing `sourceUrl` citations flagged deterministically.
   - Expand `BetaVerify Research` to inspect all 5+ products, source URLs, Keccak-256 artifact hash, and evidence hash.
4. Authorize payment in **HSP EIP-712 Payment Mandate Authorization**:
   - Connect an EVM wallet via `wagmi`, or use the clearly badged **Demo Signer** (Anvil #0) to generate a real EIP-712 signature locally.
   - Click **Sign EIP-712 Mandate & Pay 0.60 USDC**.
5. Inspect **Verified HSP Settlement & On-Chain Receipt** and **End-to-End Audit Trail**.
6. Optional: click **Budget Guard (0.35)** to demonstrate upfront budget enforcement blocking all quotes above cap and refusing mandate preparation.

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

