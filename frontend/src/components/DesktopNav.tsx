import { Gamepad2, History, Puzzle, Sparkles, Wallet, Zap } from "lucide-react";

export type NavTab = "arena" | "puzzle" | "agents" | "history" | "about";

interface DesktopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  walletLabel: string;
  isWalletConnected: boolean;
  onWalletClick: () => void;
}

const MAIN_NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof Gamepad2;
}> = [
  { id: "arena", label: "Arena", icon: Gamepad2 },
  { id: "puzzle", label: "Puzzle", icon: Puzzle },
  { id: "agents", label: "Agents", icon: Zap },
  { id: "history", label: "Ledger", icon: History },
  { id: "about", label: "About", icon: Sparkles }
];

export function DesktopNav({
  activeTab,
  onSelectTab,
  walletLabel,
  isWalletConnected,
  onWalletClick
}: DesktopNavProps) {
  return (
    <nav className="desktop-nav" aria-label="Primary navigation">
      <div className="desktop-nav-inner">
        <button
          type="button"
          onClick={() => onSelectTab("about")}
          className="desktop-nav-brand"
          title="About ChessXU AI"
        >
          <span className="desktop-nav-logo">♟️</span>
          <span className="desktop-nav-title">ChessXU AI</span>
        </button>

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

        <div className="desktop-nav-right">
          <button
            type="button"
            onClick={onWalletClick}
            className={`desktop-nav-link ${isWalletConnected ? "active" : ""}`}
            title={isWalletConnected ? "Disconnect Wallet" : "Connect Browser Wallet"}
          >
            <Wallet size={15} strokeWidth={2} />
            <span className="font-mono text-[11px]">{walletLabel}</span>
          </button>
        </div>
      </div>
    </nav>
  );
}

