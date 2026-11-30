import { CheckCircle2, ShieldCheck, XCircle } from "lucide-react";
import type { VerificationResult } from "../lib/types";

interface MoveHistorySidebarProps {
  movesSan: string[];
  activeStep: number;
  onSelectStep: (step: number) => void;
  activeProviderLabel?: string;
  activeVerification?: VerificationResult;
  illegalMoveSan?: string;
}

export function MoveHistorySidebar({
  movesSan,
  activeStep,
  onSelectStep,
  activeProviderLabel,
  activeVerification,
  illegalMoveSan
}: MoveHistorySidebarProps) {
  const groupedMoves: Array<{
    number: number;
    white: { san: string; step: number };
    black?: { san: string; step: number };
  }> = [];

  for (let i = 0; i < movesSan.length; i += 2) {
    groupedMoves.push({
      number: Math.floor(i / 2) + 1,
      white: { san: movesSan[i], step: i + 1 },
      black: movesSan[i + 1] ? { san: movesSan[i + 1], step: i + 2 } : undefined
    });
  }

  return (
    <div className="flex h-full flex-col gap-4">
      <div>
        <h3 className="border-b border-slate-700/80 pb-2 text-center text-sm font-bold tracking-tight text-slate-100">
          Move History
        </h3>
        {activeProviderLabel && (
          <p className="mt-1.5 text-center text-[11px] text-slate-400">
            Viewing: <span className="font-semibold text-indigo-300">{activeProviderLabel}</span>
          </p>
        )}
      </div>

      {/* Tabular Move History */}
      <div className="flex-1 overflow-y-auto pr-0.5 space-y-3">
        {movesSan.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/70 bg-slate-900/40 px-4 py-8 text-center">
            <span className="text-2xl opacity-70">♟️</span>
            <p className="mt-2 text-xs font-semibold text-slate-300">No moves yet</p>
            <p className="mt-1 text-[11px] text-slate-500">
              Click any piece on the board to try a move, or launch an AI Proof Bounty to verify
              competing solvers.
            </p>
          </div>
        ) : (
          <div className="moves-list-table">
            <div className="moves-list-header">
              <span>#</span>
              <span>White</span>
              <span>Black</span>
            </div>
            <div>
              {groupedMoves.map((row) => (
                <div key={row.number} className="moves-list-row">
                  <span className="font-mono text-xs font-semibold text-slate-500">
                    {row.number}.
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectStep(row.white.step)}
                    className={`rounded px-1.5 py-0.5 text-left font-mono text-xs font-semibold transition ${
                      activeStep === row.white.step
                        ? "bg-indigo-500/30 text-indigo-200 ring-1 ring-indigo-400/50"
                        : "text-slate-100 hover:bg-white/5"
                    }`}
                  >
                    {row.white.san}
                  </button>
                  {row.black ? (
                    <button
                      type="button"
                      onClick={() => onSelectStep(row.black!.step)}
                      className={`rounded px-1.5 py-0.5 text-left font-mono text-xs font-semibold transition ${
                        activeStep === row.black.step
                          ? "bg-indigo-500/30 text-indigo-200 ring-1 ring-indigo-400/50"
                          : "text-slate-300 hover:bg-white/5"
                      }`}
                    >
                      {row.black.san}
                    </button>
                  ) : (
                    <span className="px-1.5 font-mono text-xs text-slate-600">...</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {illegalMoveSan && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
            <span className="font-semibold text-rose-300">Hallucination Rejected:</span>{" "}
            <code className="font-mono">{illegalMoveSan}</code> violates FIDE rules.
          </div>
        )}

        {/* Compact Deterministic Verifier Checklist */}
        {activeVerification && (
          <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
                Verifier Proof
              </div>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                  activeVerification.passed
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-rose-500/20 text-rose-300"
                }`}
              >
                {activeVerification.passed ? "PASS" : "FAIL"} · {activeVerification.score}/100
              </span>
            </div>

            <div className="space-y-1.5">
              {activeVerification.checks.map((c) => (
                <div
                  key={c.id}
                  className="flex items-start gap-1.5 rounded-lg border border-white/5 bg-slate-950/60 px-2 py-1.5 text-[11px]"
                >
                  {c.passed ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200">{c.label}</div>
                    <div className="text-[10px] text-slate-400 leading-snug">{c.reason}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-white/5 bg-slate-950/80 px-2 py-1.5 font-mono text-[10px] text-slate-400">
              <div className="text-slate-500">Evidence Keccak-256</div>
              <div className="truncate text-indigo-300">{activeVerification.evidenceHash}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

