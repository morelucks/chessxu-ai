import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  AlertOctagon,
  ArrowDown,
  BarChart3,
  CheckCircle2,
  Crown,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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

  const [interactiveMoves, setInteractiveMoves] = useState<string[]>([]);
  const [interactiveStatus, setInteractiveStatus] = useState("White to move");
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null);
  const [replayStep, setReplayStep] = useState(0);
  const [detailTab, setDetailTab] = useState<"settlement" | "verification" | "audit">("settlement");

  const mandateSectionRef = useRef<HTMLDivElement | null>(null);

  const scrollToMandate = useCallback(() => {
    setDetailTab("settlement");
    setTimeout(() => {
      mandateSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 40);
  }, []);

  // Automatically pick the most relevant detail tab when a new task loads
  useEffect(() => {
    if (!activeDetail) return;
    if (activeDetail.task.status === "rejected" || !activeDetail.mandate) {
      setDetailTab("verification");
    } else {
      setDetailTab("settlement");
    }
  }, [activeDetail?.task.id, activeDetail?.task.status, activeDetail?.mandate]);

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
  const mandatePendingSign =
    Boolean(activeDetail?.mandate) && activeDetail?.mandate?.status !== "settled";
  const isSettledOrAttested =
    activeDetail?.task.status === "settled" || activeDetail?.task.status === "attested";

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
      <div className="stake-card space-y-3">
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

        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-950/60 px-2.5 py-1.5 text-[11px]">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isSettledOrAttested
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : activeDetail?.task.status === "rejected"
                    ? "bg-rose-400 shadow-[0_0_8px_#fb7185]"
                    : mandatePendingSign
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

        {/* Above-the-Fold Mandate / Receipt Quick Jump */}
        {mandatePendingSign && activeDetail?.mandate && (
          <button
            type="button"
            onClick={scrollToMandate}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-purple-400/40 bg-gradient-to-r from-purple-600 to-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-md shadow-purple-500/20 transition hover:from-purple-500 hover:to-indigo-500"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>
              Sign EIP-712 Mandate ({activeDetail.mandate.humanAmount}{" "}
              {activeDetail.mandate.assetSymbol})
            </span>
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        )}

        {isSettledOrAttested && (
          <button
            type="button"
            onClick={scrollToMandate}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>View HSP Settlement &amp; Receipt</span>
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Mode & Tactical Bounty Launcher */}
      <div className="rounded-xl border border-white/10 bg-slate-900/65 p-3.5 space-y-3 backdrop-blur-md">
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Bounty Controls
          </span>
          <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] text-indigo-300">
            Dual-Mode A2A
          </span>
        </div>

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

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            <span>Max Budget ({assetSymbol})</span>
            <button
              type="button"
              onClick={loadBudgetGuardPreset}
              className="text-amber-300 underline underline-offset-2 hover:text-amber-200"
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

        <button
          type="button"
          disabled={submittingTask || !fenValidation.valid}
          onClick={() => void handleLaunchChessBounty()}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 px-3 py-2.5 text-xs font-bold text-white shadow-lg shadow-purple-600/25 transition hover:from-purple-500 hover:to-indigo-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Zap className="h-3.5 w-3.5" />
          {submittingTask ? "Agents Competing & Verifying..." : "Launch AI Proof Bounty"}
        </button>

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

      {/* Competing Providers Board Switcher */}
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
                  <div className="flex min-w-0 items-center gap-2">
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
      {/* Compact Top Area: Mobile Brand Bar (md:hidden) + 1-Line Protocol Thesis Strip */}
      <div className="z-10 mx-auto w-full max-w-[1280px] flex-shrink-0 space-y-2 px-4 pt-3 md:px-6 md:pt-3.5">
        {/* Mobile-Only Brand & Wallet Bar (DesktopNav covers desktop) */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 backdrop-blur-xl md:hidden">
          <button
            type="button"
            onClick={() => onNavigate("about")}
            className="flex items-center gap-1.5 text-sm font-black tracking-tight text-white"
          >
            <span>♟️</span>
            <span>ChessXU AI</span>
          </button>

          <div className="flex items-center gap-2">
            {health && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                HSK {health.chain.chainId}
              </span>
            )}
            {!isWalletConnected || usingSandboxSigner ? (
              <button
                type="button"
                onClick={onConnectWallet}
                className="rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                ⚡ Connect
              </button>
            ) : (
              <button
                type="button"
                onClick={onDisconnectWallet}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 font-mono text-[10px] text-emerald-300"
              >
                {payerAddress.slice(0, 6)}…
                <LogOut className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* 1-Line Verified A2A Protocol Strip (Communicates the Hackathon Thesis Instantly) */}
        <div className="relative overflow-hidden rounded-xl border border-indigo-500/20 bg-gradient-to-r from-indigo-950/60 via-slate-900/75 to-emerald-950/40 px-3.5 py-2 backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 font-semibold text-slate-200">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span>Verify the work. Authorize the spend. Settle on-chain.</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <span
                className={`rounded-full border px-2 py-0.5 ${
                  activeDetail
                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                    : "border-white/10 bg-white/5 text-slate-300"
                }`}
              >
                1. Post Bounty
              </span>
              <span className="text-slate-600">→</span>
              <span
                className={`rounded-full border px-2 py-0.5 ${
                  activeDetail?.task.status === "rejected"
                    ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                    : currentStage >= 3
                      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                      : "border-white/10 bg-white/5 text-slate-300"
                }`}
              >
                2. FIDE Verifier Blocks Hallucinations
              </span>
              <span className="text-slate-600">→</span>
              {mandatePendingSign ? (
                <button
                  type="button"
                  onClick={scrollToMandate}
                  className="inline-flex items-center gap-1 rounded-full border border-sky-400/50 bg-sky-500/20 px-2.5 py-0.5 font-bold text-sky-200 transition hover:bg-sky-500/30 animate-pulse"
                >
                  3. Sign EIP-712 Mandate ↓
                </button>
              ) : (
                <span
                  className={`rounded-full border px-2 py-0.5 ${
                    isSettledOrAttested
                      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                      : "border-white/10 bg-white/5 text-slate-300"
                  }`}
                >
                  3. EIP-712 HSP Settle
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Production-Aware API Status Banner */}
        {bannerError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 backdrop-blur-md">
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
        <main className="flex min-w-0 flex-1 flex-col items-center gap-5 px-0 py-1 md:px-5 md:py-2">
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

              {mandatePendingSign && activeDetail?.mandate ? (
                <button
                  type="button"
                  onClick={scrollToMandate}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-purple-400/40 bg-gradient-to-r from-purple-600 to-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-md transition hover:from-purple-500 hover:to-indigo-500"
                >
                  <KeyRound className="h-3 w-3" />
                  Sign {activeDetail.mandate.humanAmount} {activeDetail.mandate.assetSymbol} ↓
                </button>
              ) : (
                <div className="shrink-0 rounded-lg border border-white/10 bg-slate-950/80 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-indigo-300">
                  {isShowingProof
                    ? `Ply ${replayStep}/${displayMoves.length}`
                    : interactiveStatus}
                </div>
              )}
            </div>

            {/* Mobile Controls (below board on < md) */}
            <div className="mt-1 md:hidden">{controlsPanel}</div>
          </div>

          {/* Compact Tabbed Post-Launch Protocol Workspace below Board */}
          {activeDetail ? (
            <div ref={mandateSectionRef} className="w-full space-y-4">
              {/* Lifecycle Progress + Detail Sub-Tabs */}
              <div className="card-surface p-3 space-y-3">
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

                <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setDetailTab("settlement")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      detailTab === "settlement"
                        ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm"
                        : "border border-white/10 bg-slate-950/60 text-slate-300 hover:text-white"
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Settlement &amp; Receipt
                    {mandatePendingSign && (
                      <span className="h-2 w-2 rounded-full bg-amber-300 animate-pulse" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab("verification")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      detailTab === "verification"
                        ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm"
                        : "border border-white/10 bg-slate-950/60 text-slate-300 hover:text-white"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Quotes &amp; Verifier ({activeDetail.quotes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab("audit")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      detailTab === "audit"
                        ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm"
                        : "border border-white/10 bg-slate-950/60 text-slate-300 hover:text-white"
                    }`}
                  >
                    Audit Trail ({activeDetail.auditTrail.length})
                  </button>
                </div>
              </div>

              {detailTab === "settlement" && (
                <div className="space-y-4">
                  {activeDetail.mandate ? (
                    <MandateSigner
                      task={activeDetail.task}
                      mandate={activeDetail.mandate}
                      usingSandboxWallet={usingSandboxSigner || !isWalletConnected}
                      settling={settling}
                      onSettle={onSettle}
                    />
                  ) : (
                    <div className="card-surface border-amber-500/30 p-4 text-xs text-amber-200">
                      No payment mandate was prepared because spending policy or deterministic
                      verification blocked all provider quotes. Inspect the{" "}
                      <button
                        type="button"
                        onClick={() => setDetailTab("verification")}
                        className="font-bold underline"
                      >
                        Quotes &amp; Verifier
                      </button>{" "}
                      tab for details.
                    </div>
                  )}

                  <ReceiptCard
                    taskId={activeDetail.task.id}
                    settlement={activeDetail.settlement}
                    receipt={activeDetail.receipt}
                    registryConfigured={Boolean(health?.registryConfigured)}
                    onAttest={onAttest}
                  />
                </div>
              )}

              {detailTab === "verification" && (
                <div className="space-y-4">
                  <OfferBoard task={activeDetail.task} quotes={activeDetail.quotes} />
                  <VerificationPanel
                    taskType={activeDetail.task.taskType}
                    submissions={activeDetail.submissions}
                    verifications={activeDetail.verifications}
                    boardTheme={boardTheme}
                    is3DView={is3DView}
                    hideEmbeddedBoards
                  />
                </div>
              )}

              {detailTab === "audit" && <AuditTimeline events={activeDetail.auditTrail} />}
            </div>
          ) : (
            <div className="w-full max-w-[540px] rounded-xl border border-indigo-500/20 bg-gradient-to-br from-indigo-950/40 via-slate-900/70 to-slate-950/80 p-4 text-center backdrop-blur-md">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                <Sparkles className="h-3.5 w-3.5" />
                Live A2A Verification Demo — Zero Hallucination Payouts
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Play moves directly on the 3D board or click{" "}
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
