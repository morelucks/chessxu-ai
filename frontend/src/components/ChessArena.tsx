import { useCallback, useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import {
  AlertOctagon,
  BarChart3,
  CheckCircle2,
  Crown,
  LogOut,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Zap
} from "lucide-react";
import type {
  ChessTacticsCriteria,
  ChessTacticsSolution,
  Hex,
  TaskDetailResponse,
  TaskRecord,
  TaskType
} from "../lib/types";
import type { HealthResponse } from "../lib/api";
import { CHESS_PUZZLE_PRESETS } from "../lib/chessPresets";
import { BoardThemeBar, type BoardTheme } from "./BoardThemeBar";
import { ChessBoard } from "./ChessBoard";
import { MoveHistorySidebar } from "./MoveHistorySidebar";
import { OfferBoard } from "./OfferBoard";
import { VerificationPanel } from "./VerificationPanel";
import { MandateSigner } from "./MandateSigner";
import { ReceiptCard } from "./ReceiptCard";
import { AuditTimeline } from "./AuditTimeline";
import type { NavTab } from "./DesktopNav";

const STANDARD_START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const STAGES = [
  { key: "created", label: "1. Spec" },
  { key: "quoting", label: "2. Quotes" },
  { key: "verified", label: "3. Verify" },
  { key: "mandate_prepared", label: "4. EIP-712" },
  { key: "settled", label: "5. HSP Pay" },
  { key: "attested", label: "6. On-Chain" }
] as const;

function stageIndex(status?: TaskRecord["status"]): number {
  switch (status) {
    case "created":
      return 0;
    case "quoting":
    case "verifying":
      return 1;
    case "verified":
    case "rejected":
      return 2;
    case "mandate_prepared":
      return 3;
    case "settling":
    case "settled":
      return 4;
    case "attested":
      return 5;
    default:
      return -1;
  }
}

interface ChessArenaProps {
  mode: "arena" | "puzzle";
  health: HealthResponse | null;
  bannerError: string | null;
  tasks: TaskRecord[];
  activeDetail: TaskDetailResponse | null;
  payerAddress: Hex;
  isWalletConnected: boolean;
  usingSandboxSigner: boolean;
  submittingTask: boolean;
  settling: boolean;
  boardTheme: BoardTheme;
  onChangeBoardTheme: (theme: BoardTheme) => void;
  is3DView: boolean;
  onToggle3DView: () => void;
  onConnectWallet: () => void;
  onDisconnectWallet: () => void;
  onNavigate: (tab: NavTab) => void;
  onRefresh: () => Promise<void>;
  onSelectTask: (taskId: string) => Promise<void>;
  onCreateTask: (payload: {
    taskType: TaskType;
    title: string;
    prompt: string;
    maxBudget: string;
    payerAddress: Hex;
    chainId: number;
    criteria?: {
      minProducts: number;
      requireSources: boolean;
      requireJsonSummary: boolean;
      requiredFields: string[];
    };
    chessCriteria?: ChessTacticsCriteria;
  }) => Promise<void>;
  onSettle: (mandateId: string, signature: Hex) => Promise<void>;
  onAttest: () => Promise<void>;
}

export function ChessArena({
  mode,
  health,
  bannerError,
  tasks,
  activeDetail,
  payerAddress,
  isWalletConnected,
  usingSandboxSigner,
  submittingTask,
  settling,
  boardTheme,
  onChangeBoardTheme,
  is3DView,
  onToggle3DView,
  onConnectWallet,
  onDisconnectWallet,
  onNavigate,
  onRefresh,
  onSelectTask,
  onCreateTask,
  onSettle,
  onAttest
}: ChessArenaProps) {
  const defaultPreset = CHESS_PUZZLE_PRESETS[0];
  const [selectedPresetId, setSelectedPresetId] = useState<string>(defaultPreset.id);
  const [fen, setFen] = useState(defaultPreset.fen);
  const [maxPlies, setMaxPlies] = useState(defaultPreset.maxPlies);
  const [title, setTitle] = useState(defaultPreset.name);
  const [prompt, setPrompt] = useState(defaultPreset.prompt);
  const [maxBudget, setMaxBudget] = useState("1.00");
  const [showCustomFen, setShowCustomFen] = useState(false);

  // Interactive sandbox moves when no AI chess task is selected
  const [interactiveMoves, setInteractiveMoves] = useState<string[]>([]);
  const [interactiveStatus, setInteractiveStatus] = useState("White to move");

  // Which provider submission is displayed on the main Arena board
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null);
  const [replayStep, setReplayStep] = useState(0);

  // Derive active chess task data if current activeDetail is chess_tactics
  const activeChessTask = activeDetail?.task.taskType === "chess_tactics" ? activeDetail : null;

  const chessSubmissions = useMemo(() => {
    if (!activeChessTask) return [];
    return activeChessTask.submissions.map((sub) => {
      const ver = activeChessTask.verifications.find((v) => v.submissionId === sub.id);
      return {
        submission: sub,
        verification: ver,
        solution: sub.artifact as ChessTacticsSolution
      };
    });
  }, [activeChessTask]);

  // Default to the passed provider submission (Provider B) when a new chess task loads
  useEffect(() => {
    if (chessSubmissions.length === 0) {
      setSelectedSubmissionId(null);
      setReplayStep(0);
      return;
    }
    const passed = chessSubmissions.find((c) => c.verification?.passed);
    const initial = passed ?? chessSubmissions[0];
    setSelectedSubmissionId(initial.submission.id);
    setReplayStep(initial.verification?.passed ? initial.solution.movesSan.length : 0);
  }, [activeChessTask?.task.id, chessSubmissions.length]);

  const activeBoardEntry = useMemo(() => {
    if (chessSubmissions.length === 0) return null;
    return (
      chessSubmissions.find((c) => c.submission.id === selectedSubmissionId) ?? chessSubmissions[0]
    );
  }, [chessSubmissions, selectedSubmissionId]);

  const fenValidation = useMemo(() => {
    try {
      const g = new Chess(fen.trim());
      return { valid: true, turn: g.turn() === "w" ? "White" : "Black" };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "Invalid FEN"
      };
    }
  }, [fen]);

  const handleInteractiveChange = useCallback(
    (moves: string[], _newFen: string, statusText: string) => {
      setInteractiveMoves(moves);
      setInteractiveStatus(statusText);
    },
    []
  );

  function selectPreset(presetId: string) {
    setSelectedSubmissionId(null);
    setInteractiveMoves([]);
    if (presetId === "standard") {
      setSelectedPresetId("standard");
      setFen(STANDARD_START_FEN);
      setMaxPlies(3);
      setTitle("Free Play — Standard Arena");
      setPrompt(
        "Play interactively against the local defender or select a Mate-in-1 / Mate-in-2 tactical puzzle to launch an AI Proof Bounty."
      );
      return;
    }
    const preset = CHESS_PUZZLE_PRESETS.find((p) => p.id === presetId) ?? defaultPreset;
    setSelectedPresetId(preset.id);
    setFen(preset.fen);
    setMaxPlies(preset.maxPlies);
    setTitle(preset.name);
    setPrompt(preset.prompt);
    setMaxBudget("1.00");
  }

  function loadBudgetGuardPreset() {
    selectPreset(defaultPreset.id);
    setTitle("Budget Guard — Opera Mate (Cap 0.35)");
    setMaxBudget("0.35");
  }

  async function handleLaunchChessBounty() {
    if (!fenValidation.valid) return;
    const launchFen = selectedPresetId === "standard" ? defaultPreset.fen : fen.trim();
    const launchTitle =
      selectedPresetId === "standard" ? defaultPreset.name : title.trim() || "Chess Tactics Bounty";
    const launchPrompt =
      selectedPresetId === "standard" ? defaultPreset.prompt : prompt.trim();

    await onCreateTask({
      taskType: "chess_tactics",
      title: launchTitle,
      prompt: launchPrompt,
      maxBudget: maxBudget.trim(),
      payerAddress,
      chainId: health?.chain.chainId ?? 133,
      chessCriteria: {
        fen: launchFen,
        goal: "checkmate",
        maxPlies,
        requireExplanation: true
      }
    });
  }

  async function handleLaunchPriceReportDemo() {
    await onCreateTask({
      taskType: "price_report",
      title: "Competitor Cloud Pricing Report",
      prompt:
        "Generate a competitor-price report with at least 5 products, verified source URLs, and a valid JSON summary.",
      maxBudget: "1.00",
      payerAddress,
      chainId: health?.chain.chainId ?? 133,
      criteria: {
        minProducts: 5,
        requireSources: true,
        requireJsonSummary: true,
        requiredFields: ["name", "vendor", "price", "currency", "sourceUrl"]
      }
    });
    onNavigate("agents");
  }

  const assetSymbol = health?.supportedAsset.symbol ?? "USDC";
  const currentStage = stageIndex(activeDetail?.task.status);
  const displayFen = activeBoardEntry ? activeBoardEntry.solution.startFen : fen;
  const displayMoves = activeBoardEntry ? activeBoardEntry.solution.movesSan : [];
  const isShowingProof = Boolean(activeBoardEntry);

  // Determine illegal move SAN if provider failed chess legality
  const illegalMoveSan = useMemo(() => {
    if (!activeBoardEntry || activeBoardEntry.verification?.passed) return undefined;
    try {
      const g = new Chess(activeBoardEntry.solution.startFen);
      for (const san of activeBoardEntry.solution.movesSan) {
        try {
          if (!g.move(san)) return san;
        } catch {
          return san;
        }
      }
    } catch {
      return undefined;
    }
    return undefined;
  }, [activeBoardEntry]);

  // Opponent header profile
  const opponentAvatarSrc = activeBoardEntry
    ? activeBoardEntry.verification?.passed
      ? "/avatars/wizard-gm.png"
      : "/avatars/bot-king.png"
    : "/avatars/wizard-gm.png";

  const opponentName = activeBoardEntry
    ? activeBoardEntry.submission.providerName
    : selectedPresetId === "standard"
      ? "ChessXU AI Defender"
      : "Competing AI Solvers";

  const opponentSub = activeBoardEntry
    ? activeBoardEntry.verification?.passed
      ? `Verified FIDE Mate • Score ${activeBoardEntry.verification.score}/100`
      : `Rejected Hallucination • Score ${activeBoardEntry.verification?.score ?? 0}/100`
    : selectedPresetId === "standard"
      ? "Click any White piece to move • Auto-reply Black"
      : "BlitzLLM (0.40) vs GrandmasterVerify (0.60)";

  // Reusable Controls Panel (Desktop Left Sidebar + Mobile Below Board)
  const controlsPanel = (
    <div className="flex flex-col gap-3.5">
      {/* ChessXU Stake / Bounty Card */}
      <div className="stake-card">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-500 text-white shadow-lg shadow-blue-500/25">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {activeDetail?.mandate ? "Approved HSP Mandate" : "Bounty Spending Cap"}
            </div>
            <div className="font-mono text-xl font-black text-white">
              {activeDetail?.mandate
                ? `${activeDetail.mandate.humanAmount} ${activeDetail.mandate.assetSymbol}`
                : `${maxBudget || "1.00"} ${assetSymbol}`}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-lg border border-white/10 bg-slate-950/60 px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                activeDetail?.task.status === "attested" ||
                activeDetail?.task.status === "settled"
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : activeDetail?.task.status === "rejected"
                    ? "bg-rose-400 shadow-[0_0_8px_#fb7185]"
                    : activeDetail?.task.status === "mandate_prepared"
                      ? "bg-sky-400 shadow-[0_0_8px_#38bdf8] animate-pulse"
                      : "bg-indigo-400 shadow-[0_0_8px_#818cf8]"
              }`}
            />
            <span className="font-semibold capitalize text-slate-200">
              {activeDetail ? activeDetail.task.status.replace(/_/g, " ") : "Ready for Proof"}
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            {health ? `Chain ${health.chain.chainId}` : "HSK 133"}
          </span>
        </div>
      </div>

      {/* Mode & Tactical Bounty Launcher */}
      <div className="rounded-xl border border-white/10 bg-slate-900/65 p-3.5 space-y-3 backdrop-blur-md">
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Arena Controls
          </span>
          <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] text-indigo-300">
            {mode === "puzzle" ? "Puzzle Lab" : "Dual-Mode"}
          </span>
        </div>

        {/* Puzzle Presets */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Select Position / Puzzle
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {CHESS_PUZZLE_PRESETS.map((p) => {
              const active = selectedPresetId === p.id && !isShowingProof;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPreset(p.id)}
                  className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-semibold transition ${
                    active
                      ? "border-purple-400/50 bg-gradient-to-r from-purple-600/80 to-indigo-600/80 text-white shadow-md shadow-purple-500/20"
                      : "border-white/10 bg-slate-950/60 text-slate-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  {p.shortLabel}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => selectPreset("standard")}
              className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-semibold transition ${
                selectedPresetId === "standard" && !isShowingProof
                  ? "border-emerald-400/50 bg-gradient-to-r from-emerald-600/80 to-teal-600/80 text-white shadow-md"
                  : "border-white/10 bg-slate-950/60 text-slate-300 hover:border-white/25 hover:text-white"
              }`}
            >
              ♟️ Free Play
            </button>
          </div>
        </div>

        {/* Budget Cap & Guard */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            <span>Max Budget ({assetSymbol})</span>
            <button
              type="button"
              onClick={loadBudgetGuardPreset}
              className="text-amber-300 hover:text-amber-200 underline underline-offset-2"
            >
              Test 0.35 Cap Guard
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5 font-mono text-xs text-white focus:border-indigo-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowCustomFen((v) => !v)}
              className="shrink-0 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              {showCustomFen ? "Hide FEN" : "FEN"}
            </button>
          </div>
        </div>

        {showCustomFen && (
          <div className="space-y-1">
            <input
              type="text"
              value={fen}
              onChange={(e) => {
                setSelectedSubmissionId(null);
                setSelectedPresetId("custom");
                setFen(e.target.value);
              }}
              placeholder="Paste any valid FEN string..."
              className="w-full rounded-lg border border-white/10 bg-slate-950/90 px-2.5 py-1.5 font-mono text-[11px] text-indigo-200 focus:border-indigo-400 focus:outline-none"
            />
            <div className="text-[10px]">
              {fenValidation.valid ? (
                <span className="text-emerald-400">Valid FEN • {fenValidation.turn} to move</span>
              ) : (
                <span className="text-rose-400">{fenValidation.error}</span>
              )}
            </div>
          </div>
        )}

        {/* Primary Launch CTA */}
        <button
          type="button"
          disabled={submittingTask || !fenValidation.valid}
          onClick={() => void handleLaunchChessBounty()}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 px-3 py-2.5 text-xs font-bold text-white shadow-lg shadow-purple-600/25 transition hover:from-purple-500 hover:to-indigo-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Zap className="h-3.5 w-3.5" />
          {submittingTask ? "Agents Competing & Verifying..." : "Launch AI Proof Bounty"}
        </button>

        {/* Secondary Dual-Mode Demo CTA */}
        <button
          type="button"
          disabled={submittingTask}
          onClick={() => void handleLaunchPriceReportDemo()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
        >
          <BarChart3 className="h-3.5 w-3.5 text-sky-400" />
          Switch to Competitor Price Report
        </button>
      </div>

      {/* Competing Providers Board Switcher (once a chess task has results) */}
      {chessSubmissions.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-slate-900/65 p-3.5 space-y-2 backdrop-blur-md">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Inspect Agent Proofs on Board
          </div>
          <div className="space-y-1.5">
            {chessSubmissions.map(({ submission, verification, solution }) => {
              const selected = activeBoardEntry?.submission.id === submission.id;
              const passed = Boolean(verification?.passed);
              return (
                <button
                  key={submission.id}
                  type="button"
                  onClick={() => {
                    setSelectedSubmissionId(submission.id);
                    setReplayStep(passed ? solution.movesSan.length : 0);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border p-2.5 text-left transition ${
                    selected
                      ? passed
                        ? "border-emerald-400/60 bg-emerald-500/15"
                        : "border-rose-400/60 bg-rose-500/15"
                      : "border-white/10 bg-slate-950/60 hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={passed ? "/avatars/wizard-gm.png" : "/avatars/bot-king.png"}
                      alt={submission.providerName}
                      className="h-7 w-7 rounded-md border border-white/15 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-white">
                        {submission.providerName}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-400">
                        {solution.movesSan.join(" ")}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      passed
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {passed ? "PASS" : "BLOCKED"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Recent Ledger */}
      <div className="rounded-xl border border-white/10 bg-slate-900/65 p-3.5 space-y-2 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Recent Bounties ({tasks.length})
          </span>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            title="Refresh tasks"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {tasks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-white/10 p-3 text-center text-[11px] text-slate-500">
            No runs yet — click &ldquo;Launch AI Proof Bounty&rdquo; above.
          </p>
        ) : (
          <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
            {tasks.slice(0, 6).map((t) => {
              const selected = activeDetail?.task.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void onSelectTask(t.id)}
                  className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                    selected
                      ? "border-indigo-400/50 bg-indigo-500/15"
                      : "border-white/5 bg-slate-950/60 hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[11px] font-semibold text-white">{t.title}</span>
                    <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-slate-300">
                      {t.status}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span>
                      {t.taskType === "chess_tactics" ? "♟️ CHESS" : "📊 REPORT"} · {t.maxBudget}{" "}
                      {t.assetSymbol}
                    </span>
                    <span>{new Date(t.createdAt).toLocaleTimeString()}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col">
      {/* Unified Single Glass Header Section (ChessScreen / PuzzleScreen Signature) */}
      <div className="z-10 mx-auto w-full max-w-[1280px] flex-shrink-0 px-4 pt-3 md:px-6 md:pt-4">
        <div className="relative w-full overflow-hidden rounded-xl border border-white/10 bg-white/5 shadow-lg backdrop-blur-xl">
          <div
            className={`pointer-events-none absolute -left-10 -top-10 h-24 w-24 rounded-full blur-xl ${
              mode === "puzzle" ? "bg-amber-500/15" : "bg-blue-500/15"
            }`}
          />

          <div className="relative flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
            {/* Left: Brand Title & Network Pill */}
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate("about")}
                className="group flex flex-shrink-0 items-center gap-1.5 text-base font-black leading-none tracking-tight text-white drop-shadow-md transition-colors hover:text-indigo-300 md:text-lg"
                title="About ChessXU AI"
              >
                <span className="text-base transition-transform group-hover:scale-110">
                  {mode === "puzzle" ? "🧩" : "♟️"}
                </span>
                <span>{mode === "puzzle" ? "Puzzle Lab" : "ChessXU AI"}</span>
              </button>

              <div className="h-4 w-px flex-shrink-0 bg-white/10" />

              {mode === "puzzle" ? (
                <div className="flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300">
                  <span className="flex h-2 w-2 animate-pulse rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]" />
                  <span className="truncate">
                    {maxPlies <= 1 ? "Mate in 1" : "Mate in 2"} • White to move
                  </span>
                </div>
              ) : health ? (
                <div className="flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                  <span className="flex h-2 w-2 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
                  <span>{health.chain.name}</span>
                  <span className="hidden font-mono text-[10px] font-normal text-emerald-400/85 sm:inline">
                    • HSP {health.hspMode} • {payerAddress.slice(0, 6)}…{payerAddress.slice(-4)}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300">
                  <span className="flex h-2 w-2 animate-pulse rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]" />
                  <span>API Connecting</span>
                </div>
              )}
            </div>

            {/* Right: Actions */}
            <div className="flex flex-shrink-0 items-center gap-2">
              {!isWalletConnected || usingSandboxSigner ? (
                <button
                  type="button"
                  onClick={onConnectWallet}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-md transition hover:from-emerald-400 hover:to-teal-400 hover:shadow-emerald-500/25 active:scale-95"
                >
                  <span className="text-[11px]">⚡</span>
                  Connect Wallet
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onDisconnectWallet}
                  className="group flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-mono text-slate-300 transition hover:border-rose-500/35 hover:bg-white/10 hover:text-rose-300 active:scale-95"
                  title="Disconnect Wallet"
                >
                  <span>
                    {payerAddress.slice(0, 6)}…{payerAddress.slice(-4)}
                  </span>
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate(mode === "puzzle" ? "arena" : "agents")}
                className="flex items-center gap-1.5 rounded-lg border border-purple-400/30 bg-gradient-to-r from-purple-600 to-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-md transition-all hover:from-purple-500 hover:to-indigo-500 hover:shadow-[0_0_15px_rgba(139,92,246,0.45)] active:scale-95"
              >
                {mode === "puzzle" ? (
                  <>
                    <Play className="h-3 w-3 fill-current" />
                    Arena
                  </>
                ) : (
                  <>
                    <Swords className="h-3.5 w-3.5" />
                    Agents
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Production-Aware API Status Banner */}
        {bannerError && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{bannerError}</span>
            </div>
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-100 hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Main 3-Column ChessXU Arena Layout */}
      <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-4 pb-24 pt-3 md:flex-row md:px-6 md:pb-8">
        {/* Left Sidebar — Desktop Controls & Bounty Stake Card */}
        <aside className="hidden w-80 flex-shrink-0 flex-col border-r border-slate-800/80 bg-slate-900/35 p-4 backdrop-blur-md md:flex">
          {controlsPanel}
        </aside>

        {/* Center Main Stage — Chessboard + Player Cards + Live Verification/Settlement Flow */}
        <main className="flex min-w-0 flex-1 flex-col items-center gap-5 px-0 py-1 md:px-5 md:py-3">
          <div className="flex w-full max-w-[540px] flex-col gap-2.5">
            {/* Top Row: Opponent / AI Agent Card + 3D & Board Theme Selector */}
            <div className="flex flex-wrap items-stretch gap-2 sm:flex-nowrap">
              <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/70 p-2.5 shadow-md backdrop-blur-md">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-slate-800 shadow-inner">
                    <img
                      src={opponentAvatarSrc}
                      alt={opponentName}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-white md:text-sm">
                      {opponentName}
                    </div>
                    <div className="truncate text-[10px] text-slate-400 md:text-[11px]">
                      {opponentSub}
                    </div>
                  </div>
                </div>

                {activeBoardEntry && (
                  <span
                    className={`shrink-0 rounded-lg border px-2 py-1 font-mono text-[10px] font-bold ${
                      activeBoardEntry.verification?.passed
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                        : "border-rose-400/40 bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {activeBoardEntry.verification?.passed ? (
                      <span className="inline-flex items-center gap-1">
                        <Crown className="h-3 w-3" /> VERIFIED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <AlertOctagon className="h-3 w-3" /> BLOCKED
                      </span>
                    )}
                  </span>
                )}
              </div>

              {/* Signature ChessXU 3D Toggle + 4 Board Theme Swatches */}
              <BoardThemeBar
                theme={boardTheme}
                onChangeTheme={onChangeBoardTheme}
                is3DView={is3DView}
                onToggle3D={onToggle3DView}
              />
            </div>

            {/* The Board Container */}
            <div className="relative flex w-full flex-col items-center justify-center rounded-xl border border-white/10 bg-slate-950/50 p-2.5 shadow-2xl backdrop-blur-md sm:p-3.5">
              <ChessBoard
                startFen={displayFen}
                movesSan={displayMoves}
                theme={boardTheme}
                is3DView={is3DView}
                controlledStep={isShowingProof ? replayStep : undefined}
                onStepChange={isShowingProof ? setReplayStep : undefined}
                interactive={!isShowingProof}
                autoRespondBlack={selectedPresetId === "standard"}
                onInteractiveMovesChange={handleInteractiveChange}
              />
            </div>

            {/* Bottom Row: Buyer / Payer Profile Card */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/70 p-2.5 shadow-md backdrop-blur-md">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-400/30 bg-indigo-500/15 text-lg shadow-inner">
                  ♟️
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-indigo-200 md:text-sm">
                    {isWalletConnected && !usingSandboxSigner
                      ? `${payerAddress.slice(0, 6)}…${payerAddress.slice(-4)}`
                      : "You (Demo Payer)"}
                  </div>
                  <div className="truncate text-[10px] text-slate-400 md:text-[11px]">
                    {health ? health.chain.name : "HSK Chain"} • Cap {maxBudget} {assetSymbol}
                  </div>
                </div>
              </div>

              <div className="shrink-0 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-indigo-300">
                {isShowingProof
                  ? `Ply ${replayStep}/${displayMoves.length}`
                  : interactiveStatus}
              </div>
            </div>

            {/* Mobile Controls (below board on < md, matching ChessGameWrapper.tsx) */}
            <div className="mt-1 md:hidden">{controlsPanel}</div>
          </div>

          {/* Live 6-Stage Protocol Workflow & Settlement Panels below Board */}
          {activeDetail ? (
            <div className="w-full space-y-4">
              {/* 6-Stage Lifecycle Strip */}
              <div className="card-surface px-3.5 py-3">
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {STAGES.map((stage, idx) => {
                    const done = idx < currentStage || activeDetail.task.status === "attested";
                    const active = idx === currentStage;
                    return (
                      <div
                        key={stage.key}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] ${
                          done
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                            : active
                              ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200"
                              : "border-white/5 bg-slate-950/60 text-slate-500"
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span className="truncate font-semibold">{stage.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Mandate Signer first when ready so signing is effortless */}
              {activeDetail.mandate && (
                <MandateSigner
                  task={activeDetail.task}
                  mandate={activeDetail.mandate}
                  usingSandboxWallet={usingSandboxSigner || !isWalletConnected}
                  settling={settling}
                  onSettle={onSettle}
                />
              )}

              <ReceiptCard
                taskId={activeDetail.task.id}
                settlement={activeDetail.settlement}
                receipt={activeDetail.receipt}
                registryConfigured={Boolean(health?.registryConfigured)}
                onAttest={onAttest}
              />

              <OfferBoard task={activeDetail.task} quotes={activeDetail.quotes} />

              <VerificationPanel
                taskType={activeDetail.task.taskType}
                submissions={activeDetail.submissions}
                verifications={activeDetail.verifications}
                boardTheme={boardTheme}
                is3DView={is3DView}
              />

              <AuditTimeline events={activeDetail.auditTrail} />
            </div>
          ) : (
            <div className="w-full max-w-[540px] rounded-xl border border-indigo-500/20 bg-gradient-to-br from-indigo-950/40 via-slate-900/70 to-slate-950/80 p-4 text-center backdrop-blur-md">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                <Sparkles className="h-3.5 w-3.5" />
                Try the Board or Launch a Live AI Proof Bounty
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Click any White piece above to make legal moves right now, or click{" "}
                <span className="font-semibold text-white">Launch AI Proof Bounty</span> to watch{" "}
                <span className="text-rose-300">BlitzLLM (0.40 USDC)</span> get blocked for an
                illegal move while{" "}
                <span className="text-emerald-300">GrandmasterVerify (0.60 USDC)</span> earns an
                EIP-712 HSP payment mandate.
              </p>
            </div>
          )}
        </main>

        {/* Right Sidebar — ChessXU Move History & Deterministic Verifier Proof */}
        <aside className="hidden w-72 flex-shrink-0 border-l border-slate-700/70 bg-slate-800/25 p-4 backdrop-blur-md lg:flex lg:flex-col">
          <MoveHistorySidebar
            movesSan={isShowingProof ? displayMoves : interactiveMoves}
            activeStep={isShowingProof ? replayStep : interactiveMoves.length}
            onSelectStep={(s) => {
              if (isShowingProof) setReplayStep(s);
            }}
            activeProviderLabel={
              activeBoardEntry
                ? activeBoardEntry.submission.providerName
                : interactiveMoves.length > 0
                  ? "Interactive Sandbox"
                  : undefined
            }
            activeVerification={activeBoardEntry?.verification}
            illegalMoveSan={illegalMoveSan}
          />
        </aside>
      </div>
    </div>
  );
}
