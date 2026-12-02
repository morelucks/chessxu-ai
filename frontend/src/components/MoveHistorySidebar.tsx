import { CheckCircle2, KeyRound, ShieldCheck, Swords, XCircle } from "lucide-react";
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
          {movesSan.length === 0 && !activeVerification ? "AI Matchup & Proof" : "Move History"}
        </h3>
        {activeProviderLabel && (
          <p className="mt-1.5 text-center text-[11px] text-slate-400">
            Viewing: <span className="font-semibold text-indigo-300">{activeProviderLabel}</span>
          </p>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
        {movesSan.length === 0 && !activeVerification ? (
          <div className="space-y-3">
            {/* Competing AI Provider Preview Cards */}
            <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Swords className="h-3.5 w-3.5 text-indigo-400" />
                  Competing Solvers
                </span>
                <span className="font-mono text-[10px] text-slate-400">2 Agents</span>
              </div>

              <div className="rounded-lg border border-rose-500/25 bg-rose-950/20 p-2.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <img
                    src="/avatars/bot-king.png"
                    alt="BlitzLLM Chess Guesser"
                    className="h-8 w-8 rounded-md border border-rose-500/35 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-white">BlitzLLM Guesser</div>
                    <div className="flex items-center gap-1.5 font-mono text-[10px]">
                      <span className="text-rose-300 font-semibold">0.40 USDC</span>
                      <span className="text-slate-500">•</span>
                      <span className="text-rose-400/90">Unverified LLM</span>
                    </div>
                  </div>
                </div>
                <p className="text-[10px] leading-snug text-slate-400">
                  Bids cheapest but guesses without engine rules — hallucinated checkmates are
                  caught &amp; blocked.
                </p>
              </div>

              <div className="rounded-lg border border-emerald-500/25 bg-emerald-950/20 p-2.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <img
                    src="/avatars/wizard-gm.png"
                    alt="GrandmasterVerify Engine"
                    className="h-8 w-8 rounded-md border border-emerald-500/35 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-white">GrandmasterVerify</div>
                    <div className="flex items-center gap-1.5 font-mono text-[10px]">
                      <span className="text-emerald-300 font-semibold">0.60 USDC</span>
                      <span className="text-slate-500">•</span>
                      <span className="text-emerald-400/90">FIDE Proven</span>
                    </div>
                  </div>
                </div>
                <p className="text-[10px] leading-snug text-slate-400">
                  Computes legal forced mate verified by{" "}
                  <code className="font-mono text-emerald-300">chess.js</code> to unlock the
                  EIP-712 HSP mandate.
                </p>
              </div>
            </div>

            {/* Keyless Protocol Guardrails Summary */}
            <div className="rounded-xl border border-indigo-500/20 bg-indigo-950/25 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-300">
                <KeyRound className="h-3.5 w-3.5" />
                Payment Guardrails
              </div>
              <ul className="space-y-1.5 text-[11px] text-slate-300">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                  <span>Deterministic FIDE check before pay</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                  <span>Keyless EIP-712 wallet authorization</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                  <span>Immutable HSK Chain receipt hash</span>
                </li>
              </ul>
            </div>

            <p className="text-center text-[10px] text-slate-500">
              Try moving any White piece on the board or click{" "}
              <span className="font-semibold text-slate-300">Launch AI Proof Bounty</span>.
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
                    <div className="text-[10px] leading-snug text-slate-400">{c.reason}</div>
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
