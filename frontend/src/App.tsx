import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  History as HistoryIcon,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Zap
} from "lucide-react";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import type { Hex, TaskDetailResponse, TaskRecord } from "./lib/types";
import { API_BASE, api, type HealthResponse } from "./lib/api";
import { DesktopNav, type NavTab } from "./components/DesktopNav";
import { BottomNav } from "./components/BottomNav";
import type { BoardTheme } from "./components/BoardThemeBar";
import { ChessArena } from "./components/ChessArena";
import { AboutView } from "./components/AboutView";
import { TaskForm } from "./components/TaskForm";
import { OfferBoard } from "./components/OfferBoard";
import { VerificationPanel } from "./components/VerificationPanel";
import { MandateSigner, SANDBOX_DEMO_ACCOUNT } from "./components/MandateSigner";
import { ReceiptCard } from "./components/ReceiptCard";
import { AuditTimeline } from "./components/AuditTimeline";

const TAB_TO_PATH: Record<NavTab, string> = {
  arena: "/",
  agents: "/agents",
  history: "/history",
  about: "/about"
};

function pathToTab(pathname: string): NavTab {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/agents" || clean === "/pvp") return "agents";
  if (clean === "/history" || clean === "/ledger") return "history";
  if (clean === "/about") return "about";
  return "arena";
}

const STAGES = [
  { key: "created", label: "1. Task Spec" },
  { key: "quoting", label: "2. Quotes" },
  { key: "verified", label: "3. Verification" },
  { key: "mandate_prepared", label: "4. EIP-712 Mandate" },
  { key: "settled", label: "5. HSP Settlement" },
  { key: "attested", label: "6. On-Chain Receipt" }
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

export function App() {
  const { address, isConnected } = useAccount();
  const { connectors, connect } = useConnect();
  const { disconnect } = useDisconnect();

  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    typeof window !== "undefined" ? pathToTab(window.location.pathname) : "arena"
  );

  const [boardTheme, setBoardTheme] = useState<BoardTheme>(() => {
    if (typeof window === "undefined") return "dark";
    const saved = window.localStorage.getItem("chessxu_board_theme");
    if (
      saved === "dark" ||
      saved === "classic-wood" ||
      saved === "modern-neon" ||
      saved === "light"
    ) {
      return saved;
    }
    return "dark";
  });

  const [is3DView, setIs3DView] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const saved = window.localStorage.getItem("chessxu_3d_view");
    if (saved === "true") return true;
    if (saved === "false") return false;
    return window.innerWidth >= 768;
  });

  const [useSandboxSigner, setUseSandboxSigner] = useState(true);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [activeDetail, setActiveDetail] = useState<TaskDetailResponse | null>(null);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [settling, setSettling] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<"all" | "chess_tactics" | "price_report">("all");

  const activePayerAddress: Hex =
    !useSandboxSigner && isConnected && address ? address : SANDBOX_DEMO_ACCOUNT.address;

  const navigate = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const nextPath = TAB_TO_PATH[tab];
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, "", nextPath);
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setActiveTab(pathToTab(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const handleChangeBoardTheme = useCallback((next: BoardTheme) => {
    setBoardTheme(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("chessxu_board_theme", next);
    }
  }, []);

  const handleToggle3DView = useCallback(() => {
    setIs3DView((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("chessxu_3d_view", String(next));
      }
      return next;
    });
  }, []);

  const refreshSidebar = useCallback(async () => {
    try {
      const [h, t] = await Promise.all([api.getHealth(), api.listTasks()]);
      setHealth(h);
      setTasks(t.tasks);
      setBannerError(null);
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Network error";
      const isRemoteHost =
        typeof window !== "undefined" &&
        !["localhost", "127.0.0.1"].includes(window.location.hostname);
      const isLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(API_BASE);

      const apiLabel = API_BASE || (typeof window !== "undefined" ? `${window.location.origin}/api` : "/api");
      if (isRemoteHost && isLocalApi) {
        setBannerError(
          `Backend API URL is not configured for production (still targeting ${API_BASE}). Set VITE_API_BASE_URL and redeploy.`
        );
      } else if (isRemoteHost) {
        setBannerError(
          `ChessXU API (${apiLabel}) unreachable: ${detail}. Check that the Node.js app is running and click Retry.`
        );
      } else {
        setBannerError(
          `API unreachable (${apiLabel}): ${detail}. Start the backend with "npm run dev:backend".`
        );
      }
    }
  }, []);

  useEffect(() => {
    void refreshSidebar();
  }, [refreshSidebar]);

  useEffect(() => {
    if (isConnected) {
      setUseSandboxSigner(false);
    }
  }, [isConnected]);

  const handleConnectWallet = useCallback(() => {
    if (connectors[0]) {
      connect({ connector: connectors[0] });
    }
  }, [connect, connectors]);

  const handleDisconnectWallet = useCallback(() => {
    disconnect();
    setUseSandboxSigner(true);
  }, [disconnect]);

  async function selectTask(taskId: string) {
    setBannerError(null);
    try {
      const detail = await api.getTask(taskId);
      setActiveDetail(detail);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to load task");
    }
  }

  async function handleCreateTask(payload: Parameters<typeof api.createTask>[0]) {
    setBannerError(null);
    setSubmittingTask(true);
    try {
      const detail = await api.createTask(payload);
      setActiveDetail(detail);
      await refreshSidebar();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to create task");
    } finally {
      setSubmittingTask(false);
    }
  }

  async function handleSettle(mandateId: string, signature: Hex) {
    if (!activeDetail) return;
    setBannerError(null);
    setSettling(true);
    try {
      const updated = await api.settleTask(activeDetail.task.id, mandateId, signature);
      setActiveDetail(updated);
      await refreshSidebar();
    } finally {
      setSettling(false);
    }
  }

  async function handleAttest() {
    if (!activeDetail) return;
    const updated = await api.attestTask(activeDetail.task.id);
    setActiveDetail(updated);
    await refreshSidebar();
  }

  const walletLabel =
    isConnected && !useSandboxSigner && address
      ? `${address.slice(0, 6)}…${address.slice(-4)}`
      : "Demo Signer";

  const currentStage = stageIndex(activeDetail?.task.status);
  const filteredLedgerTasks = tasks.filter(
    (t) => ledgerFilter === "all" || t.taskType === ledgerFilter
  );

  return (
    <div className="flex min-h-[100dvh] flex-col bg-slate-950 text-white">
      {/* Desktop Top Navigation (ChessXU Frosted Glass Bar) */}
      <DesktopNav
        activeTab={activeTab}
        onSelectTab={navigate}
        health={health}
        walletLabel={walletLabel}
        isWalletConnected={isConnected && !useSandboxSigner}
        onConnectWallet={handleConnectWallet}
        onDisconnectWallet={handleDisconnectWallet}
      />

      {/* Main Routed Content */}
      <div className="flex flex-1 flex-col">
        {activeTab === "arena" && (
          <ChessArena
            health={health}
            bannerError={bannerError}
            tasks={tasks}
            activeDetail={activeDetail}
            payerAddress={activePayerAddress}
            isWalletConnected={isConnected}
            usingSandboxSigner={useSandboxSigner}
            submittingTask={submittingTask}
            settling={settling}
            boardTheme={boardTheme}
            onChangeBoardTheme={handleChangeBoardTheme}
            is3DView={is3DView}
            onToggle3DView={handleToggle3DView}
            onConnectWallet={handleConnectWallet}
            onDisconnectWallet={handleDisconnectWallet}
            onNavigate={navigate}
            onRefresh={refreshSidebar}
            onSelectTask={selectTask}
            onCreateTask={handleCreateTask}
            onSettle={handleSettle}
            onAttest={handleAttest}
          />
        )}

        {activeTab === "agents" && (
          <div className="mx-auto w-full max-w-[1280px] flex-1 space-y-5 px-4 pb-24 pt-4 md:px-6 md:pb-10">
            {/* Agents View Header */}
            <div className="relative overflow-hidden rounded-xl border border-white/10 bg-white/5 px-4 py-3 shadow-lg backdrop-blur-xl">
              <div className="pointer-events-none absolute -left-8 -top-8 h-24 w-24 rounded-full bg-purple-500/15 blur-xl" />
              <div className="relative flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Zap className="h-5 w-5 text-indigo-400" />
                  <div>
                    <h1 className="text-base font-black tracking-tight text-white md:text-lg">
                      Dual-Mode A2A Agent Console
                    </h1>
                    <p className="text-xs text-slate-400">
                      Create Chess Tactics Proofs or Competitor Price Reports, compare offers, and
                      sign EIP-712 HSP mandates.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("arena")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/30 bg-gradient-to-r from-purple-600 to-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-md hover:from-purple-500 hover:to-indigo-500"
                >
                  ♟️ Open 3D Chess Arena
                </button>
              </div>
            </div>

            {bannerError && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{bannerError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshSidebar()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-100 hover:bg-rose-500/30"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              </div>
            )}

            {activeDetail && (
              <div className="card-surface px-4 py-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {STAGES.map((stage, idx) => {
                    const done = idx < currentStage || activeDetail.task.status === "attested";
                    const active = idx === currentStage;
                    return (
                      <div
                        key={stage.key}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                          done
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                            : active
                              ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200"
                              : "border-white/5 bg-slate-950/60 text-slate-500"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate font-medium">{stage.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12">
              <aside className="space-y-4 lg:col-span-4 xl:col-span-3">
                <div className="card-surface space-y-3 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Layers className="h-4 w-4 text-indigo-400" />
                      Task Ledger
                    </div>
                    <button
                      type="button"
                      onClick={() => void refreshSidebar()}
                      className="rounded-md border border-white/10 p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                      title="Refresh tasks"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {tasks.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-white/10 p-4 text-center text-xs text-slate-500">
                      No tasks yet. Launch an agent negotiation to watch Provider A fail
                      verification and Provider B earn an HSP payment mandate.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {tasks.map((task) => {
                        const selected = activeDetail?.task.id === task.id;
                        return (
                          <button
                            key={task.id}
                            type="button"
                            onClick={() => void selectTask(task.id)}
                            className={`w-full rounded-lg border p-3 text-left transition ${
                              selected
                                ? "border-indigo-400/50 bg-indigo-500/15"
                                : "border-white/10 bg-slate-950/60 hover:border-white/25"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-white">
                                {task.title}
                              </span>
                              <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                                {task.status}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-400">
                              <span>
                                {task.taskType === "chess_tactics" ? "CHESS · " : "REPORT · "}
                                Cap {task.maxBudget} {task.assetSymbol}
                              </span>
                              <span>{new Date(task.createdAt).toLocaleTimeString()}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </aside>

              <main className="space-y-5 lg:col-span-8 xl:col-span-9">
                <TaskForm
                  payerAddress={activePayerAddress}
                  chainId={health?.chain.chainId ?? 133}
                  assetSymbol={health?.supportedAsset.symbol ?? "USDC"}
                  submitting={submittingTask}
                  boardTheme={boardTheme}
                  is3DView={is3DView}
                  onSubmit={handleCreateTask}
                />

                {activeDetail && (
                  <>
                    <OfferBoard task={activeDetail.task} quotes={activeDetail.quotes} />
                    <VerificationPanel
                      taskType={activeDetail.task.taskType}
                      submissions={activeDetail.submissions}
                      verifications={activeDetail.verifications}
                      boardTheme={boardTheme}
                      is3DView={is3DView}
                    />
                    {activeDetail.mandate && (
                      <MandateSigner
                        task={activeDetail.task}
                        mandate={activeDetail.mandate}
                        usingSandboxWallet={useSandboxSigner || !isConnected}
                        settling={settling}
                        onSettle={handleSettle}
                      />
                    )}
                    <ReceiptCard
                      taskId={activeDetail.task.id}
                      settlement={activeDetail.settlement}
                      receipt={activeDetail.receipt}
                      registryConfigured={Boolean(health?.registryConfigured)}
                      onAttest={handleAttest}
                    />
                    <AuditTimeline events={activeDetail.auditTrail} />
                  </>
                )}
              </main>
            </div>
          </div>
        )}

        {activeTab === "history" && (
          <div className="mx-auto w-full max-w-[1280px] flex-1 space-y-5 px-4 pb-24 pt-4 md:px-6 md:pb-10">
            <div className="relative overflow-hidden rounded-xl border border-white/10 bg-white/5 px-4 py-3 shadow-lg backdrop-blur-xl">
              <div className="relative flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <HistoryIcon className="h-5 w-5 text-emerald-400" />
                  <div>
                    <h1 className="text-base font-black text-white md:text-lg">
                      Verified Task &amp; Receipt Ledger
                    </h1>
                    <p className="text-xs text-slate-400">
                      Auditable history of AI bounties, deterministic proofs, HSP settlements, and
                      HSK Chain attestations.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(["all", "chess_tactics", "price_report"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setLedgerFilter(f)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        ledgerFilter === f
                          ? "border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                          : "border-white/10 bg-slate-950/60 text-slate-400 hover:text-white"
                      }`}
                    >
                      {f === "all" ? "All" : f === "chess_tactics" ? "♟️ Chess" : "📊 Reports"}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => void refreshSidebar()}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </button>
                </div>
              </div>
            </div>

            {filteredLedgerTasks.length === 0 ? (
              <div className="card-surface flex flex-col items-center justify-center p-10 text-center">
                <Sparkles className="h-8 w-8 text-indigo-400" />
                <h2 className="mt-3 text-base font-bold text-white">No recorded bounties yet</h2>
                <p className="mt-1 max-w-md text-xs text-slate-400">
                  Launch a Chess Tactics Proof in the 3D Arena or a Competitor Price Report in the
                  Agent Console to populate the verifiable ledger.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("arena")}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:from-purple-500 hover:to-indigo-500"
                >
                  Open Chess Arena
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {filteredLedgerTasks.map((t) => (
                  <div
                    key={t.id}
                    className="card-surface flex flex-col justify-between gap-3 p-4 transition hover:border-indigo-400/40"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-300">
                          {t.taskType === "chess_tactics" ? "♟️ CHESS PROOF" : "📊 PRICE REPORT"}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            t.status === "attested" || t.status === "settled"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : t.status === "rejected"
                                ? "bg-rose-500/20 text-rose-300"
                                : "bg-sky-500/20 text-sky-300"
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-white">{t.title}</h3>
                      <p className="line-clamp-2 text-xs text-slate-400">{t.prompt}</p>
                    </div>

                    <div className="space-y-2 border-t border-white/10 pt-3">
                      <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                        <span>
                          Cap: <strong className="text-slate-200">{t.maxBudget} {t.assetSymbol}</strong>
                        </span>
                        <span>Chain {t.chainId}</span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await selectTask(t.id);
                            navigate(t.taskType === "chess_tactics" ? "arena" : "agents");
                          }}
                          className="flex-1 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white transition hover:from-purple-500 hover:to-indigo-500"
                        >
                          {t.taskType === "chess_tactics" ? "Replay in Arena" : "Inspect Proof"}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "about" && <AboutView onNavigate={navigate} />}
      </div>

      {/* Mobile Floating Bottom Navigation (ChessXU Signature) */}
      <BottomNav activeTab={activeTab} onSelectTab={navigate} />
    </div>
  );
}
