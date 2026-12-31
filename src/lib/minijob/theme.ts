import type { Accent, DesignStyle, Settings, TextSize, ThemeMode } from "./types";

export const ACCENTS: { id: Accent; label: string; swatch: string }[] = [
  // Standard: übernimmt die Farbe des gewählten Stils (design-styles.css).
  { id: "teal", label: "Standard", swatch: "var(--style-accent)" },
  { id: "blue", label: "Blau", swatch: "#2563eb" },
  { id: "green", label: "Grün", swatch: "#16a34a" },
  { id: "orange", label: "Orange", swatch: "#ea580c" },
  { id: "red", label: "Rot", swatch: "#dc2626" },
  { id: "purple", label: "Lila", swatch: "#7c3aed" },
];

export const THEME_MODES: { id: ThemeMode; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Hell" },
  { id: "dark", label: "Dunkel" },
];

/** Vorschaufarben (Hintergrund, Akzent, Fläche) – gleich den Tokens in design-styles.css (Test). */
export const DESIGN_STYLES: {
  id: DesignStyle;
  light: readonly [string, string, string];
  dark: readonly [string, string, string];
}[] = [
  {
    id: "fintech",
    light: ["#f8fafc", "#047857", "#e8eef5"],
    dark: ["#0b1120", "#34d399", "#223049"],
  },
  {
    id: "journal",
    light: ["#faf9f6", "#9a4629", "#efe7db"],
    dark: ["#181615", "#e39a7b", "#38322d"],
  },
  {
    id: "bento",
    light: ["#eceff5", "#1d4ed8", "#e1e6f0"],
    dark: ["#0a0b10", "#8fb4ff", "#2a2e3d"],
  },
];

export const DEFAULT_DESIGN_STYLE: DesignStyle = "fintech";

/** Unbekannte oder fehlende Werte (alte Backups) → Standardstil. */
export function designStyleOf(value: unknown): DesignStyle {
  return DESIGN_STYLES.find((style) => style.id === value)?.id ?? DEFAULT_DESIGN_STYLE;
}

export const TEXT_SCALE: Record<TextSize, string> = {
  s: "93.75%",
  m: "100%",
  l: "112.5%",
  xl: "125%",
};

export function prefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

type AppearanceInput = Pick<
  Settings,
  | "themeMode"
  | "accent"
  | "designStyle"
  | "textSize"
  | "largeText"
  | "touchSize"
  | "highContrast"
  | "reduceMotion"
  | "uiMode"
>;

export function applyAppearance(settings: AppearanceInput) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const dark = settings.themeMode === "dark" || (settings.themeMode === "system" && prefersDark());
  root.classList.toggle("dark", dark);
  root.classList.toggle("high-contrast", Boolean(settings.highContrast));
  root.classList.toggle("reduce-motion", Boolean(settings.reduceMotion));
  root.dataset["accent"] = settings.accent;
  root.dataset["designStyle"] = designStyleOf(settings.designStyle);
  root.dataset["touch"] = settings.touchSize ?? "normal";
  root.dataset["ui"] = settings.uiMode ?? "standard";
  const largeText = Boolean(settings.largeText);
  root.classList.toggle("large-text", largeText);
  root.style.fontSize = largeText
    ? TEXT_SCALE.xl
    : (TEXT_SCALE[settings.textSize ?? "m"] ?? "100%");
}
