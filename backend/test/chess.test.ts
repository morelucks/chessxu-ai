import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { privateKeyToAccount } from "viem/accounts";
import {
  deriveTaskIdBytes32,
  type ChessTacticsSolution,
  type TaskDetailResponse,
  type TaskRecord
} from "../src/shared/index.js";
import {
  BuyerAgent,
  CURATED_CHESS_PUZZLES,
  createAlphaFastProvider,
  createBetaVerifyProvider,
  solveChessTactics
} from "../src/agents/index.js";
import { buildTypedDataForViem } from "../src/hsp/index.js";
import { createApp } from "../src/api/app.js";

const PAYER = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
);

let servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.map((s) => new Promise<void>((r) => s.close(() => r()))));
  servers = [];
});

describe("backend/chess deterministic verification", () => {
  it("solves all curated puzzles deterministically to verified checkmate", () => {
    for (const puzzle of CURATED_CHESS_PUZZLES) {
      const solution = solveChessTactics(puzzle.fen, puzzle.maxPlies);
      expect(solution.isCheckmate).toBe(true);
      expect(solution.movesSan.length).toBeLessThanOrEqual(puzzle.maxPlies);

      const replay = new Chess(puzzle.fen);
      for (const san of solution.movesSan) {
        expect(replay.move(san)).toBeTruthy();
      }
      expect(replay.isCheckmate()).toBe(true);
      expect(replay.fen()).toBe(solution.resultingFen);
    }
  });

  it("rejects BlitzLLM illegal move hallucination and pays GrandmasterVerify verified mate-in-2", async () => {
    const opera = CURATED_CHESS_PUZZLES[0];
    const task: TaskRecord = {
      id: "task_chess_opera",
      taskIdBytes32: deriveTaskIdBytes32("task_chess_opera"),
      taskType: "chess_tactics",
      title: opera.name,
      prompt: opera.prompt,
      maxBudget: "1.00",
      assetSymbol: "USDC",
      assetAddress: "0x0000000000000000000000000000000000000001",
      assetDecimals: 6,
      chainId: 133,
      payerAddress: PAYER.address,
      criteria: {
        minProducts: 5,
        requireSources: true,
        requireJsonSummary: true,
        requiredFields: []
      },
      chessCriteria: {
        fen: opera.fen,
        goal: "checkmate",
        maxPlies: opera.maxPlies,
        requireExplanation: true
      },
      status: "created",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const buyer = new BuyerAgent([createAlphaFastProvider(), createBetaVerifyProvider()]);
    const outcome = await buyer.runTaskNegotiation(task);

    expect(outcome.verifications).toHaveLength(2);
    expect(outcome.verifications[0].passed).toBe(false);
    expect(
      outcome.verifications[0].checks.find((c) => c.id === "all_moves_legal")?.passed
    ).toBe(false);

    expect(outcome.acceptedQuote?.providerName).toBe("GrandmasterVerify Engine");
    expect(outcome.acceptedQuote?.price).toBe("0.60");
    expect(outcome.acceptedVerification?.passed).toBe(true);
    expect(outcome.acceptedVerification?.score).toBe(100);

    const artifact = outcome.acceptedSubmission?.artifact as ChessTacticsSolution;
    expect(artifact.movesSan).toEqual(["Qb8+", "Nxb8", "Rd8#"]);
    expect(artifact.isCheckmate).toBe(true);
  });

  it("runs full HTTP chess tactics -> EIP-712 mandate sign -> HSP settlement flow", async () => {
    const ctx = createApp({ sqlitePath: ":memory:", hspMode: "sandbox", hskChainId: 133 });
    const server = await new Promise<Server>((resolve) => {
      const s = ctx.app.listen(0, "127.0.0.1", () => resolve(s));
    });
    servers.push(server);
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const puzzlesRes = (await fetch(`${baseUrl}/api/chess/puzzles`).then((r) => r.json())) as {
      puzzles: typeof CURATED_CHESS_PUZZLES;
    };
    expect(puzzlesRes.puzzles.length).toBeGreaterThanOrEqual(3);

    const puzzle = puzzlesRes.puzzles[1]; // Double-Rook Back-Rank Mate in 2
    const created = (await fetch(`${baseUrl}/api/tasks?autoRun=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskType: "chess_tactics",
        title: puzzle.name,
        prompt: puzzle.prompt,
        maxBudget: "1.00",
        payerAddress: PAYER.address,
        chessCriteria: {
          fen: puzzle.fen,
          goal: "checkmate",
          maxPlies: puzzle.maxPlies,
          requireExplanation: true
        }
      })
    }).then((r) => r.json())) as TaskDetailResponse;

    expect(created.task.taskType).toBe("chess_tactics");
    expect(created.task.status).toBe("mandate_prepared");
    expect(created.mandate?.humanAmount).toBe("0.60");

    const signature = await PAYER.signTypedData(
      buildTypedDataForViem(created.mandate!.typedData)
    );
    const settled = (await fetch(`${baseUrl}/api/tasks/${created.task.id}/settle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mandateId: created.mandate!.id, signature })
    }).then((r) => r.json())) as TaskDetailResponse;

    expect(settled.task.status).toBe("settled");
    expect(settled.settlement?.status).toBe("settled");
  });
});

