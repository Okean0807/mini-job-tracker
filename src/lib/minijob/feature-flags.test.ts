import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CLOUD_FEATURES_ENABLED,
  SICK_PAY_ESTIMATE_ENABLED,
  VOICE_INPUT_ENABLED,
  isCloudEnabled,
  isSickPayEstimateEnabled,
  isVoiceInputEnabled,
  setFeatureOverridesForTest,
} from "./feature-flags";

afterEach(() => setFeatureOverridesForTest({ sickPay: true }));

describe("v1.1 Release-Flags (Cloud an; D-30, D-31 weiter aus)", () => {
  it("hat im Release-Stand Cloud an, EntgFG-Schätzung und Sprache aus", () => {
    // Die Test-Setup-Datei schaltet sickPay für Alt-Tests ein → Release-Stand herstellen.
    setFeatureOverridesForTest({});
    expect(CLOUD_FEATURES_ENABLED).toBe(true);
    expect(SICK_PAY_ESTIMATE_ENABLED).toBe(false);
    expect(VOICE_INPUT_ENABLED).toBe(false);
    expect(isCloudEnabled()).toBe(true);
    expect(isSickPayEstimateEnabled()).toBe(false);
    expect(isVoiceInputEnabled()).toBe(false);
  });

  it("lassen sich in Tests einzeln überschreiben und zurücksetzen", () => {
    setFeatureOverridesForTest({ cloud: false, voice: true });
    expect(isCloudEnabled()).toBe(false);
    expect(isVoiceInputEnabled()).toBe(true);
    expect(isSickPayEstimateEnabled()).toBe(false);
    setFeatureOverridesForTest({});
    expect(isCloudEnabled()).toBe(true);
  });

  it("Overrides überstehen vi.resetModules()", async () => {
    setFeatureOverridesForTest({ sickPay: true });
    vi.resetModules();
    const fresh = await import("./feature-flags");
    expect(fresh.isSickPayEstimateEnabled()).toBe(true);
  });
});
