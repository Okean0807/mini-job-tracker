import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Phase 5.26 (R-1): Ein vorhandener, aber unlesbarer lokaler Stand darf nicht still überschrieben werden. Vor dem ersten
 * Schreiben wird sein Originaltext unverändert in `minijob-tracker-corrupt-v1:<scope>` gesichert; schlägt die Sicherung
 * fehl, wird nicht überschrieben. Lesbare und fehlende Stände verhalten sich wie bisher.
 */
const GUEST_KEY = "minijob-tracker-v1:guest";
const SIDE_KEY = "minijob-tracker-corrupt-v1:guest";

const job = (id: string) => ({ id, name: `Job ${id}`, color: "#000", mode: "flex" as const });

async function freshStore() {
  vi.resetModules();
  return import("./store");
}

function preserved(): { at: number; raw: string }[] {
  const raw = window.localStorage.getItem(SIDE_KEY);
  return raw ? (JSON.parse(raw) as { at: number; raw: string }[]) : [];
}

/**
 * Speicher mit einstellbaren Fehlern (voll/blockiert). Ersetzt `window.localStorage` (in happy-dom greifen Spys auf
 * `Storage.prototype.getItem` nicht zuverlässig); `restore` stellt den echten Speicher wieder her.
 */
const realStorageDescriptor = Object.getOwnPropertyDescriptor(window, "localStorage")!;
function installFlakyStorage() {
  const real = window.localStorage;
  const flaky = {
    failSet: (_key: string): boolean => false,
    failGet: false,
    setCalls: [] as string[],
  };
  const wrapper = {
    getItem: (key: string) => {
      if (flaky.failGet) throw new DOMException("blocked", "SecurityError");
      return real.getItem(key);
    },
    setItem: (key: string, value: string) => {
      flaky.setCalls.push(key);
      if (flaky.failSet(key)) throw new DOMException("full", "QuotaExceededError");
      real.setItem(key, value);
    },
    removeItem: (key: string) => real.removeItem(key),
    clear: () => real.clear(),
    key: (index: number) => real.key(index),
    get length() {
      return real.length;
    },
  };
  Object.defineProperty(window, "localStorage", { configurable: true, value: wrapper });
  return flaky;
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", realStorageDescriptor);
  window.localStorage.clear();
});

afterEach(() => {
  Object.defineProperty(window, "localStorage", realStorageDescriptor);
});

describe("R-1 – unlesbarer lokaler Stand wird vor dem Überschreiben gesichert", () => {
  const UNREADABLE: [string, string][] = [
    ["abgeschnittenes JSON", '{"shifts":[{"id":"s1","date":"2026-01-0'],
    ["Müll-Text", "this is not json {{{"],
    ["JSON-Zeichenkette", '"hello"'],
    ["JSON-Zahl", "12345"],
    ["JSON-Array", '[{"id":"x"}]'],
    ["JSON null", "null"],
    ["JSON true", "true"],
  ];

  it.each(UNREADABLE)(
    "%s: Originaltext wird unverändert gesichert, danach wird gespeichert",
    async (_name, rawValue) => {
      window.localStorage.setItem(GUEST_KEY, rawValue);
      const store = await freshStore();
      store.loadFromStorage();
      // Laden allein schreibt nichts: der Originalwert ist unberührt, es gibt keine Sicherung.
      expect(window.localStorage.getItem(GUEST_KEY)).toBe(rawValue);
      expect(window.localStorage.getItem(SIDE_KEY)).toBeNull();

      store.saveJob(job("j1"));
      expect(store.isPersistFailed()).toBe(false);
      const saved = preserved();
      expect(saved).toHaveLength(1);
      expect(saved[0]!.raw).toBe(rawValue); // byte-identisch
      expect(typeof saved[0]!.at).toBe("number");
      // der Hauptschlüssel enthält jetzt den neuen, lesbaren Stand
      const stored = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null") as {
        jobs: { id: string }[];
      };
      expect(stored.jobs.map((j) => j.id)).toEqual(["j1"]);
      expect(store.readPreservedUnreadable(store.getActiveScope())).toEqual(saved);
    },
  );

  it("jede weitere Speicherung erzeugt keine weitere Sicherung", async () => {
    window.localStorage.setItem(GUEST_KEY, "garbage");
    const store = await freshStore();
    store.loadFromStorage();
    store.saveJob(job("j1"));
    store.saveJob(job("j2"));
    store.saveJob(job("j3"));
    expect(preserved().map((p) => p.raw)).toEqual(["garbage"]);
  });

  it("fehlender Stand und leerer Text: keine Sicherung, Verhalten wie bisher", async () => {
    let store = await freshStore();
    store.loadFromStorage();
    store.saveJob(job("j1"));
    expect(window.localStorage.getItem(SIDE_KEY)).toBeNull();
    window.localStorage.clear();
    window.localStorage.setItem(GUEST_KEY, "");
    store = await freshStore();
    store.loadFromStorage();
    store.saveJob(job("j1"));
    expect(window.localStorage.getItem(SIDE_KEY)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null")).toMatchObject({
      jobs: [{ id: "j1" }],
    });
  });

  it("lesbarer Stand (auch Altformat/Teilobjekt): keine Sicherung, Daten bleiben erhalten", async () => {
    window.localStorage.setItem(GUEST_KEY, JSON.stringify({ jobs: [job("old")], shifts: [] }));
    const store = await freshStore();
    store.loadFromStorage();
    expect(store.getData().jobs.map((j) => j.id)).toEqual(["old"]);
    store.saveJob(job("new"));
    expect(window.localStorage.getItem(SIDE_KEY)).toBeNull();
    const stored = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null") as {
      jobs: { id: string }[];
    };
    expect(stored.jobs.map((j) => j.id).sort()).toEqual(["new", "old"]);
  });

  it("Speicher voll bei der Sicherung: unlesbarer Wert bleibt unberührt, Fehler wird gemeldet; danach erholt sich der Ablauf", async () => {
    window.localStorage.setItem(GUEST_KEY, "garbage");
    const flaky = installFlakyStorage();
    const store = await freshStore();
    const seen: boolean[] = [];
    store.onPersistError((failed) => seen.push(failed));
    store.loadFromStorage();

    flaky.failSet = (key) => key.startsWith("minijob-tracker-corrupt-v1");
    store.saveJob(job("j1"));
    expect(store.isPersistFailed()).toBe(true);
    expect(seen).toEqual([true]);
    expect(window.localStorage.getItem(GUEST_KEY)).toBe("garbage"); // NICHT überschrieben
    expect(window.localStorage.getItem(SIDE_KEY)).toBeNull();
    expect(flaky.setCalls).not.toContain(GUEST_KEY); // der Hauptwert wurde nicht einmal versucht
    expect(store.getData().jobs.map((j) => j.id)).toEqual(["j1"]); // Eingabe bleibt im Arbeitsspeicher

    flaky.failSet = () => false;
    store.saveJob(job("j2"));
    expect(store.isPersistFailed()).toBe(false);
    expect(seen).toEqual([true, false]);
    expect(preserved().map((p) => p.raw)).toEqual(["garbage"]);
    expect(JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null")).toMatchObject({
      jobs: [{ id: "j1" }, { id: "j2" }],
    });
  });

  it("Speicher voll beim Schreiben des Hauptwertes nach gelungener Sicherung: wiederholter Versuch dupliziert die Sicherung nicht", async () => {
    window.localStorage.setItem(GUEST_KEY, "garbage");
    const flaky = installFlakyStorage();
    const store = await freshStore();
    store.loadFromStorage();
    flaky.failSet = (key) => key === GUEST_KEY;
    store.saveJob(job("j1"));
    store.saveJob(job("j2"));
    expect(store.isPersistFailed()).toBe(true);
    expect(window.localStorage.getItem(GUEST_KEY)).toBe("garbage");
    expect(preserved().map((p) => p.raw)).toEqual(["garbage"]); // einmal gesichert, nicht doppelt
    flaky.failSet = () => false;
    store.saveJob(job("j3"));
    expect(store.isPersistFailed()).toBe(false);
    expect(preserved()).toHaveLength(1);
    expect(JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null")).toMatchObject({
      jobs: [{ id: "j1" }, { id: "j2" }, { id: "j3" }],
    });
  });

  it("blockierter Speicher (Lesen wirft): kein Absturz, Fehler wird gemeldet, nichts wird geschrieben", async () => {
    const flaky = installFlakyStorage();
    const store = await freshStore();
    store.loadFromStorage();
    flaky.failGet = true;
    flaky.setCalls.length = 0;
    expect(() => store.saveJob(job("j1"))).not.toThrow();
    expect(store.isPersistFailed()).toBe(true);
    expect(flaky.setCalls).toEqual([]);
  });

  it("von der Normalisierung tolerierte Formen gelten als lesbar (keine Sicherung, Verhalten wie bisher)", async () => {
    window.localStorage.setItem(GUEST_KEY, '{"shifts":[null]}');
    const store = await freshStore();
    store.loadFromStorage();
    store.saveJob(job("j1"));
    expect(window.localStorage.getItem(SIDE_KEY)).toBeNull();
    expect(store.isPersistFailed()).toBe(false);
  });

  it("wiederholte Wiederherstellungsversuche über Sitzungen: gleicher Text einmal, verschiedene Texte nacheinander, höchstens drei", async () => {
    const session = async (raw: string) => {
      window.localStorage.setItem(GUEST_KEY, raw);
      const store = await freshStore();
      store.loadFromStorage();
      store.saveJob(job("x"));
      expect(store.isPersistFailed()).toBe(false);
    };
    await session("corrupt-A");
    await session("corrupt-B");
    expect(preserved().map((p) => p.raw)).toEqual(["corrupt-A", "corrupt-B"]);
    await session("corrupt-A"); // schon gesichert: kein Duplikat
    expect(preserved().map((p) => p.raw)).toEqual(["corrupt-A", "corrupt-B"]);
    await session("corrupt-C");
    await session("corrupt-D"); // vierter verschiedener Text: ältester wird verdrängt (dokumentiert)
    expect(preserved().map((p) => p.raw)).toEqual(["corrupt-B", "corrupt-C", "corrupt-D"]);
  });

  it("eine selbst unlesbare Sicherungsliste wird nie überschrieben: nicht speichern, melden", async () => {
    window.localStorage.setItem(SIDE_KEY, "not a list");
    window.localStorage.setItem(GUEST_KEY, "garbage");
    const store = await freshStore();
    store.loadFromStorage();
    store.saveJob(job("j1"));
    expect(store.isPersistFailed()).toBe(true);
    expect(window.localStorage.getItem(SIDE_KEY)).toBe("not a list");
    expect(window.localStorage.getItem(GUEST_KEY)).toBe("garbage");
  });

  it("Konto-Scope: Sicherung liegt unter dem Konto-Schlüssel und wird beim Löschen der Kontodaten entfernt; Gast-Sicherung bleibt", async () => {
    const { userScope, clearUserScopeLocalData, scopedKey } = await import("./storage-scope");
    const scope = userScope("user-1");
    window.localStorage.setItem(scopedKey("minijob-tracker-v1", scope), "garbage-user");
    window.localStorage.setItem(GUEST_KEY, "garbage-guest");
    const store = await freshStore();
    store.loadFromStorage();
    store.saveJob(job("g1")); // Gast-Scope speichert -> Gast-Sicherung
    store.activateScope(scope);
    store.saveJob(job("u1")); // Konto-Scope speichert -> Konto-Sicherung
    expect(store.readPreservedUnreadable(scope).map((p) => p.raw)).toEqual(["garbage-user"]);
    expect(preserved().map((p) => p.raw)).toEqual(["garbage-guest"]);
    clearUserScopeLocalData("user-1");
    expect(window.localStorage.getItem(scopedKey("minijob-tracker-corrupt-v1", scope))).toBeNull();
    expect(preserved().map((p) => p.raw)).toEqual(["garbage-guest"]);
  });

  it("zwei Stores (zwei Tabs) mit demselben unlesbaren Text sichern ihn genau einmal", async () => {
    window.localStorage.setItem(GUEST_KEY, "garbage");
    const a = await freshStore();
    a.loadFromStorage();
    const b = await freshStore();
    b.loadFromStorage();
    a.saveJob(job("a"));
    // Tab B sieht jetzt einen lesbaren Stand von A; sein eigenes erstes Speichern darf nichts mehr sichern müssen
    b.saveJob(job("b"));
    expect(preserved().map((p) => p.raw)).toEqual(["garbage"]);
  });
});

/**
 * Phase 5.26.3 (R-1, Einschränkung L3): Der Stand kann NACH dem ersten Speichern einer Sitzung unlesbar werden
 * (anderer Tab, Erweiterung, DevTools, abgebrochener Schreibvorgang). Auch dann muss der Originaltext vor dem
 * Überschreiben gesichert werden. "Zweiter Tab" wird als Rohschreibzugriff auf denselben Schlüssel nachgestellt: die
 * App selbst schreibt immer `JSON.stringify(state)` und kann so nie unlesbaren Text erzeugen.
 */
describe("R-1 L3 – Unlesbarkeit nach dem ersten Speichern derselben Sitzung", () => {
  const CORRUPT = '{"jobs":[{"id":"precious","name":"nicht verlieren"';
  const CORRUPT_2 = "second {{ corruption";

  it("Vorher: Unlesbar vor dem ersten Speichern wird gesichert (Kontrolle, unverändertes Verhalten)", async () => {
    window.localStorage.setItem(GUEST_KEY, CORRUPT);
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]);
  });

  it("L3: Unlesbar nach dem ersten Speichern desselben Tabs wird beim nächsten Speichern gesichert", async () => {
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1")); // erstes Speichern der Sitzung (Stand fehlt)
    window.localStorage.setItem(GUEST_KEY, CORRUPT); // Außenstehender macht den Wert unlesbar
    a.saveJob(job("a2"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]); // Originaltext exakt gesichert
    const primary = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null");
    expect(primary.jobs.map((j: { id: string }) => j.id).sort()).toEqual(["a1", "a2"]); // Hauptwert wieder lesbar
    expect(a.isPersistFailed()).toBe(false);
  });

  it("zweiter Store/Tab macht den Wert unlesbar, nachdem beide gespeichert haben: Tab A sichert beim nächsten Speichern", async () => {
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1"));
    const b = await freshStore(); // zweite Modulinstanz = zweiter Tab (eigener Speicher im Arbeitsspeicher)
    b.loadFromStorage();
    b.saveJob(job("b1"));
    window.localStorage.setItem(GUEST_KEY, CORRUPT); // Rohschreibzugriff aus Tab B
    a.saveJob(job("a2"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]);
    // auch Tab B sichert nichts doppelt, wenn er danach speichert (Stand ist wieder lesbar)
    b.saveJob(job("b2"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]);
  });

  it("Speicher voll bei der Sicherung nach dem ersten Speichern: unlesbarer Wert bleibt unberührt, danach klappt es", async () => {
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1"));
    window.localStorage.setItem(GUEST_KEY, CORRUPT);
    const flaky = installFlakyStorage();
    flaky.failSet = (key) => key === SIDE_KEY;
    a.saveJob(job("a2"));
    expect(window.localStorage.getItem(GUEST_KEY)).toBe(CORRUPT); // nicht überschrieben
    expect(window.localStorage.getItem(SIDE_KEY)).toBeNull();
    expect(a.isPersistFailed()).toBe(true);
    flaky.failSet = () => false; // Platz wieder frei
    a.saveJob(job("a3"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]);
    expect(a.isPersistFailed()).toBe(false);
    expect(
      JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null").jobs.length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("blockierter Speicher (Lesen wirft) nach dem ersten Speichern: nichts wird überschrieben, Fehler gemeldet", async () => {
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1"));
    const before = window.localStorage.getItem(GUEST_KEY);
    const flaky = installFlakyStorage();
    flaky.failGet = true;
    a.saveJob(job("a2"));
    expect(a.isPersistFailed()).toBe(true);
    expect(flaky.setCalls).toEqual([]); // es wurde gar nichts geschrieben
    flaky.failGet = false;
    expect(window.localStorage.getItem(GUEST_KEY)).toBe(before);
  });

  it("gültiger Stand von einem anderen Tab geändert: bleibt gültig, keine Sicherung, wird zusammengeführt (D-2)", async () => {
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1"));
    const b = await freshStore();
    b.loadFromStorage();
    b.saveJob(job("b1")); // Tab B schreibt gültige Daten (Tab B hat a1 aus dem Speicher geladen)
    const afterB = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null");
    expect(afterB.jobs.map((j: { id: string }) => j.id).sort()).toEqual(["a1", "b1"]);
    a.saveJob(job("a2")); // Tab A kennt b1 nicht: der Stand aus dem Speicher wird dreiseitig zusammengeführt (D-2)
    expect(preserved()).toEqual([]);
    const afterA = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null");
    expect(afterA.jobs.map((j: { id: string }) => j.id).sort()).toEqual(["a1", "a2", "b1"]);
    expect(a.isPersistFailed()).toBe(false);
  });

  it("wiederholtes Speichern erzeugt keine Dubletten; neuer unlesbarer Text wird zusätzlich gesichert", async () => {
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1"));
    window.localStorage.setItem(GUEST_KEY, CORRUPT);
    a.saveJob(job("a2"));
    a.saveJob(job("a3"));
    a.saveJob(job("a4"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]);
    window.localStorage.setItem(GUEST_KEY, CORRUPT); // derselbe Text erneut von außen
    a.saveJob(job("a5"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]); // keine Dublette
    window.localStorage.setItem(GUEST_KEY, CORRUPT_2); // anderer Text
    a.saveJob(job("a6"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT, CORRUPT_2]);
  });

  it("gelöschter Stand (Schlüssel entfernt) nach dem ersten Speichern: normales Speichern, keine Sicherung", async () => {
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1"));
    window.localStorage.removeItem(GUEST_KEY);
    a.saveJob(job("a2"));
    expect(preserved()).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null").jobs.length).toBe(2);
  });

  it("Leistung: aufeinanderfolgendes Speichern parst den eigenen, unveränderten Wert nicht erneut", async () => {
    const a = await freshStore();
    a.loadFromStorage();
    a.saveJob(job("a1")); // Prüfung des Anfangsstands (Schlüssel fehlt) und erste Schrift
    a.saveJob(job("a2"));
    const spy = vi.spyOn(JSON, "parse");
    try {
      a.saveJob(job("a3"));
      a.saveJob(job("a4"));
      const stored = window.localStorage.getItem(GUEST_KEY) ?? "";
      expect(
        spy.mock.calls.filter(
          ([text]) =>
            typeof text === "string" && text.length > 20 && stored.startsWith(text.slice(0, 20)),
        ),
      ).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});

/**
 * Phase 5.26.4: Lebenszyklus des zuletzt geschriebenen Textes (`lastWrittenRaw`). Beim Verlassen eines Namensraums
 * (Logout, Kontowechsel, Löschung mit anschließendem Abmelden) darf der gesamte Datentext dieses Namensraums nicht im
 * Arbeitsspeicher des Stores zurückbleiben. Beobachtbar ist das nur über das Verhalten: ein freigegebener Eintrag zwingt
 * das nächste Speichern dazu, den vorhandenen Text wieder zu prüfen (zu parsen); ein behaltener Eintrag nicht.
 */
describe("R-1 Speicher-Lebenszyklus – Namensraumwechsel gibt den gemerkten Text frei", () => {
  const CORRUPT = '{"jobs":[{"id":"precious","name":"nicht verlieren"';

  /** Wie oft wurde exakt `text` geparst, während `run` lief? */
  function parseCountOf(text: string, run: () => void): number {
    const spy = vi.spyOn(JSON, "parse");
    try {
      run();
      return spy.mock.calls.filter(([arg]) => arg === text).length;
    } finally {
      spy.mockRestore();
    }
  }

  it("Kontrolle: im selben Namensraum wird der eigene, unveränderte Text nicht erneut geparst", async () => {
    const store = await freshStore();
    store.loadFromStorage();
    store.saveJob(job("g1"));
    const stored = window.localStorage.getItem(GUEST_KEY) ?? "";
    expect(parseCountOf(stored, () => store.saveJob(job("g2")))).toBe(0);
  });

  it("Wechsel auf den bereits aktiven Namensraum (No-op) gibt nichts frei", async () => {
    const store = await freshStore();
    const { GUEST_SCOPE } = await import("./storage-scope");
    store.loadFromStorage();
    store.saveJob(job("g1"));
    expect(store.activateScope(GUEST_SCOPE)).toBe(false); // schon aktiv
    const stored = window.localStorage.getItem(GUEST_KEY) ?? "";
    expect(parseCountOf(stored, () => store.saveJob(job("g2")))).toBe(0);
  });

  it("Verlassen und Wiedereintreten: der gemerkte Text des verlassenen Namensraums ist freigegeben (erstes Speichern prüft erneut)", async () => {
    const store = await freshStore();
    const { userScope, GUEST_SCOPE } = await import("./storage-scope");
    store.loadFromStorage();
    store.saveJob(job("g1")); // Gast-Namensraum: Text gemerkt
    store.activateScope(userScope("u1")); // Gast wird verlassen
    store.activateScope(GUEST_SCOPE); // und wieder betreten
    const stored = window.localStorage.getItem(GUEST_KEY) ?? "";
    expect(stored).not.toBe("");
    expect(parseCountOf(stored, () => store.saveJob(job("g2")))).toBe(1); // geprüft, nicht blind vertraut
    // danach gilt wieder die schnelle Kurzprüfung
    const storedAfter = window.localStorage.getItem(GUEST_KEY) ?? "";
    expect(parseCountOf(storedAfter, () => store.saveJob(job("g3")))).toBe(0);
  });

  it("Kontolöschung mit anschließendem Abmelden: wieder angelegter Schlüssel wird nicht aufgrund eines alten Eintrags vertraut", async () => {
    const store = await freshStore();
    const { userScope, GUEST_SCOPE, clearUserScopeLocalData, scopedKey } =
      await import("./storage-scope");
    const scope = userScope("deleted-user");
    const userKey = scopedKey("minijob-tracker-v1", scope);
    store.loadFromStorage();
    store.activateScope(scope);
    store.saveJob(job("u1"));
    const oldText = window.localStorage.getItem(userKey) ?? "";
    expect(oldText).not.toBe("");
    clearUserScopeLocalData("deleted-user"); // wie deleteMyAccount
    expect(window.localStorage.getItem(userKey)).toBeNull();
    store.activateScope(GUEST_SCOPE); // wie das SIGNED_OUT-Ereignis (cloud.ts leaveAccountScope)
    window.localStorage.setItem(userKey, oldText); // derselbe Schlüssel taucht mit demselben Text wieder auf
    store.activateScope(scope);
    expect(parseCountOf(oldText, () => store.saveJob(job("u2")))).toBe(1);
  });

  it("L3 funktioniert nach dem Wechsel weiter: Unlesbarkeit nach Verlassen, Wiedereintreten und Speichern wird gesichert", async () => {
    const store = await freshStore();
    const { userScope, GUEST_SCOPE, scopedKey } = await import("./storage-scope");
    const scope = userScope("u1");
    const userKey = scopedKey("minijob-tracker-v1", scope);
    const userSide = scopedKey("minijob-tracker-corrupt-v1", scope);
    store.loadFromStorage();
    store.activateScope(scope);
    store.saveJob(job("u1"));
    store.activateScope(GUEST_SCOPE);
    store.activateScope(scope);
    store.saveJob(job("u2"));
    window.localStorage.setItem(userKey, CORRUPT);
    store.saveJob(job("u3"));
    expect(
      (JSON.parse(window.localStorage.getItem(userSide) ?? "[]") as { raw: string }[]).map(
        (p) => p.raw,
      ),
    ).toEqual([CORRUPT]);
    expect(store.isPersistFailed()).toBe(false);
  });

  it("anderer Namensraum bleibt geschützt: Löschen eines fremden Kontos und Wechsel berühren den aktiven Gast-Schutz nicht", async () => {
    const store = await freshStore();
    const { userScope, GUEST_SCOPE, clearUserScopeLocalData } = await import("./storage-scope");
    store.loadFromStorage();
    store.saveJob(job("g1")); // Gast aktiv, Text gemerkt
    store.activateScope(userScope("other")); // Gast verlassen (Eintrag freigegeben)
    store.saveJob(job("o1"));
    window.localStorage.setItem(GUEST_KEY, CORRUPT); // Gast-Schlüssel wird von außen unlesbar, während er nicht aktiv ist
    clearUserScopeLocalData("unrelated-user"); // fremdes Konto, nichts passiert
    store.activateScope(GUEST_SCOPE);
    store.saveJob(job("g2")); // erstes Speichern im Gast: unlesbarer Text wird gesichert
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]);
  });

  it("Aufbewahrung und Dubletten unverändert über Namensraumwechsel hinweg", async () => {
    window.localStorage.setItem(GUEST_KEY, CORRUPT);
    const store = await freshStore();
    const { userScope, GUEST_SCOPE } = await import("./storage-scope");
    store.loadFromStorage();
    store.saveJob(job("g1")); // sichert CORRUPT
    store.activateScope(userScope("u1"));
    store.activateScope(GUEST_SCOPE);
    window.localStorage.setItem(GUEST_KEY, CORRUPT); // derselbe Text erneut
    store.saveJob(job("g2"));
    expect(preserved().map((p) => p.raw)).toEqual([CORRUPT]); // keine Dublette
    expect(store.getData().jobs.map((j) => j.id)).toContain("g2");
  });
});
