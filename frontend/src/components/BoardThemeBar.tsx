export type BoardTheme = "dark" | "classic-wood" | "modern-neon" | "light";

export const BOARD_THEMES: Array<{
  id: BoardTheme;
  name: string;
  lightColor: string;
  darkColor: string;
}> = [
  { id: "dark", name: "Dark Slate", lightColor: "#475569", darkColor: "#1e293b" },
  { id: "classic-wood", name: "Classic Wood", lightColor: "#f0d9b5", darkColor: "#b58863" },
  { id: "modern-neon", name: "Modern Neon", lightColor: "#1e1e38", darkColor: "#0b0b14" },
  { id: "light", name: "Light Slate", lightColor: "#f8fafc", darkColor: "#cbd5e1" }
];

interface BoardThemeBarProps {
  theme: BoardTheme;
  onChangeTheme: (theme: BoardTheme) => void;
  is3DView: boolean;
  onToggle3D: () => void;
}

export function BoardThemeBar({
  theme,
  onChangeTheme,
  is3DView,
  onToggle3D
}: BoardThemeBarProps) {
  return (
    <div className="compact-theme-selector flex-shrink-0">
      <button
        type="button"
        onClick={onToggle3D}
        className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-all cursor-pointer ${
          is3DView
            ? "border border-purple-400/40 bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm"
            : "border border-slate-700 bg-slate-800 text-slate-300 hover:text-white"
        }`}
        title="Toggle 3D Gaming Perspective View"
      >
        <span>{is3DView ? "🎮 3D" : "📐 2D"}</span>
      </button>

      {BOARD_THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`compact-theme-btn theme--${t.id} ${theme === t.id ? "active" : ""}`}
          onClick={() => onChangeTheme(t.id)}
          title={t.name}
          aria-label={`Board theme: ${t.name}`}
        >
          <div className="compact-theme-preview">
            <div className="compact-theme-preview-half" style={{ backgroundColor: t.lightColor }} />
            <div className="compact-theme-preview-half" style={{ backgroundColor: t.darkColor }} />
          </div>
        </button>
      ))}
    </div>
  );
}

