/**
 * Q3/G2 (T-31): WCAG-AA-Kontrast (≥ 4,5:1) der Kern-Farbtokens aus styles.css.
 * Gemessen werden die Tokens selbst (oklch → sRGB), nicht gerenderte Pixel.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "styles.css"), "utf8");

function block(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  expect(start).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("\n}", start));
}

type Rgb = [number, number, number];

function oklch(token: string, scope: string): Rgb {
  const m = new RegExp(`--${token}:\\s*oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`).exec(scope);
  if (!m) throw new Error(`token ${token} not found`);
  const [L, C, h] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ];
  return lin.map((x) => {
    const c = Math.min(1, Math.max(0, x));
    return Math.round((c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
  }) as Rgb;
}

const lum = (c: Rgb) => {
  const f = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const ratio = (a: Rgb, b: Rgb) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const mix = (fg: Rgb, bg: Rgb, alpha: number): Rgb =>
  fg.map((v, i) => Math.round(v * alpha + bg[i]! * (1 - alpha))) as Rgb;

describe("Farbtokens: Kontrast ≥ 4,5:1", () => {
  for (const [name, selector] of [
    ["hell", ":root"],
    ["dunkel", ".dark"],
  ] as const) {
    const scope = block(selector);
    it(`${name}: Primärbutton (primary-foreground auf primary)`, () => {
      expect(
        ratio(oklch("primary-foreground", scope), oklch("primary", scope)),
      ).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name}: destructive-Text auf Karte und auf getönter Warnbox`, () => {
      const d = oklch("destructive", scope);
      const card = oklch("card", scope);
      expect(ratio(d, card)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(d, mix(d, card, 0.1))).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name}: destructive-Button (destructive-foreground auf destructive)`, () => {
      expect(
        ratio(oklch("destructive-foreground", scope), oklch("destructive", scope)),
      ).toBeGreaterThanOrEqual(4.5);
    });
  }
});
