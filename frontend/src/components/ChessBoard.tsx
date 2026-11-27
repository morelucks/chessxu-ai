import { useEffect, useMemo, useState } from "react";
import { Chess, type Color, type PieceSymbol } from "chess.js";
import {
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  Crown,
  Pause,
  Play,
  RotateCcw
} from "lucide-react";

const PIECE_UNICODE: Record<Color, Record<PieceSymbol, string>> = {
  w: {
    k: "♔",
    q: "♕",
    r: "♖",
    b: "♗",
    n: "♘",
    p: "♙"
  },
  b: {
    k: "♚",
    q: "♛",
    r: "♜",
    b: "♝",
    n: "♞",
    p: "♟"
  }
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

interface ChessBoardProps {
  startFen: string;
  movesSan?: string[];
  compact?: boolean;
  startAtEnd?: boolean;
  rejectedLabel?: string;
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

export function ChessBoard({
  startFen,
  movesSan = [],
  compact = false,
  startAtEnd = false,
  rejectedLabel
}: ChessBoardProps) {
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

      for (let idx = 0; idx < movesSan.length; idx++) {
        const san = movesSan[idx];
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
  }, [startFen, movesSan]);

  const maxStep = Math.max(0, replay.frames.length - 1);
  const [step, setStep] = useState(startAtEnd ? maxStep : 0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setStep(startAtEnd ? maxStep : 0);
  }, [startFen, maxStep, startAtEnd]);

  useEffect(() => {
    if (!playing) return;
    if (step >= maxStep) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setStep((s) => Math.min(maxStep, s + 1));
    }, 850);
    return () => clearTimeout(timer);
  }, [playing, step, maxStep]);

  if (replay.fenError || replay.frames.length === 0) {
    return (
      <div className="rounded-lg border border-rose-500/40 bg-rose-950/25 p-3 text-xs text-rose-300">
        Invalid FEN: {replay.fenError}
      </div>
    );
  }

  const current = replay.frames[Math.min(step, maxStep)];
  const boardGame = new Chess(current.fen);
  const matrix = boardGame.board();

  return (
    <div className="space-y-2.5">
      <div
        className={`relative mx-auto overflow-hidden rounded-lg border shadow-lg ${
          replay.illegalMove
            ? "border-rose-500/50 ring-1 ring-rose-500/30"
            : current.isCheckmate
              ? "border-emerald-400/60 ring-1 ring-emerald-500/30"
              : "border-slate-700"
        } ${compact ? "w-56 sm:w-60" : "w-64 sm:w-72"}`}
      >
        <div className="grid grid-cols-8 aspect-square select-none">
          {matrix.map((row, rowIdx) =>
            row.map((cell, colIdx) => {
              const rank = 8 - rowIdx;
              const file = FILES[colIdx];
              const square = `${file}${rank}`;
              const isDark = (rowIdx + colIdx) % 2 === 1;
              const isLastSquare = square === current.lastFrom || square === current.lastTo;
              const isCheckedKing =
                current.inCheck && cell?.type === "k" && cell.color === current.turn;

              let bgClass = isDark ? "bg-emerald-900/90" : "bg-slate-200";
              if (isLastSquare) {
                bgClass = isDark ? "bg-amber-600/80" : "bg-amber-200";
              }
              if (isCheckedKing) {
                bgClass = "bg-rose-600";
              }

              return (
                <div
                  key={square}
                  className={`relative flex items-center justify-center ${bgClass}`}
                >
                  {colIdx === 0 && (
                    <span
                      className={`absolute left-0.5 top-0 text-[8px] font-mono font-semibold ${
                        isDark ? "text-emerald-200/70" : "text-emerald-900/70"
                      }`}
                    >
                      {rank}
                    </span>
                  )}
                  {rowIdx === 7 && (
                    <span
                      className={`absolute bottom-0 right-0.5 text-[8px] font-mono font-semibold ${
                        isDark ? "text-emerald-200/70" : "text-emerald-900/70"
                      }`}
                    >
                      {file}
                    </span>
                  )}
                  {cell && (
                    <span
                      className={`leading-none ${compact ? "text-xl" : "text-2xl"} ${
                        cell.color === "w"
                          ? "text-white drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.95)]"
                          : "text-slate-950 drop-shadow-[0_0.5px_0.5px_rgba(255,255,255,0.4)]"
                      }`}
                    >
                      {PIECE_UNICODE[cell.color][cell.type]}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        {replay.illegalMove && (
          <div className="flex items-center gap-1.5 border-t border-rose-500/40 bg-rose-950/95 px-2.5 py-1.5 text-[11px] font-medium text-rose-200">
            <AlertOctagon className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span className="truncate">
              {rejectedLabel ?? `Illegal move "${replay.illegalMove.san}" (ply ${replay.illegalMove.ply})`}
            </span>
          </div>
        )}

        {!replay.illegalMove && current.isCheckmate && (
          <div className="flex items-center gap-1.5 border-t border-emerald-500/40 bg-emerald-950/95 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300">
            <Crown className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>Checkmate Verified ({current.moveSan})</span>
          </div>
        )}
      </div>

      {/* Interactive Replay Controls when moves exist */}
      {maxStep > 0 && (
        <div className="mx-auto flex max-w-xs flex-col items-center gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStep(0);
              }}
              className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800"
              title="Reset to start position"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={step <= 0}
              onClick={() => {
                setPlaying(false);
                setStep((s) => Math.max(0, s - 1));
              }}
              className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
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
              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {playing ? "Pause" : "Replay"}
            </button>
            <button
              type="button"
              disabled={step >= maxStep}
              onClick={() => {
                setPlaying(false);
                setStep((s) => Math.min(maxStep, s + 1));
              }}
              className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              title="Next move"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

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
                      ? "bg-emerald-500 text-slate-950 font-semibold"
                      : "border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {Math.floor(i / 2) + 1}
                  {i % 2 === 0 ? "." : "..."} {frame.moveSan}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

