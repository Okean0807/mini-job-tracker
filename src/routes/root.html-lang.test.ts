/**
 * T-25 / BL-17: `document.documentElement.lang` folgt der Oberflächensprache (Start, Wechsel, anderer Tab).
 * Mini-Baum wie in root.cross-tab-appearance.test.ts: derselbe Effekt wie in `RootComponent` (Abhängigkeiten und Aufruf
 * werden aus dem Quelltext von `__root.tsx` geprüft); zwei Tabs = zwei Instanzen von `store` über demselben localStorage.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

type StoreTab = typeof import("../lib/minijob/store");

const rootSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "__root.tsx"), "utf8");

const EFFECT = /applyDocumentLang\(settings\.language\);\s*\}, \[settings\.language\]\);/;
/** Der Mini-Baum installiert den Effekt nur, wenn er in __root.tsx tatsächlich vorhanden ist. */
const effectWired = EFFECT.test(rootSrc);

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("lang");
});

async function mount(startLang?: string) {
  vi.resetModules();
  const tabA: StoreTab = await import("../lib/minijob/store");
  if (startLang) {
    tabA.loadFromStorage();
    tabA.updateSettings({ language: startLang } as never);
  }
  vi.resetModules();
  const store: StoreTab = await import("../lib/minijob/store");
  store.loadFromStorage();
  const { applyDocumentLang } = await import("../lib/minijob/theme");
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  function Harness() {
    const { settings } = store.useAppData();
    React.useEffect(() => {
      if (effectWired) applyDocumentLang(settings.language);
    }, [settings.language]);
    return null;
  }
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.createElement("div"));
  await React.act(async () => root.render(React.createElement(Harness)));
  return { tabA, store, React, root, applyDocumentLang };
}

function storageEvent(tab: StoreTab, before: string | null) {
  const key = tab.dataStorageKey();
  window.dispatchEvent(
    new StorageEvent("storage", {
      key,
      oldValue: before,
      newValue: window.localStorage.getItem(key),
      storageArea: window.localStorage,
    }),
  );
}

describe("BL-17: <html lang>", () => {
  it("__root.tsx ruft applyDocumentLang(settings.language) im Effekt mit Abhängigkeit [settings.language]", () => {
    expect(rootSrc).toMatch(EFFECT);
    expect(rootSrc).toContain('<html lang="de">'); // SSR-Standard bleibt
  });

  it('(a) Start mit ru → lang="ru"', async () => {
    const m = await mount("ru");
    expect(document.documentElement.lang).toBe("ru");
    await m.React.act(async () => m.root.unmount());
  });

  it("(b) de → pl ohne Neuladen", async () => {
    const m = await mount("de");
    expect(document.documentElement.lang).toBe("de");
    await m.React.act(async () => m.store.updateSettings({ language: "pl" } as never));
    expect(document.documentElement.lang).toBe("pl");
    await m.React.act(async () => m.root.unmount());
  });

  it("(c) Wechsel in Tab A → storage-Ereignis → lang in Tab B", async () => {
    const m = await mount("de");
    const before = window.localStorage.getItem(m.tabA.dataStorageKey());
    m.tabA.updateSettings({ language: "tr" } as never);
    await m.React.act(async () => storageEvent(m.tabA, before));
    expect(document.documentElement.lang).toBe("tr");
    await m.React.act(async () => m.root.unmount());
  });

  it('(d) unbekannter Wert → Rückfallcode "de" (wie useT)', async () => {
    const { applyDocumentLang } = await import("../lib/minijob/theme");
    applyDocumentLang("xx");
    expect(document.documentElement.lang).toBe("de");
    applyDocumentLang("en");
    expect(document.documentElement.lang).toBe("en");
  });
});
