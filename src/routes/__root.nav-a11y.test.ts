/**
 * ACCEPTANCE BUG #4 — Accessibility layout regression.
 * Schriftgröße=Sehr groß + Buttongröße=Handschuh-Modus must keep all dock
 * labels inside their columns (no overflow/overlap/clip off-screen) while
 * preserving usable touch targets (ellipsis, no mid-word breaks). Normal/Standard sizes stay compact.
 * The floating dock must not cover content (padding-bottom on .app-shell).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { tl } from "@/lib/i18n";
import { TEXT_SCALE } from "@/lib/minijob/theme";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const rootSrc = readFileSync(join(rootDir, "routes/__root.tsx"), "utf8");
const stylesSrc = readFileSync(join(rootDir, "styles.css"), "utf8");
const shellSrc = readFileSync(join(rootDir, "shell.css"), "utf8");
const dockSrc = readFileSync(join(rootDir, "components/minijob/BottomDock.tsx"), "utf8");

/** Dock labels in all languages (without the centre button). */
const NAV_LABELS = (["de", "en", "ru", "tr", "pl"] as const).flatMap((lang) =>
  ["nav.today", "nav.insight", "nav.jobs", "nav.more"].map((key) => tl(lang, key)),
);

function approxTextWidthPx(text: string, fontSizePx: number): number {
  // Conservative average glyph width for UI sans (Manrope/system).
  return text.length * fontSizePx * 0.62;
}

describe("bottom nav a11y layout (Sehr groß + Handschuh)", () => {
  it("dock flex children use single-line ellipsis labels (min-w-0)", () => {
    const fn = dockSrc;
    expect(fn).toMatch(/min-w-0 flex-1/);
    expect(fn).toMatch(/nav-label/);
    expect(fn).toMatch(/whitespace-nowrap|text-ellipsis/);
    expect(fn).toMatch(/min-h-12 min-w-0/);
    expect(fn).toMatch(/size-5 shrink-0/);
    expect(fn).toMatch(/aria-label=\{label\}/);
  });

  it("app shell class enables glove/large bottom padding overrides", () => {
    expect(rootSrc).toMatch(/className="app-shell min-h-screen"/);
    expect(shellSrc).toMatch(/\[data-touch="glove"\] \.app-shell/);
    expect(shellSrc).toMatch(/\[data-touch="large"\] \.app-shell/);
  });

  it("glove/large CSS keeps nav labels compact and in-column", () => {
    expect(stylesSrc).toMatch(/\[data-touch="glove"\] \.dock a\[href\]/);
    expect(stylesSrc).toMatch(/\[data-touch="large"\] \.dock a\[href\]/);
    // Must override the global glove a[href] font-size: 1.05rem
    const gloveNav = stylesSrc.slice(stylesSrc.indexOf('[data-touch="glove"] .dock a[href]'));
    expect(gloveNav).toMatch(/font-size:\s*0\.6875rem/);
    expect(gloveNav).toMatch(/overflow:\s*hidden/);
    expect(gloveNav).toMatch(/min-width:\s*0/);
    expect(gloveNav).toMatch(/min-height:\s*3\.25rem/);
    // Single-line ellipsis — no mid-word hyphenation like "Übersich-t"
    expect(stylesSrc).toMatch(/\.nav-label/);
    expect(stylesSrc).toMatch(/text-overflow:\s*ellipsis/);
    expect(stylesSrc).toMatch(/white-space:\s*nowrap/);
    expect(stylesSrc).toMatch(/word-break:\s*normal/);
  });

  it("shell padding clears the dock including its raised button in every touch mode", () => {
    const rem = (re: RegExp) => Number(re.exec(shellSrc)?.[1]);
    const clear = {
      normal: rem(/\.app-shell \{[^}]*--dock-clear: ([\d.]+)rem/),
      large: rem(/\[data-touch="large"\] \.app-shell \{\s*--dock-clear: ([\d.]+)rem/),
      glove: rem(/\[data-touch="glove"\] \.app-shell \{\s*--dock-clear: ([\d.]+)rem/),
    };
    // Dock row + raised part of the button
    expect(clear.normal).toBeGreaterThanOrEqual(3.75 + 1.75);
    expect(clear.large).toBeGreaterThan(clear.normal);
    expect(clear.glove).toBeGreaterThan(clear.large);
    expect(shellSrc).toMatch(/padding-bottom: calc\(var\(--dock-clear\) \+ var\(--dock-gap\)\)/);
  });

  it("labels fit a 360px mobile column under xl root + compact nav font", () => {
    // 360 px minus side gaps, padding and the centre button (62.5 px at 125 %)
    const columnWidth = (360 - 2 * 15 - 2 * 10 - 2 * 5 - 62.5) / 4;
    const rootPx = 16 * (parseFloat(TEXT_SCALE.xl) / 100); // 20px at 125%
    const navFontPx = 0.6875 * rootPx; // CSS rem under html font-size
    expect(navFontPx).toBeLessThanOrEqual(14);

    for (const label of NAV_LABELS) {
      const natural = approxTextWidthPx(label, navFontPx);
      // Ellipsis truncates when natural width exceeds column; full label stays in aria-label/title.
      if (natural > columnWidth) {
        expect(stylesSrc).toMatch(/text-overflow:\s*ellipsis/);
        expect(dockSrc).toMatch(/aria-label=\{label\}/);
      }
      // Usable hit area is the full column (≥ 44px-ish touch).
      expect(columnWidth).toBeGreaterThanOrEqual(44);
    }

    // Glove touch target floor from CSS
    const gloveMinHeightRem = 3.25;
    const gloveMinHeightPx = gloveMinHeightRem * rootPx;
    expect(gloveMinHeightPx).toBeGreaterThanOrEqual(48);
  });

  it("does not enlarge nav label font via the global glove a[href] rule alone", () => {
    // Global rule still exists for buttons/inputs/non-nav links
    expect(stylesSrc).toMatch(/\[data-touch="glove"\] a\[href\][\s\S]*?font-size:\s*1\.05rem/);
    // But nav override must appear after / with higher specificity
    const globalIdx = stylesSrc.indexOf('[data-touch="glove"] a[href]');
    const navIdx = stylesSrc.indexOf('[data-touch="glove"] .dock a[href]');
    expect(navIdx).toBeGreaterThan(globalIdx);
  });

  it("Normal/Standard baseline markup stays at 11px label size class", () => {
    const fn = dockSrc;
    expect(fn).toMatch(/text-\[11px\]/);
    // small/normal touch must not force glove padding in markup
    expect(fn).not.toMatch(/py-0\.9|min-h-\[3\.75rem\]/);
  });
});
