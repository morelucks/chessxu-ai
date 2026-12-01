import { Gamepad2, History, LogOut, Sparkles, Zap } from "lucide-react";
import type { HealthResponse } from "../lib/api";

export type NavTab = "arena" | "agents" | "history" | "about";

interface DesktopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  health: HealthResponse | null;
  walletLabel: string;
  isWalletConnected: boolean;
  onConnectWallet: () => void;
  onDisconnectWallet: () => void;
}

const MAIN_NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof Gamepad2;
}> = [
  { id: "arena", label: "Arena", icon: Gamepad2 },
  { id: "agents", label: "Agents", icon: Zap },
  { id: "history", label: "Ledger", icon: History },
  { id: "about", label: "About", icon: Sparkles }
];

export function DesktopNav({
  activeTab,
  onSelectTab,
  health,
  walletLabel,
  isWalletConnected,
  onConnectWallet,
  onDisconnectWallet
}: DesktopNavProps) {
  return (
    <nav className="desktop-nav" aria-label="Primary navigation">
      <div className="desktop-nav-inner">
        {/* Left: Brand */}
        <button
          type="button"
          onClick={() => onSelectTab("arena")}
          className="desktop-nav-brand"
          title="ChessXU AI Arena"
        >
          <span className="desktop-nav-logo">♟️</span>
          <span className="desktop-nav-title">ChessXU AI</span>
          <span className="hidden rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-300 lg:inline-block">
            HSK × HSP
          </span>
        </button>

        {/* Center: 4 Purposeful Tabs */}
        <div className="desktop-nav-center">
          {MAIN_NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`desktop-nav-link ${isActive ? "active" : ""}`}
              >
                <Icon size={16} strokeWidth={isActive ? 2.4 : 1.8} />
                <span>{item.label}</span>
                {isActive && <div className="desktop-nav-indicator" />}
              </button>
            );
          })}
        </div>

        {/* Right: Live Network Pill + Wallet Action */}
        <div className="desktop-nav-right">
          {health ? (
            <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 xl:flex">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
              <span>{health.chain.name}</span>
              <span className="font-mono text-[10px] text-emerald-400/80">
                • HSP {health.hspMode}
              </span>
            </div>
          ) : (
            <div className="hidden items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300 xl:flex">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              <span>API Offline</span>
            </div>
          )}

          {!isWalletConnected ? (
            <button
              type="button"
              onClick={onConnectWallet}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-1.5 text-xs font-bold text-white shadow-md transition hover:from-emerald-400 hover:to-teal-400 hover:shadow-emerald-500/25 active:scale-95"
              title="Connect browser wallet (currently using Sandbox Demo Signer)"
            >
              <span className="text-[11px]">⚡</span>
              <span>Connect Wallet</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onDisconnectWallet}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300 transition hover:border-rose-500/35 hover:bg-white/10 hover:text-rose-300 active:scale-95"
              title="Disconnect Wallet"
            >
              <span>{walletLabel}</span>
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}
