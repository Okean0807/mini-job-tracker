import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import {
  jobSprite,
  KIND_SPRITE,
  readableOn,
  SPRITE_IDS,
  SPRITE_URL,
} from "@/lib/minijob/sprite-ids";

import { SpriteIcon } from "./SpriteIcon";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const file = resolve(`public${SPRITE_URL}`);

function render(props: Parameters<typeof SpriteIcon>[0]) {
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(createElement(SpriteIcon, props)));
  const svg = container.querySelector("svg")!;
  return { svg, href: svg.querySelector("use")?.getAttribute("href") };
}

describe("SVG-Sprite", () => {
  it("Datei enthält genau die IDs aus SPRITE_IDS, je einmal", () => {
    expect(existsSync(file)).toBe(true);
    const ids = [...readFileSync(file, "utf8").matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]);
    expect([...ids].sort()).toEqual([...SPRITE_IDS].sort());
  });

  it("ist rein lokal: kein Script, keine externen Verweise, keine eingebetteten Bilder", () => {
    const svg = readFileSync(file, "utf8").replace('xmlns="http://www.w3.org/2000/svg"', "");
    expect(svg).not.toMatch(/<script|<image|<foreignObject|https?:|data:|@import|\son\w+=/i);
  });

  it("jedes Symbol wird irgendwo in src/ verwendet", () => {
    const sources: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx$/.test(entry)) sources.push(readFileSync(path, "utf8"));
      }
    };
    walk(resolve("src"));
    const all = sources.join("\n");
    const mapped = new Set<string>([
      ...Object.values(KIND_SPRITE),
      ...["Reinigung", "Kurier", "Restaurant", "Verkauf", "Pflege", "Maler", "Büro"].map((name) =>
        jobSprite({ name }),
      ),
      "style-fintech",
      "style-journal",
      "style-bento",
    ]);
    expect(SPRITE_IDS.filter((id) => !mapped.has(id) && !all.includes(`"${id}"`))).toEqual([]);
  });
});

describe("SpriteIcon", () => {
  it.each(SPRITE_IDS)("%s verweist auf das lokale Sprite", (name) => {
    expect(render({ name }).href).toBe(`/sprites/minijob-sprites.svg#${name}`);
  });

  it("ist ohne label Dekoration, mit label ein benanntes Bild", () => {
    expect(render({ name: "status-work" }).svg.getAttribute("aria-hidden")).toBe("true");
    const { svg } = render({ name: "status-work", label: "Arbeit" });
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Arbeit");
    expect(svg.hasAttribute("aria-hidden")).toBe(false);
  });
});

describe("Zuordnung Job -> Symbol", () => {
  it.each([
    [{ name: "Irgendwas", industrySectorId: "gebaeudereinigung" }, "job-cleaning"],
    [{ name: "Bäckerei Sonne" }, "job-food"],
    [{ name: "Доставка еды" }, "job-delivery"],
    [{ name: "Sklep osiedlowy" }, "job-retail"],
    [{ name: "Job 1" }, "job-office"],
  ])("%j -> %s", (job, expected) => {
    expect(jobSprite(job)).toBe(expected);
  });

  it("Symbolfarbe passt zur Jobfarbe", () => {
    expect(readableOn("#ffffff")).toBe("#000000");
    expect(readableOn("#123456")).toBe("#ffffff");
    expect(readableOn("kaputt")).toBe("#ffffff");
  });
});
