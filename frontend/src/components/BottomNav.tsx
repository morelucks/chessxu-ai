import { Gamepad2, History, Puzzle, Sparkles, Zap } from "lucide-react";
import type { NavTab } from "./DesktopNav";

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const NAV_ITEMS: Array<{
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

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-50 px-2 md:hidden"
      style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 6px)", paddingTop: "2px" }}
    >
      <div className="mx-auto flex max-w-md items-center justify-around rounded-2xl border border-white/10 bg-slate-950/90 p-1.5 backdrop-blur-lg shadow-2xl">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-0.5 transition-all duration-200 ${
                isActive ? "scale-105 text-indigo-400" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <div className={`rounded-xl p-1 transition-colors ${isActive ? "bg-indigo-500/15" : ""}`}>
                <Icon size={17} strokeWidth={isActive ? 2.4 : 1.7} />
              </div>
              <span className="truncate text-[9px] font-bold uppercase tracking-tight">
                {item.label}
              </span>
              {isActive && <div className="h-0.5 w-3 rounded-full bg-indigo-500" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

