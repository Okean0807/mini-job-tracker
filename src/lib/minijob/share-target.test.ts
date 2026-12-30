import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SHARE_CACHE,
  SHARE_KEY,
  SHARE_MAX_BYTES,
  SHARE_TARGET_PATH,
  shareTargetFallback,
  takeSharedBackup,
} from "./share-target";

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");
const ORIGIN = "https://app.test";

let stores: Map<string, Map<string, Response>>;

beforeEach(() => {
  stores = new Map();
  vi.stubGlobal("caches", {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        match: async (key: string) => store.get(key),
        put: async (key: string, value: Response) => void store.set(key, value),
      };
    },
    delete: async (name: string) => stores.delete(name),
  });
});

afterEach(() => vi.unstubAllGlobals());

type FetchEventLike = { request: unknown; respondWith: (r: Promise<Response>) => void };

/** Führt die ausgelieferte SW-Datei mit einem minimalen `self` aus. */
function loadWorker() {
  let handler: ((event: FetchEventLike) => void) | null = null;
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (_type: string, fn: (event: FetchEventLike) => void) => {
      handler = fn;
    },
  };
  const redirect = { redirect: (url: string, status: number) => ({ url, status }) };
  const ResponseStub = Object.assign(function (body: BodyInit) {
    return new Response(body);
  }, redirect);
  new Function("self", "Response", read("public/share-target-sw.js"))(self, ResponseStub);
  return async (method: string, path: string, file?: unknown) => {
    let answer: Promise<Response> | null = null;
    handler?.({
      request: { method, url: ORIGIN + path, formData: async () => ({ get: () => file ?? null }) },
      respondWith: (r) => {
        answer = r;
      },
    });
    return answer as { url: string; status: number } | null;
  };
}

describe("manifest", () => {
  it("declares a POST share_target for .json files", () => {
    const manifest = JSON.parse(read("public/manifest.webmanifest")) as Record<string, unknown>;
    expect(manifest["share_target"]).toEqual({
      action: SHARE_TARGET_PATH,
      method: "POST",
      enctype: "multipart/form-data",
      params: { files: [{ name: "backup", accept: ["application/json", ".json"] }] },
    });
  });

  it("the generated service worker imports the handler", () => {
    expect(read("vite.config.ts")).toContain('importScripts: ["/share-target-sw.js"]');
  });
});

describe("service worker handler", () => {
  it("uses the same names and limit as the page", () => {
    const sw = read("public/share-target-sw.js");
    expect(sw).toContain(`SHARE_CACHE = "${SHARE_CACHE}"`);
    expect(sw).toContain(`SHARE_KEY = "${SHARE_KEY}"`);
    expect(sw).toContain("SHARE_MAX_BYTES = 10 * 1024 * 1024");
    expect(SHARE_MAX_BYTES).toBe(10 * 1024 * 1024);
  });

  it("stores the file, redirects with 303; taking it empties the cache", async () => {
    const send = loadWorker();
    const answer = await send("POST", "/share-target", new File(['{"a":1}'], "b.json"));
    expect(answer).toEqual({ url: "/einstellungen?shared-backup=1", status: 303 });
    const blob = await takeSharedBackup();
    expect(await blob?.text()).toBe('{"a":1}');
    expect(stores.has(SHARE_CACHE)).toBe(false);
    expect(await takeSharedBackup()).toBeNull();
  });

  it("rejects missing and oversized files without storing them", async () => {
    const send = loadWorker();
    expect((await send("POST", "/share-target"))?.url).toContain("shared-backup=error");
    const big = new File(["x"], "b.json");
    Object.defineProperty(big, "size", { value: SHARE_MAX_BYTES + 1 });
    expect((await send("POST", "/share-target", big))?.url).toContain("shared-backup=too-large");
    expect(stores.size).toBe(0);
  });

  it("leaves every other request alone", async () => {
    const send = loadWorker();
    expect(await send("GET", "/share-target")).toBeNull();
    expect(await send("POST", "/api/x")).toBeNull();
  });
});

describe("server fallback", () => {
  it("answers only POST /share-target and never reads the body", () => {
    const post = new Request(`${ORIGIN}/share-target`, { method: "POST", body: "geheim" });
    const response = shareTargetFallback(post);
    expect(response?.status).toBe(303);
    expect(response?.headers.get("location")).toBe("/einstellungen?shared-backup=error");
    expect(post.bodyUsed).toBe(false);
    expect(shareTargetFallback(new Request(`${ORIGIN}/share-target`))).toBeNull();
    expect(shareTargetFallback(new Request(ORIGIN, { method: "POST" }))).toBeNull();
  });
});
