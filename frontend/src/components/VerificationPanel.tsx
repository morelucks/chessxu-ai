import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldCheck,
  XCircle
} from "lucide-react";
import type {
  ChessTacticsSolution,
  CompetitorPriceReport,
  ProviderSubmission,
  TaskType,
  VerificationResult
} from "../lib/types";
import { ChessBoard } from "./ChessBoard";
import type { BoardTheme } from "./BoardThemeBar";

interface VerificationPanelProps {
  taskType: TaskType;
  submissions: ProviderSubmission[];
  verifications: VerificationResult[];
  boardTheme?: BoardTheme;
  is3DView?: boolean;
  /** Hide duplicate embedded mini-boards when rendered inside the main 3D ChessArena */
  hideEmbeddedBoards?: boolean;
}

export function VerificationPanel({
  taskType,
  submissions,
  verifications,
  boardTheme = "dark",
  is3DView = false,
  hideEmbeddedBoards = false
}: VerificationPanelProps) {
  const [expandedSubmission, setExpandedSubmission] = useState<string | null>(null);

  if (verifications.length === 0) return null;

  return (
    <section className="card-surface p-5 space-y-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-sky-400" />
        <div>
          <h3 className="text-sm font-semibold text-white">
            {taskType === "chess_tactics"
              ? "Deterministic Chess Rules Verification Engine"
              : "Explainable Verification Engine"}
          </h3>
          <p className="text-xs text-slate-400">
            {taskType === "chess_tactics"
              ? "Every proposed move is replayed through chess.js FIDE legality & checkmate validation before payment authorization."
              : "Deterministic schema, citation, and field checks run before any payment mandate can be prepared."}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {verifications.map((ver) => {
          const submission = submissions.find((s) => s.id === ver.submissionId);
          const isChess = taskType === "chess_tactics";
          const report = !isChess
            ? (submission?.artifact as CompetitorPriceReport | undefined)
            : undefined;
          const chessSol = isChess
            ? (submission?.artifact as ChessTacticsSolution | undefined)
            : undefined;
          const isExpanded = isChess || expandedSubmission === ver.submissionId;

          return (
            <div
              key={ver.id}
              className={`rounded-lg border p-4 space-y-3 ${
                ver.passed
                  ? "border-emerald-500/35 bg-emerald-950/15"
                  : "border-rose-500/35 bg-rose-950/15"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {ver.passed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-400" />
                  )}
                  <span className="text-sm font-semibold text-white">
                    {submission?.providerName ?? ver.providerId}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      ver.passed
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {ver.passed ? "ACCEPTED" : "REJECTED"} · {ver.score}/100
                  </span>
                </div>

                {!isChess && submission && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSubmission(
                        expandedSubmission === submission.id ? null : submission.id
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                  >
                    {expandedSubmission === submission.id
                      ? "Hide Deliverable"
                      : "Inspect Deliverable"}
                    {expandedSubmission === submission.id ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>

              <p className="text-xs text-slate-300">{ver.summary}</p>

              {/* Interactive Chess Board Replay (or compact notation summary in Arena) */}
              {isChess && chessSol && (
                <div
                  className={`grid gap-4 rounded-xl border border-slate-800 bg-slate-950/80 p-4 items-center ${
                    hideEmbeddedBoards ? "grid-cols-1" : "md:grid-cols-12"
                  }`}
                >
                  {!hideEmbeddedBoards && (
                    <div className="md:col-span-5 flex justify-center">
                      <ChessBoard
                        startFen={chessSol.startFen}
                        movesSan={chessSol.movesSan}
                        startAtEnd={ver.passed}
                        theme={boardTheme}
                        is3DView={is3DView}
                        compact
                      />
                    </div>
                  )}
                  <div className={`${hideEmbeddedBoards ? "" : "md:col-span-7"} space-y-2.5 text-xs`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-sky-300">
                        Eval: {chessSol.evaluation}
                      </span>
                      <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                        Line: {chessSol.movesSan.join(" ")}
                      </span>
                    </div>
                    <p className="text-slate-300">{chessSol.explanation}</p>
                    <div className="space-y-1 rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 font-mono text-[11px] text-slate-400">
                      <div className="truncate">
                        <span className="text-slate-500">PGN: </span>
                        <span className="text-slate-200">{chessSol.pgn || "N/A"}</span>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-500">Final FEN: </span>
                        <span className="text-slate-200">{chessSol.resultingFen}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-2 md:grid-cols-2">
                {ver.checks.map((check) => (
                  <div
                    key={check.id}
                    className="rounded-md border border-slate-800/90 bg-slate-950/75 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-200">{check.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          check.passed
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {check.passed ? "PASS" : "FAIL"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">{check.reason}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-2 rounded-md border border-slate-800/80 bg-slate-950/80 p-2.5 font-mono text-[11px] text-slate-400 md:grid-cols-2">
                <div className="truncate">
                  <span className="text-slate-500">Artifact Keccak-256: </span>
                  <span className="text-slate-200">{submission?.artifactHash}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">Evidence Keccak-256: </span>
                  <span className="text-slate-200">{ver.evidenceHash}</span>
                </div>
              </div>

              {!isChess && isExpanded && report && Array.isArray(report.products) && (
                <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950">
                  <div className="border-b border-slate-800 px-3 py-2 text-xs text-slate-300">
                    <span className="font-semibold text-white">Summary: </span>
                    {report.summary}
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2">Vendor</th>
                        <th className="px-3 py-2">Price</th>
                        <th className="px-3 py-2">Source Reference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {report.products.map((p, idx) => (
                        <tr key={`${p.vendor}-${p.name}-${idx}`}>
                          <td className="px-3 py-2 text-slate-200">{p.name}</td>
                          <td className="px-3 py-2 text-slate-400">{p.vendor}</td>
                          <td className="px-3 py-2 font-mono text-emerald-300">
                            {p.price} {p.currency}
                          </td>
                          <td className="px-3 py-2">
                            {p.sourceUrl ? (
                              <a
                                href={p.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                              >
                                {new URL(p.sourceUrl).hostname}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-rose-400">Missing source URL</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
