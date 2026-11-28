import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Cpu,
  Layers,
  RefreshCw,
  ShieldCheck,
  Wallet
} from "lucide-react";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import type { Hex, TaskDetailResponse, TaskRecord } from "./lib/types";
import { API_BASE, api, type HealthResponse } from "./lib/api";
import { TaskForm } from "./components/TaskForm";
import { OfferBoard } from "./components/OfferBoard";
import { VerificationPanel } from "./components/VerificationPanel";
import { MandateSigner, SANDBOX_DEMO_ACCOUNT } from "./components/MandateSigner";
import { ReceiptCard } from "./components/ReceiptCard";
import { AuditTimeline } from "./components/AuditTimeline";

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

  const [useSandboxSigner, setUseSandboxSigner] = useState(true);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [activeDetail, setActiveDetail] = useState<TaskDetailResponse | null>(null);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [settling, setSettling] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const activePayerAddress: Hex =
    !useSandboxSigner && isConnected && address ? address : SANDBOX_DEMO_ACCOUNT.address;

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

      if (isRemoteHost && isLocalApi) {
        setBannerError(
          `Backend API URL is not configured for production (still targeting ${API_BASE}). Set VITE_API_BASE_URL in Vercel and redeploy.`
        );
      } else if (isRemoteHost) {
        setBannerError(
          `ChessXU API (${API_BASE}) unreachable: ${detail}. Free-tier instances may take ~30s to wake up.`
        );
      } else {
        setBannerError(
          `API unreachable (${API_BASE}): ${detail}. Start the backend with "npm run dev:backend".`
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

  const currentStage = stageIndex(activeDetail?.task.status);

  return (
    <div className="min-h-screen px-4 py-6 md:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Top Bar */}
        <header className="card-surface flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/35">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">ChessXU AI</h1>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] uppercase text-emerald-300">
                  HSK Chain × HSP
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Verify the work. Authorize the spend. Settle on-chain.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {health && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-slate-300">
                  <Activity className="h-3.5 w-3.5 text-emerald-400" />
                  {health.chain.name} ({health.chain.chainId})
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-sky-300">
                  <Cpu className="h-3.5 w-3.5" />
                  HSP: {health.hspMode}
                </span>
              </div>
            )}

            {isConnected && !useSandboxSigner ? (
              <button
                type="button"
                onClick={() => disconnect()}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 font-mono text-xs text-emerald-300 hover:bg-emerald-500/20"
              >
                <Wallet className="h-3.5 w-3.5" />
                {address?.slice(0, 6)}...{address?.slice(-4)} (Disconnect)
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[11px] text-amber-300">
                  Demo Signer: {SANDBOX_DEMO_ACCOUNT.address.slice(0, 6)}...
                  {SANDBOX_DEMO_ACCOUNT.address.slice(-4)}
                </span>
                {connectors[0] && (
                  <button
                    type="button"
                    onClick={() => connect({ connector: connectors[0] })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    Connect Wallet
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {bannerError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => void refreshSidebar()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        {/* Lifecycle Stepper */}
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
                          ? "border-sky-500/50 bg-sky-500/15 text-sky-200"
                          : "border-slate-800/80 bg-slate-950/60 text-slate-500"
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

        {/* Main 2-column Layout */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Sidebar: Task History */}
          <aside className="space-y-4 lg:col-span-4 xl:col-span-3">
            <div className="card-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Layers className="h-4 w-4 text-emerald-400" />
                  Task Ledger
                </div>
                <button
                  type="button"
                  onClick={() => void refreshSidebar()}
                  className="rounded-md border border-slate-800 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  title="Refresh tasks"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>

              {tasks.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                  No tasks yet. Launch an agent negotiation to watch Provider A fail verification
                  and Provider B earn an HSP payment mandate.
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
                            ? "border-emerald-500/50 bg-emerald-500/10"
                            : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-white">
                            {task.title}
                          </span>
                          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-300">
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

          {/* Primary Workspace */}
          <main className="space-y-5 lg:col-span-8 xl:col-span-9">
            <TaskForm
              payerAddress={activePayerAddress}
              chainId={health?.chain.chainId ?? 133}
              assetSymbol={health?.supportedAsset.symbol ?? "USDC"}
              submitting={submittingTask}
              onSubmit={handleCreateTask}
            />

            {activeDetail && (
              <>
                <OfferBoard task={activeDetail.task} quotes={activeDetail.quotes} />
                <VerificationPanel
                  taskType={activeDetail.task.taskType}
                  submissions={activeDetail.submissions}
                  verifications={activeDetail.verifications}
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
    </div>
  );
}
