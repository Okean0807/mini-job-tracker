import { afterEach, describe, expect, it, vi } from "vitest";

import { setFeatureOverridesForTest } from "./feature-flags";
import { listenOnce, voiceSupported } from "./voice";

/** D-31: Spracheingabe aus → Web Speech API wird nie aufgerufen, kein Mikrofon-Knopf. */
function installSpeech() {
  const ctor = vi.fn(function (this: Record<string, unknown>) {
    this["start"] = vi.fn();
  });
  const w = window as unknown as Record<string, unknown>;
  w["SpeechRecognition"] = ctor;
  w["webkitSpeechRecognition"] = ctor;
  return ctor;
}

afterEach(() => {
  const w = window as unknown as Record<string, unknown>;
  delete w["SpeechRecognition"];
  delete w["webkitSpeechRecognition"];
  setFeatureOverridesForTest({ sickPay: true });
});

describe("VOICE_INPUT_ENABLED", () => {
  it("false (Release-Stand): nicht unterstützt, listenOnce lehnt ab, Konstruktor nie aufgerufen", async () => {
    const ctor = installSpeech();
    setFeatureOverridesForTest({});
    expect(voiceSupported()).toBe(false);
    await expect(listenOnce()).rejects.toBeInstanceOf(Error);
    expect(ctor).not.toHaveBeenCalled();
  });

  it("true: unterstützt, Konstruktor wird aufgerufen", () => {
    const ctor = installSpeech();
    setFeatureOverridesForTest({ voice: true });
    expect(voiceSupported()).toBe(true);
    void listenOnce().catch(() => undefined);
    expect(ctor).toHaveBeenCalledTimes(1);
  });

  it("SpeechRecognition kommt im Quelltext nur in voice.ts vor", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f) && !/\.test\./.test(f)) {
          if (/SpeechRecognition/.test(readFileSync(p, "utf8"))) hits.push(p.replace(/\\/g, "/"));
        }
      }
    };
    walk("src");
    expect(hits).toEqual(["src/lib/minijob/voice.ts"]);
  });
});
