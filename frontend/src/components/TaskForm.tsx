import { useMemo, useState, type FormEvent } from "react";
import { Chess } from "chess.js";
import { BarChart3, Crown, Play, ShieldAlert, Sparkles } from "lucide-react";
import type { ChessTacticsCriteria, Hex, TaskType } from "../lib/types";
import { CHESS_PUZZLE_PRESETS } from "../lib/chessPresets";
import { ChessBoard } from "./ChessBoard";
import type { BoardTheme } from "./BoardThemeBar";

interface TaskFormProps {
  payerAddress: Hex;
  chainId: number;
  assetSymbol: string;
  submitting: boolean;
  boardTheme?: BoardTheme;
  is3DView?: boolean;
  onSubmit: (payload: {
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
}

const DEFAULT_PRICE_PROMPT =
  "Find a provider to generate a competitor-price report. Pay only after the report includes at least five products, verifiable HTTPS source references, and a valid JSON summary.";

export function TaskForm({
  payerAddress,
  chainId,
  assetSymbol,
  submitting,
  boardTheme = "dark",
  is3DView = false,
  onSubmit
}: TaskFormProps) {
  const [taskType, setTaskType] = useState<TaskType>("chess_tactics");

  // Chess state
  const [activePuzzleId, setActivePuzzleId] = useState(CHESS_PUZZLE_PRESETS[0].id);
  const [chessTitle, setChessTitle] = useState(CHESS_PUZZLE_PRESETS[0].name);
  const [chessPrompt, setChessPrompt] = useState(CHESS_PUZZLE_PRESETS[0].prompt);
  const [fen, setFen] = useState(CHESS_PUZZLE_PRESETS[0].fen);
  const [maxPlies, setMaxPlies] = useState(CHESS_PUZZLE_PRESETS[0].maxPlies);
  const [goal, setGoal] = useState<"checkmate" | "legal_best_line">("checkmate");

  // Price report state
  const [priceTitle, setPriceTitle] = useState("Competitor Cloud Pricing Report");
  const [pricePrompt, setPricePrompt] = useState(DEFAULT_PRICE_PROMPT);
  const [minProducts, setMinProducts] = useState(5);
  const [requireSources, setRequireSources] = useState(true);
  const [requireJsonSummary, setRequireJsonSummary] = useState(true);

  const [maxBudget, setMaxBudget] = useState("1.00");

  const fenValidation = useMemo(() => {
    try {
      new Chess(fen.trim());
      return { valid: true as const };
    } catch (err) {
      return {
        valid: false as const,
        error: err instanceof Error ? err.message : "Invalid FEN"
      };
    }
  }, [fen]);

  function selectPuzzle(puzzleId: string) {
    const preset = CHESS_PUZZLE_PRESETS.find((p) => p.id === puzzleId);
    if (!preset) return;
    setActivePuzzleId(preset.id);
    setChessTitle(preset.name);
    setChessPrompt(preset.prompt);
    setFen(preset.fen);
    setMaxPlies(preset.maxPlies);
    setGoal("checkmate");
    setMaxBudget("1.00");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (taskType === "chess_tactics") {
      if (!fenValidation.valid) return;
      await onSubmit({
        taskType: "chess_tactics",
        title: chessTitle.trim(),
        prompt: chessPrompt.trim(),
        maxBudget: maxBudget.trim(),
        payerAddress,
        chainId,
        chessCriteria: {
          fen: fen.trim(),
          goal,
          maxPlies,
          requireExplanation: true
        }
      });
      return;
    }

    const requiredFields = ["name", "vendor", "price", "currency"];
    if (requireSources) requiredFields.push("sourceUrl");

    await onSubmit({
      taskType: "price_report",
      title: priceTitle.trim(),
      prompt: pricePrompt.trim(),
      maxBudget: maxBudget.trim(),
      payerAddress,
      chainId,
      criteria: {
        minProducts,
        requireSources,
        requireJsonSummary,
        requiredFields
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="card-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Commission Verified AI Task</h2>
          <p className="text-xs text-slate-400">
            One protocol, multiple deterministic verifiers — switch between Chess Tactics Proof and
            Market Research.
          </p>
        </div>

        {/* Dual-Mode Toggle */}
        <div className="inline-flex rounded-xl border border-white/10 bg-slate-950/80 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTaskType("chess_tactics")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
              taskType === "chess_tactics"
                ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Crown className="h-3.5 w-3.5" />
            Chess Tactics Proof
          </button>
          <button
            type="button"
            onClick={() => setTaskType("price_report")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
              taskType === "price_report"
                ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Competitor Price Report
          </button>
        </div>
      </div>

      {taskType === "chess_tactics" ? (
        <div className="grid gap-5 md:grid-cols-12 items-start">
          <div className="md:col-span-5 flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-slate-950/70 p-3.5">
            <ChessBoard startFen={fen} theme={boardTheme} is3DView={is3DView} compact />
            <div className="text-center font-mono text-[10px] text-slate-400">
              {fenValidation.valid ? "Valid FIDE FEN · White to move" : fenValidation.error}
            </div>
          </div>

          <div className="md:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {CHESS_PUZZLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectPuzzle(preset.id)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    activePuzzleId === preset.id && fen === preset.fen
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  {preset.shortLabel}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setMaxBudget("0.35")}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <ShieldAlert className="h-3 w-3" />
                Budget Guard (0.35)
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Bounty Title
                </label>
                <input
                  value={chessTitle}
                  onChange={(e) => setChessTitle(e.target.value)}
                  required
                  minLength={3}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Max Budget ({assetSymbol})
                </label>
                <input
                  value={maxBudget}
                  onChange={(e) => setMaxBudget(e.target.value)}
                  required
                  pattern="^\d+(\.\d{1,6})?$"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 font-mono text-sm text-emerald-300 outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Position FEN (edit or paste any custom position)
              </label>
              <input
                value={fen}
                onChange={(e) => {
                  setActivePuzzleId("custom");
                  setFen(e.target.value);
                }}
                required
                className={`w-full rounded-lg border bg-slate-950/90 px-3 py-2 font-mono text-xs outline-none ${
                  fenValidation.valid
                    ? "border-slate-700 text-sky-300 focus:border-emerald-500"
                    : "border-rose-500 text-rose-300"
                }`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Verification Specification
              </label>
              <textarea
                value={chessPrompt}
                onChange={(e) => setChessPrompt(e.target.value)}
                required
                minLength={10}
                rows={2}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-slate-300">
                  <span>Goal</span>
                  <select
                    value={goal}
                    onChange={(e) => setGoal(e.target.value as "checkmate" | "legal_best_line")}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                  >
                    <option value="checkmate">Verified Checkmate</option>
                    <option value="legal_best_line">Legal Best Line</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 text-slate-300">
                  <span>Max Plies</span>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={maxPlies}
                    onChange={(e) => setMaxPlies(Math.max(1, Number(e.target.value) || 1))}
                    className="w-14 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting || !fenValidation.valid}
                className="inline-flex items-center gap-2 rounded-lg border border-purple-400/35 bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-purple-500/20 transition hover:from-purple-500 hover:to-indigo-500 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                {submitting ? "Solving & Verifying..." : "Launch AI Proof Bounty"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPriceTitle("Competitor Cloud Pricing Report");
                setPricePrompt(DEFAULT_PRICE_PROMPT);
                setMaxBudget("1.00");
                setMinProducts(5);
                setRequireSources(true);
                setRequireJsonSummary(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Demo Preset (1.00)
            </button>
            <button
              type="button"
              onClick={() => {
                setPriceTitle("Strict Budget Cap Test");
                setPricePrompt(DEFAULT_PRICE_PROMPT);
                setMaxBudget("0.35");
                setMinProducts(5);
                setRequireSources(true);
                setRequireJsonSummary(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Budget Guard (0.35)
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">Task Title</label>
              <input
                value={priceTitle}
                onChange={(e) => setPriceTitle(e.target.value)}
                required
                minLength={3}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Max Budget ({assetSymbol})
              </label>
              <input
                value={maxBudget}
                onChange={(e) => setMaxBudget(e.target.value)}
                required
                pattern="^\d+(\.\d{1,6})?$"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 font-mono text-sm text-emerald-300 outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Deliverable Specification
            </label>
            <textarea
              value={pricePrompt}
              onChange={(e) => setPricePrompt(e.target.value)}
              required
              minLength={10}
              rows={2}
              className="w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-slate-300">
                <span>Min Products</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={minProducts}
                  onChange={(e) => setMinProducts(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
                />
              </label>
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireSources}
                  onChange={(e) => setRequireSources(e.target.checked)}
                  className="accent-sky-500"
                />
                Require HTTPS Sources
              </label>
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireJsonSummary}
                  onChange={(e) => setRequireJsonSummary(e.target.checked)}
                  className="accent-sky-500"
                />
                Require JSON Summary
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-emerald-500/20 transition hover:from-emerald-400 hover:to-teal-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {submitting ? "Negotiating & Verifying..." : "Launch Agent Negotiation"}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
