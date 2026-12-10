import { afterEach, describe, expect, it, vi } from "vitest";

import { requestPersistentStorage } from "./persist-storage";

const original = Object.getOwnPropertyDescriptor(navigator, "storage");
afterEach(() => {
  if (original) Object.defineProperty(navigator, "storage", original);
  else delete (navigator as unknown as Record<string, unknown>)["storage"];
});

function setStorage(value: unknown) {
  Object.defineProperty(navigator, "storage", { value, configurable: true });
}

describe("requestPersistentStorage", () => {
  it("ruft navigator.storage.persist() genau einmal auf", async () => {
    const persist = vi.fn().mockResolvedValue(true);
    setStorage({ persist });
    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });
  it("still bei fehlender API", async () => {
    setStorage(undefined);
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
  it("still, wenn persist() synchron wirft (z. B. Safari/private Tabs)", async () => {
    setStorage({
      persist: () => {
        throw new Error("denied");
      },
    });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
  it("still bei Fehler (kein Throw)", async () => {
    setStorage({ persist: vi.fn().mockRejectedValue(new Error("x")) });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
});
