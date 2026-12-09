import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex, TaskDetailResponse } from "../src/shared/index.js";
import { buildTypedDataForViem } from "../src/hsp/index.js";
import { createApp } from "../src/api/app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PAYER_KEY: Hex = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const WRONG_KEY: Hex = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const ATTESTER_KEY: Hex = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";
const PAYER = privateKeyToAccount(PAYER_KEY);
const WRONG_SIGNER = privateKeyToAccount(WRONG_KEY);
const ATTESTER = privateKeyToAccount(ATTESTER_KEY);

let activeServers: Server[] = [];

async function startTestServer(overrides: Parameters<typeof createApp>[0] = {}) {
  const ctx = createApp({
    sqlitePath: ":memory:",
    hspMode: "sandbox",
    hskChainId: 133,
    taskReceiptRegistryAddress: undefined,
    attesterPrivateKey: undefined,
    ...overrides
  });

  const server = await new Promise<Server>((resolve) => {
    const s = ctx.app.listen(0, "127.0.0.1", () => resolve(s));
  });
  activeServers.push(server);
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}`, ctx, server };
}

afterEach(async () => {
  await Promise.all(
    activeServers.map(
      (s) =>
        new Promise<void>((resolve) => {
          s.close(() => resolve());
        })
    )
  );
  activeServers = [];
});

async function waitForRpc(rpcUrl: string, timeoutMs = 8000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", method: "eth_chainId", params: [], id: 1 })
      });
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Anvil RPC at ${rpcUrl} did not become ready in time`);
}

describe("backend/api E2E", () => {
  it("runs the full task -> negotiation -> rejection/approval -> EIP-712 sign -> HSP settlement flow", async () => {
    const { baseUrl } = await startTestServer();

    const root = await fetch(`${baseUrl}/`).then((r) => r.json());
    expect(root.status).toBe("ok");
    expect(root.service).toBe("chessxu-api");

    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    expect(health.status).toBe("ok");
    expect(health.hspMode).toBe("sandbox");

    // 1. Create task
    const createRes = await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Competitor Cloud Pricing Report",
        prompt: "Generate a competitor-price report with at least 5 products, source references, and a valid JSON summary.",
        maxBudget: "1.00",
        payerAddress: PAYER.address
      })
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as TaskDetailResponse;
    expect(created.task.status).toBe("created");

    // 2. Run multi-agent negotiation and verification
    const runRes = await fetch(`${baseUrl}/api/tasks/${created.task.id}/run`, { method: "POST" });
    expect(runRes.status).toBe(200);
    const negotiated = (await runRes.json()) as TaskDetailResponse;

    expect(negotiated.task.status).toBe("mandate_prepared");
    expect(negotiated.quotes).toHaveLength(2);
    expect(negotiated.verifications).toHaveLength(2);
    expect(negotiated.verifications[0].passed).toBe(false);
    expect(negotiated.verifications[1].passed).toBe(true);
    expect(negotiated.mandate).toBeDefined();
    expect(negotiated.mandate?.humanAmount).toBe("0.60");

    // 3. Reject wrong-signer EIP-712 signature
    const wrongSig = await WRONG_SIGNER.signTypedData(
      buildTypedDataForViem(negotiated.mandate!.typedData)
    );
    const badSettle = await fetch(`${baseUrl}/api/tasks/${created.task.id}/settle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mandateId: negotiated.mandate!.id,
        signature: wrongSig
      })
    });
    expect(badSettle.status).toBe(400);

    // 4. Sign with authorized payer wallet and settle
    const validSig = await PAYER.signTypedData(
      buildTypedDataForViem(negotiated.mandate!.typedData)
    );
    const settleRes = await fetch(`${baseUrl}/api/tasks/${created.task.id}/settle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mandateId: negotiated.mandate!.id,
        signature: validSig
      })
    });
    expect(settleRes.status).toBe(200);
    const settled = (await settleRes.json()) as TaskDetailResponse;
    expect(settled.task.status).toBe("settled");
    expect(settled.settlement?.status).toBe("settled");
    expect(settled.settlement?.mandateHash).toBe(negotiated.mandate!.mandateHash);
    expect(settled.auditTrail.length).toBeGreaterThanOrEqual(8);

    // 5. Idempotent re-submission returns same settlement
    const repeatRes = await fetch(`${baseUrl}/api/tasks/${created.task.id}/settle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mandateId: negotiated.mandate!.id,
        signature: validSig
      })
    });
    const repeated = (await repeatRes.json()) as TaskDetailResponse;
    expect(repeated.settlement?.id).toBe(settled.settlement?.id);
  });

  it("blocks mandate preparation when budget rejects all compliant providers", async () => {
    const { baseUrl } = await startTestServer();
    const res = await fetch(`${baseUrl}/api/tasks?autoRun=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Tight Budget Task",
        prompt: "Generate a competitor-price report with at least 5 products and source links.",
        maxBudget: "0.30",
        payerAddress: PAYER.address
      })
    });
    expect(res.status).toBe(201);
    const detail = (await res.json()) as TaskDetailResponse;
    expect(detail.task.status).toBe("rejected");
    expect(detail.mandate).toBeUndefined();
    expect(detail.quotes.every((q) => q.status === "rejected_budget")).toBe(true);
  });

  const artifactPath = path.resolve(
    __dirname,
    "../../contracts/out/TaskReceiptRegistry.sol/TaskReceiptRegistry.json"
  );
  const hasAnvil = spawnSync("which", ["anvil"]).status === 0;
  const canRunAnvilTest = hasAnvil && fs.existsSync(artifactPath);

  it.skipIf(!canRunAnvilTest)(
    "attests and verifies an immutable receipt on a live Anvil TaskReceiptRegistry contract",
    async () => {
      const anvilPort = 18545 + Math.floor(Math.random() * 1000);
      const rpcUrl = `http://127.0.0.1:${anvilPort}`;
      const anvil = spawn("anvil", ["--port", String(anvilPort), "--silent"], {
        stdio: "ignore"
      });

      try {
        await waitForRpc(rpcUrl);

        const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8")) as {
          abi: readonly unknown[];
          bytecode: { object: Hex };
        };

        const localChain = defineChain({
          id: 31337,
          name: "Local Anvil",
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: { default: { http: [rpcUrl] } }
        });

        const deployerWallet = createWalletClient({
          account: PAYER,
          chain: localChain,
          transport: http(rpcUrl)
        });
        const publicClient = createPublicClient({
          chain: localChain,
          transport: http(rpcUrl)
        });

        // Deploy TaskReceiptRegistry with ATTESTER authorized
        const deployHash = await deployerWallet.deployContract({
          abi: artifact.abi,
          bytecode: artifact.bytecode.object,
          args: [ATTESTER.address]
        });
        const deployReceipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
        const registryAddress = deployReceipt.contractAddress!;
        expect(registryAddress).toMatch(/^0x[a-fA-F0-9]{40}$/);

        const { baseUrl } = await startTestServer({
          hskChainId: 31337,
          hskRpcUrl: rpcUrl,
          taskReceiptRegistryAddress: registryAddress,
          attesterPrivateKey: ATTESTER_KEY
        });

        // Create & run task
        const created = (await fetch(`${baseUrl}/api/tasks?autoRun=true`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "On-chain Attested Report",
            prompt: "Deliver a verified competitor price report with 5+ products and source URLs.",
            maxBudget: "1.00",
            chainId: 31337,
            payerAddress: PAYER.address
          })
        }).then((r) => r.json())) as TaskDetailResponse;

        expect(created.mandate).toBeDefined();

        // Sign EIP-712 mandate & settle (auto-attests on-chain!)
        const signature = await PAYER.signTypedData(
          buildTypedDataForViem(created.mandate!.typedData)
        );
        const attested = (await fetch(`${baseUrl}/api/tasks/${created.task.id}/settle`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mandateId: created.mandate!.id,
            signature
          })
        }).then((r) => r.json())) as TaskDetailResponse;

        expect(attested.task.status).toBe("attested");
        expect(attested.receipt).toBeDefined();
        expect(attested.receipt?.registryAddress.toLowerCase()).toBe(registryAddress.toLowerCase());
        expect(attested.receipt?.attesterAddress.toLowerCase()).toBe(ATTESTER.address.toLowerCase());

        // Cross-check on-chain receipt directly from smart contract
        const onChain = (await fetch(
          `${baseUrl}/api/tasks/${created.task.id}/onchain-receipt`
        ).then((r) => r.json())) as {
          configured: boolean;
          exists: boolean;
          receipt?: {
            mandateHash: Hex;
            artifactHash: Hex;
            evidenceHash: Hex;
            settlementRef: Hex;
            amount: string;
          };
        };

        expect(onChain.configured).toBe(true);
        expect(onChain.exists).toBe(true);
        expect(onChain.receipt?.mandateHash).toBe(created.mandate!.mandateHash);
        expect(onChain.receipt?.settlementRef).toBe(attested.settlement!.settlementRef);
        expect(onChain.receipt?.amount).toBe("600000");
      } finally {
        anvil.kill("SIGTERM");
      }
    },
    20_000
  );

  it("normalizes trailing slashes and multiple origins in CORS_ORIGIN", async () => {
    const { baseUrl } = await startTestServer({
      corsOrigin: "https://www.chessxu.xyz/, https://chessxu.xyz/ "
    });

    const allowedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://www.chessxu.xyz" }
    });
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers.get("access-control-allow-origin")).toBe("https://www.chessxu.xyz");

    const blockedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://evil.example" }
    });
    expect(blockedRes.status).toBe(200);
    expect(blockedRes.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("serves bundled frontend SPA alongside /api/* routes when staticDir is configured", async () => {
    const tmpStatic = fs.mkdtempSync(path.join(__dirname, "tmp-static-"));
    try {
      fs.writeFileSync(
        path.join(tmpStatic, "index.html"),
        "<!doctype html><html><body>ChessXU Single-Host SPA</body></html>"
      );

      const { baseUrl } = await startTestServer({ staticDir: tmpStatic });

      const rootHtml = await fetch(`${baseUrl}/`).then((r) => r.text());
      expect(rootHtml).toContain("ChessXU Single-Host SPA");

      const spaRouteHtml = await fetch(`${baseUrl}/agents`).then((r) => r.text());
      expect(spaRouteHtml).toContain("ChessXU Single-Host SPA");

      const healthRes = await fetch(`${baseUrl}/api/health`);
      expect(healthRes.status).toBe(200);
      const healthJson = (await healthRes.json()) as { status: string; service: string };
      expect(healthJson.status).toBe("ok");
      expect(healthJson.service).toBe("chessxu-api");
    } finally {
      fs.rmSync(tmpStatic, { recursive: true, force: true });
    }
  });
});
