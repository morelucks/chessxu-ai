import { useEffect, useMemo, useState } from "react";
import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";
import {
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  Crown,
  Pause,
  Play,
  RotateCcw,
  Undo2
} from "lucide-react";
import type { BoardTheme } from "./BoardThemeBar";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export interface ChessBoardProps {
  startFen: string;
  movesSan?: string[];
  compact?: boolean;
  startAtEnd?: boolean;
  rejectedLabel?: string;
  theme?: BoardTheme;
  is3DView?: boolean;
  /** Optional controlled replay ply step (0 = start position, 1..N = after move N) */
  controlledStep?: number;
  onStepChange?: (step: number) => void;
  /** Hide built-in replay footer if parent renders controls externally */
  hideControls?: boolean;
  /** Enable interactive click-to-move play when no AI proof moves are being replayed */
  interactive?: boolean;
  /** Auto-respond as Black after user plays White in interactive mode */
  autoRespondBlack?: boolean;
  onInteractiveMovesChange?: (movesSan: string[], fen: string, statusText: string) => void;
}

interface ReplayFrame {
  fen: string;
  lastFrom?: string;
  lastTo?: string;
  inCheck: boolean;
  isCheckmate: boolean;
  turn: Color;
  moveSan?: string;
}

function pieceImageSrc(color: Color, type: PieceSymbol): string {
  return `/pieces/${color}${type}.png`;
}

function pickComputerReply(game: Chess): string | null {
  const legal = game.moves({ verbose: true });
  if (legal.length === 0) return null;

  // Prefer checkmate, then highest-value capture, then check, then center/active move
  const valueMap: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  let best = legal[0];
  let bestScore = -999;

  for (const m of legal) {
    let score = 0;
    if (m.san.includes("#")) score += 1000;
    else if (m.san.includes("+")) score += 15;
    if (m.captured) score += 20 + valueMap[m.captured] * 5 - valueMap[m.piece];
    if (m.promotion) score += 40;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best.san;
}

export function ChessBoard({
  startFen,
  movesSan = [],
  compact = false,
  startAtEnd = false,
  rejectedLabel,
  theme = "dark",
  is3DView = false,
  controlledStep,
  onStepChange,
  hideControls = false,
  interactive = false,
  autoRespondBlack = true,
  onInteractiveMovesChange
}: ChessBoardProps) {
  const isReplayMode = movesSan.length > 0 || !interactive;

  // Interactive play state (used when interactive=true and movesSan is empty)
  const [playMoves, setPlayMoves] = useState<string[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);

  useEffect(() => {
    setPlayMoves([]);
    setSelectedSquare(null);
  }, [startFen]);

  const effectiveMoves = isReplayMode ? movesSan : playMoves;

  const replay = useMemo(() => {
    const frames: ReplayFrame[] = [];
    let illegalMove: { san: string; ply: number } | null = null;
    let fenError: string | null = null;

    try {
      const game = new Chess(startFen);
      frames.push({
        fen: game.fen(),
        inCheck: game.inCheck(),
        isCheckmate: game.isCheckmate(),
        turn: game.turn()
      });

      for (let idx = 0; idx < effectiveMoves.length; idx++) {
        const san = effectiveMoves[idx];
        try {
          const applied = game.move(san);
          if (!applied) {
            illegalMove = { san, ply: idx + 1 };
            break;
          }
          frames.push({
            fen: game.fen(),
            lastFrom: applied.from,
            lastTo: applied.to,
            inCheck: game.inCheck(),
            isCheckmate: game.isCheckmate(),
            turn: game.turn(),
            moveSan: applied.san
          });
        } catch {
          illegalMove = { san, ply: idx + 1 };
          break;
        }
      }
    } catch (err) {
      fenError = err instanceof Error ? err.message : "Invalid FEN position";
    }

    return { frames, illegalMove, fenError };
  }, [startFen, effectiveMoves]);

  const maxStep = Math.max(0, replay.frames.length - 1);
  const [internalStep, setInternalStep] = useState(startAtEnd ? maxStep : 0);
  const [playing, setPlaying] = useState(false);

  const step = controlledStep !== undefined ? Math.min(controlledStep, maxStep) : internalStep;

  const setStep = (next: number) => {
    const clamped = Math.max(0, Math.min(maxStep, next));
    if (onStepChange) {
      onStepChange(clamped);
    } else {
      setInternalStep(clamped);
    }
  };

  useEffect(() => {
    setPlaying(false);
    if (isReplayMode) {
      const target = startAtEnd ? maxStep : 0;
      if (onStepChange) {
        onStepChange(target);
      } else {
        setInternalStep(target);
      }
    } else {
      if (onStepChange) {
        onStepChange(maxStep);
      } else {
        setInternalStep(maxStep);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startFen, movesSan.length, startAtEnd, isReplayMode]);

  useEffect(() => {
    if (!isReplayMode) {
      if (onStepChange) onStepChange(maxStep);
      else setInternalStep(maxStep);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playMoves.length, isReplayMode]);

  // Notify parent of interactive moves
  useEffect(() => {
    if (!isReplayMode && onInteractiveMovesChange && replay.frames.length > 0) {
      const latest = replay.frames[replay.frames.length - 1];
      const statusText = latest.isCheckmate
        ? "Checkmate!"
        : latest.inCheck
          ? "Check"
          : `${latest.turn === "w" ? "White" : "Black"} to move`;
      onInteractiveMovesChange(playMoves, latest.fen, statusText);
    }
  }, [playMoves, isReplayMode, onInteractiveMovesChange, replay.frames]);

  // Auto-replay timer
  useEffect(() => {
    if (!playing) return;
    if (step >= maxStep) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setStep(step + 1);
    }, 850);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, step, maxStep]);

  // Auto-reply as Black in interactive play mode
  useEffect(() => {
    if (isReplayMode || !autoRespondBlack || playMoves.length === 0) return;
    const latest = replay.frames[replay.frames.length - 1];
    if (!latest || latest.isCheckmate || latest.turn !== "b") return;

    const timer = setTimeout(() => {
      try {
        const g = new Chess(latest.fen);
        if (g.isGameOver()) return;
        const reply = pickComputerReply(g);
        if (reply) {
          setPlayMoves((prev) => [...prev, reply]);
        }
      } catch {
        // ignore invalid state
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [isReplayMode, autoRespondBlack, playMoves, replay.frames]);

  const current = replay.frames.length > 0 ? replay.frames[Math.min(step, maxStep)] : undefined;

  // Compute legal targets for interactive click-to-move (must run unconditionally before early return)
  const legalTargetMap = useMemo(() => {
    const map = new Map<string, { isCapture: boolean; san: string }>();
    if (!current || isReplayMode || !selectedSquare || step !== maxStep) return map;
    try {
      const g = new Chess(current.fen);
      const moves = g.moves({ square: selectedSquare, verbose: true });
      for (const m of moves) {
        map.set(m.to, { isCapture: Boolean(m.captured), san: m.san });
      }
    } catch {
      // ignore
    }
    return map;
  }, [current, isReplayMode, selectedSquare, step, maxStep]);

  if (replay.fenError || !current) {
    return (
      <div className="rounded-lg border border-rose-500/40 bg-rose-950/25 p-3 text-xs text-rose-300">
        Invalid FEN: {replay.fenError}
      </div>
    );
  }

  const boardGame = new Chess(current.fen);
  const matrix = boardGame.board();

  function handleSquareClick(square: Square) {
    if (!current || isReplayMode || step !== maxStep || boardGame.isGameOver()) return;

    const targetInfo = legalTargetMap.get(square);
    if (selectedSquare && targetInfo) {
      try {
        const g = new Chess(current.fen);
        const applied = g.move({ from: selectedSquare, to: square, promotion: "q" });
        if (applied) {
          setPlayMoves((prev) => [...prev, applied.san]);
          setSelectedSquare(null);
          return;
        }
      } catch {
        // fall through to reselect
      }
    }

    const piece = boardGame.get(square);
    if (piece && piece.color === boardGame.turn()) {
      setSelectedSquare(square === selectedSquare ? null : square);
    } else {
      setSelectedSquare(null);
    }
  }

  return (
    <div className={`w-full space-y-2.5 ${compact ? "max-w-[260px] mx-auto" : ""}`}>
      <div
        className={`chessxu-board-stage theme-${theme} ${is3DView ? "is-3d-view" : ""}`}
      >
        <div
          className={`chessxu-board-tiles ${
            replay.illegalMove
              ? "!border-rose-500/70 ring-2 ring-rose-500/35"
              : current.isCheckmate
                ? "!border-emerald-400/70 ring-2 ring-emerald-500/35"
                : ""
          }`}
        >
          {matrix.map((row, rowIdx) =>
            row.map((cell, colIdx) => {
              const rank = 8 - rowIdx;
              const file = FILES[colIdx];
              const square = `${file}${rank}` as Square;
              const isDark = (rowIdx + colIdx) % 2 === 1;
              const isLastSquare = square === current.lastFrom || square === current.lastTo;
              const isSelected = selectedSquare === square;
              const legalTarget = legalTargetMap.get(square);
              const isCheckedKing =
                current.inCheck && cell?.type === "k" && cell.color === current.turn;

              const tileClasses = [
                "chessxu-tile",
                isDark ? "chessxu-tile--dark" : "chessxu-tile--light",
                isLastSquare ? "chessxu-tile--last-move" : "",
                isSelected ? "chessxu-tile--selected" : "",
                isCheckedKing ? "chessxu-tile--checked" : "",
                !isReplayMode && step === maxStep ? "cursor-pointer" : ""
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <div
                  key={square}
                  onClick={() => handleSquareClick(square)}
                  className={tileClasses}
                  role={!isReplayMode ? "button" : undefined}
                  aria-label={square}
                >
                  {colIdx === 0 && (
                    <span className="chessxu-coord left-1 top-0.5">{rank}</span>
                  )}
                  {rowIdx === 7 && (
                    <span className="chessxu-coord bottom-0.5 right-1">{file}</span>
                  )}

                  {legalTarget && !legalTarget.isCapture && (
                    <span className="chessxu-legal-dot" />
                  )}
                  {legalTarget && legalTarget.isCapture && (
                    <span className="chessxu-legal-ring" />
                  )}

                  {cell && (
                    <img
                      src={pieceImageSrc(cell.color, cell.type)}
                      alt={`${cell.color === "w" ? "White" : "Black"} ${cell.type}`}
                      draggable={false}
                      className="chessxu-piece-img"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>

        {replay.illegalMove && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-rose-500/45 bg-rose-950/90 px-3 py-2 text-xs font-medium text-rose-200 shadow-lg">
            <AlertOctagon className="h-4 w-4 shrink-0 text-rose-400" />
            <span className="truncate">
              {rejectedLabel ??
                `Illegal move "${replay.illegalMove.san}" caught at ply ${replay.illegalMove.ply} — payment blocked`}
            </span>
          </div>
        )}

        {!replay.illegalMove && current.isCheckmate && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-500/45 bg-emerald-950/90 px-3 py-2 text-xs font-semibold text-emerald-300 shadow-lg">
            <Crown className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              Checkmate Verified{current.moveSan ? ` (${current.moveSan})` : ""} — FIDE Rules Proof Complete
            </span>
          </div>
        )}
      </div>

      {/* Interactive / Replay Controls */}
      {!hideControls && (maxStep > 0 || (!isReplayMode && playMoves.length > 0)) && (
        <div className="flex flex-col items-center gap-2 pt-0.5">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                if (!isReplayMode) {
                  setPlayMoves([]);
                  setSelectedSquare(null);
                } else {
                  setStep(0);
                }
              }}
              className="rounded-lg border border-white/10 bg-slate-900/80 p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
              title="Reset board"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            {!isReplayMode && playMoves.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedSquare(null);
                  setPlayMoves((prev) => prev.slice(0, Math.max(0, prev.length - 2)));
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-slate-800"
                title="Take back move"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Take Back
              </button>
            )}

            {isReplayMode && maxStep > 0 && (
              <>
                <button
                  type="button"
                  disabled={step <= 0}
                  onClick={() => {
                    setPlaying(false);
                    setStep(step - 1);
                  }}
                  className="rounded-lg border border-white/10 bg-slate-900/80 p-1.5 text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
                  title="Previous move"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (playing) {
                      setPlaying(false);
                    } else {
                      if (step >= maxStep) setStep(0);
                      setPlaying(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/30 bg-gradient-to-r from-purple-600 to-indigo-600 px-3 py-1 text-[11px] font-bold text-white shadow-md transition hover:from-purple-500 hover:to-indigo-500"
                >
                  {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {playing ? "Pause" : "Replay Line"}
                </button>
                <button
                  type="button"
                  disabled={step >= maxStep}
                  onClick={() => {
                    setPlaying(false);
                    setStep(step + 1);
                  }}
                  className="rounded-lg border border-white/10 bg-slate-900/80 p-1.5 text-slate-300 transition hover:bg-slate-800 disabled:opacity-40"
                  title="Next move"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>

          {compact && isReplayMode && maxStep > 0 && (
            <div className="flex flex-wrap justify-center gap-1">
              {replay.frames.slice(1).map((frame, i) => {
                const frameStep = i + 1;
                const active = step === frameStep;
                return (
                  <button
                    key={`${frame.moveSan}-${frameStep}`}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setStep(frameStep);
                    }}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] transition ${
                      active
                        ? "bg-indigo-500 font-semibold text-white"
                        : "border border-white/10 bg-slate-950/80 text-slate-300 hover:border-indigo-400/50"
                    }`}
                  >
                    {Math.floor(i / 2) + 1}
                    {i % 2 === 0 ? "." : "..."} {frame.moveSan}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
