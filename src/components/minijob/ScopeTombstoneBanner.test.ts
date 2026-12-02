/**
 * BL-4 (T-19): Grabstein-Hinweis. Echter Store (eine Instanz), echter Render; `window.location.reload` ist gemockt.
 * Prüft auch, dass Zustandswechsel des Grabsteins die Store-Abonnenten (useAppData) benachrichtigen.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ScopeTombstoneBanner } from "./ScopeTombstoneBanner";
import { tl } from "@/lib/i18n";
import {
  activateScope,
  isScopeTombstoned,
  loadFromStorage,
  saveJob,
  updateSettings,
  useAppData,
  dataStorageKey,
} from "@/lib/minijob/store";
import type { Job } from "@/lib/minijob/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const USER = { kind: "user", userId: "u-t19" } as const;
const JOB: Job = { id: "j1", name: "Job", color: "#000", mode: "flex" };

let container: HTMLDivElement;
let root: Root;
const renders: boolean[] = [];

/** Rendert Banner und zählt Abonnenten-Aufrufe (jeder Store-Zustandswechsel rendert diese Komponente neu). */
function Harness() {
  useAppData();
  renders.push(isScopeTombstoned());
  return createElement(ScopeTombstoneBanner);
}
const banner = () => container.querySelector<HTMLElement>('[data-testid="scope-tombstone-banner"]');

function deleteUserKey() {
  const key = dataStorageKey();
  const oldValue = window.localStorage.getItem(key);
  window.localStorage.removeItem(key);
  act(() => {
    window.dispatchEvent(
      new StorageEvent("storage", {
        key,
        oldValue,
        newValue: null,
        storageArea: window.localStorage,
      }),
    );
  });
}

beforeEach(() => {
  window.localStorage.clear();
  renders.length = 0;
  loadFromStorage();
  act(() => {
    activateScope({ kind: "guest" });
    updateSettings({ language: "de" });
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("ScopeTombstoneBanner", () => {
  it("(c) erscheint unter dem Grabstein, ist nicht schließbar, Neuladen-Knopf ruft reload, verschwindet nach Scope-Wechsel", () => {
    act(() => {
      activateScope(USER);
      updateSettings({ language: "de" });
      saveJob(JOB);
    });
    act(() => root.render(createElement(Harness)));
    expect(banner()).toBeNull();

    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload } as Location);
    deleteUserKey();

    const el = banner();
    expect(el).not.toBeNull();
    expect(el?.getAttribute("role")).toBe("alert");
    expect(el?.textContent).toContain(tl("de", "tombstone.notice"));
    expect(el?.textContent).toContain(
      "Dieses Konto wurde in einem anderen Tab abgemeldet oder gelöscht. Änderungen in diesem Tab werden nicht gespeichert.",
    );
    expect(container.querySelectorAll("button")).toHaveLength(1); // nur "Seite neu laden", kein Schließen
    const btn = container.querySelector<HTMLElement>('[data-testid="scope-tombstone-reload"]')!;
    expect(btn.textContent).toBe("Seite neu laden");
    act(() => btn.click());
    expect(reload).toHaveBeenCalledTimes(1);
    expect(banner()).not.toBeNull(); // Klick schließt nichts

    act(() => {
      activateScope({ kind: "guest" });
    });
    expect(banner()).toBeNull();
  });

  it("(a) Abonnenten werden beim Setzen UND beim Aufheben des Grabsteins benachrichtigt", () => {
    act(() => {
      activateScope(USER);
      saveJob(JOB);
    });
    act(() => root.render(createElement(Harness)));
    const before = renders.length;
    expect(renders.at(-1)).toBe(false);

    deleteUserKey();
    expect(renders.length).toBeGreaterThan(before); // benachrichtigt
    expect(renders.at(-1)).toBe(true);

    const afterSet = renders.length;
    act(() => {
      activateScope({ kind: "guest" });
    });
    expect(renders.length).toBeGreaterThan(afterSet); // benachrichtigt
    expect(renders.at(-1)).toBe(false);
  });

  it("(b) Gast-Scope: das Löschen des Schlüssels zeigt keinen Hinweis", () => {
    act(() => saveJob(JOB));
    act(() => root.render(createElement(Harness)));
    deleteUserKey();
    expect(isScopeTombstoned()).toBe(false);
    expect(banner()).toBeNull();
  });
});
