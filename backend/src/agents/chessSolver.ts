import { Chess } from "chess.js";
import type { ChessTacticsSolution } from "../shared/index.js";

export interface ChessPuzzlePreset {
  id: string;
  name: string;
  fen: string;
  maxPlies: number;
  prompt: string;
}

export const CURATED_CHESS_PUZZLES: ChessPuzzlePreset[] = [
  {
    id: "opera-mate-2",
    name: "Morphy's Opera Mate (Mate in 2)",
    fen: "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16",
    maxPlies: 3,
    prompt:
      "Find White's forced mate-in-2 from Paul Morphy's Opera Game position. Pay only after deterministic chess rules verify every legal move and checkmate."
  },
  {
    id: "back-rank-mate-2",
    name: "Double-Rook Back-Rank Mate (Mate in 2)",
    fen: "3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1",
    maxPlies: 3,
    prompt:
      "Find White's forced back-rank checkmate in 2 moves. Pay only after every move is deterministically verified legal and ends in checkmate."
  },
  {
    id: "scholars-mate-1",
    name: "Scholar's Mate Finish (Mate in 1)",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
    maxPlies: 1,
    prompt:
      "Find White's immediate checkmate in 1 move. Pay only after deterministic chess engine verification confirms checkmate."
  }
];

function buildSolutionFromMoves(
  startFen: string,
  movesSan: string[],
  evaluation: string,
  explanation: string
): ChessTacticsSolution {
  const replay = new Chess(startFen);
  for (const san of movesSan) {
    replay.move(san);
  }
  return {
    startFen,
    movesSan,
    resultingFen: replay.fen(),
    pgn: replay.pgn(),
    isCheckmate: replay.isCheckmate(),
    evaluation,
    explanation
  };
}

/**
 * Deterministic tactical solver backed by chess.js.
 * Finds verified Mate-in-1 and forced Mate-in-2 sequences on any valid FEN,
 * falling back to the strongest legal checking/capturing move for non-mate positions.
 */
export function solveChessTactics(fen: string, maxPlies = 3): ChessTacticsSolution {
  const game = new Chess(fen);
  const candidates = game.moves({ verbose: true });

  // 1. Mate in 1
  for (const move of candidates) {
    game.move(move);
    if (game.isCheckmate()) {
      const san = move.san;
      game.undo();
      return buildSolutionFromMoves(
        fen,
        [san],
        "#1",
        `Verified forced checkmate in 1 move (${san}) confirmed via deterministic chess rules engine.`
      );
    }
    game.undo();
  }

  // 2. Forced Mate in 2 (White move 1 -> every Black defense -> White checkmate move 2)
  if (maxPlies >= 3) {
    const prioritized = [...candidates].sort((a, b) => {
      const scoreA = (a.san.includes("+") ? 4 : 0) + (a.captured ? 2 : 0);
      const scoreB = (b.san.includes("+") ? 4 : 0) + (b.captured ? 2 : 0);
      return scoreB - scoreA;
    });

    for (const m1 of prioritized) {
      game.move(m1);
      const replies = game.moves({ verbose: true });
      if (replies.length === 0) {
        game.undo();
        continue;
      }

      let forcedMateForAllReplies = true;
      let principalLine: [string, string, string] | null = null;

      for (const reply of replies) {
        game.move(reply);
        const followUps = game.moves({ verbose: true });
        let mateReply: string | null = null;

        for (const m2 of followUps) {
          game.move(m2);
          if (game.isCheckmate()) {
            mateReply = m2.san;
            game.undo();
            break;
          }
          game.undo();
        }

        game.undo();

        if (!mateReply) {
          forcedMateForAllReplies = false;
          break;
        }

        // Prefer capturing reply as principal variation for clear board visualization
        if (!principalLine || reply.captured) {
          principalLine = [m1.san, reply.san, mateReply];
        }
      }

      game.undo();

      if (forcedMateForAllReplies && principalLine) {
        return buildSolutionFromMoves(
          fen,
          principalLine,
          "#2",
          `Verified forced mate-in-2 principal variation (${principalLine.join(" ")}) checked exhaustively across all ${replies.length} legal defensive replies.`
        );
      }
    }
  }

  // 3. Fallback: strongest legal check or capture
  const fallback =
    candidates.find((m) => m.san.includes("+")) ??
    candidates.find((m) => Boolean(m.captured)) ??
    candidates[0];

  if (!fallback) {
    throw new Error("No legal moves available in the provided FEN position.");
  }

  return buildSolutionFromMoves(
    fen,
    [fallback.san],
    "+1.5",
    `Returned legal candidate tactical move (${fallback.san}); no forced mate found within ${maxPlies} plies.`
  );
}

/**
 * Generates a realistic unverified LLM chess hallucination (an illegal checkmate claim)
 * so Provider A reliably demonstrates why deterministic rules verification blocks payment.
 */
export function createHallucinatedChessAttempt(fen: string): ChessTacticsSolution {
  const game = new Chess(fen);
  const legalSet = new Set(game.moves());
  const hallucinatedCandidates = ["Qh7#", "Qa8#", "Rxf8#", "Nf7#", "Ke8#"];
  const illegalMove =
    hallucinatedCandidates.find((move) => !legalSet.has(move) && !legalSet.has(move.replace("#", ""))) ??
    "Qh9#";

  return {
    startFen: fen,
    movesSan: [illegalMove],
    resultingFen: fen,
    pgn: `1. ${illegalMove}`,
    isCheckmate: true,
    evaluation: "#1",
    explanation: `Fast LLM guess without rules verification: claimed immediate checkmate via ${illegalMove}.`
  };
}
