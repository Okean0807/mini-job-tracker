import { describe, expect, it } from "vitest";

import { stripDeviceAuthForCloud, withoutDeviceAuth } from "./device-auth";
import { DEFAULT_SETTINGS, type AppData, type Settings } from "./types";

function base(settings: Partial<Settings> = {}): AppData {
  return {
    shifts: [{ id: "s1" } as AppData["shifts"][number]],
    jobs: [],
    customers: [],
    projects: [],
    payments: [],
    goals: [],
    orders: [],
    objects: [],
    settings: { ...DEFAULT_SETTINGS, ...settings },
    timer: { startedAt: 1, breakMinutes: 0 },
  };
}

describe("stripDeviceAuthForCloud", () => {
  it("removes pin, credential id, and clears lock flags; drops timer", () => {
    const out = stripDeviceAuthForCloud(
      base({
        pinEnabled: true,
        pin: "4242",
        biometric: true,
        biometricCredentialId: "cred-abc",
        monthlyLimit: 556,
      }),
    );
    expect(out.timer).toBeNull();
    expect(out.settings.pin).toBeUndefined();
    expect(out.settings.biometricCredentialId).toBeUndefined();
    expect(out.settings.pinEnabled).toBe(false);
    expect(out.settings.biometric).toBe(false);
    expect(out.settings.monthlyLimit).toBe(556);
    expect(out.shifts).toHaveLength(1);
  });

  it("does not mutate the source object", () => {
    const src = base({ pinEnabled: true, pin: "9999" });
    stripDeviceAuthForCloud(src);
    expect(src.settings.pin).toBe("9999");
    expect(src.settings.pinEnabled).toBe(true);
    expect(src.timer).not.toBeNull();
  });
});

describe("withoutDeviceAuth", () => {
  it("drops PIN and WebAuthn id, clears the lock flags, keeps everything else", () => {
    const source = {
      ...DEFAULT_SETTINGS,
      pinEnabled: true,
      pin: "7777",
      biometric: true,
      biometricCredentialId: "remote-cred",
      monthlyLimit: 520,
    };
    const out = withoutDeviceAuth(source);
    expect(out).toEqual({ ...DEFAULT_SETTINGS, monthlyLimit: 520 });
    expect(source.pin).toBe("7777");
  });
});
