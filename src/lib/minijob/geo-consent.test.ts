import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { hasGeoConsent, setGeoConsent } from "./geo-consent";
import { getData } from "./store";
import { currentPosition } from "./worklog";

/** D-31: navigator.geolocation erst nach Einwilligung; nie nach Ablehnung/Widerruf. */
const getCurrentPosition = vi.fn((ok: (p: unknown) => void) =>
  ok({ coords: { latitude: 52.5, longitude: 13.4 } }),
);

beforeEach(() => {
  getCurrentPosition.mockClear();
  Object.defineProperty(navigator, "geolocation", {
    value: { getCurrentPosition },
    configurable: true,
  });
});
afterEach(() => {
  setGeoConsent(false);
});

describe("Standort-Einwilligung", () => {
  it("Altbestand ohne geoConsent = keine Einwilligung → keine Abfrage", async () => {
    expect(getData().settings.geoConsent).toBeUndefined();
    expect(hasGeoConsent()).toBe(false);
    await expect(currentPosition()).rejects.toThrow("geo-consent-required");
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("nach Zustimmung wird abgefragt; granted + ISO-Zeitstempel gespeichert", async () => {
    setGeoConsent(true);
    const gc = getData().settings.geoConsent;
    expect(gc?.granted).toBe(true);
    expect(Number.isNaN(Date.parse(gc?.at ?? ""))).toBe(false);
    await expect(currentPosition()).resolves.toEqual({ lat: 52.5, lng: 13.4 });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it("nach Ablehnung keine Abfrage", async () => {
    setGeoConsent(false);
    expect(getData().settings.geoConsent?.granted).toBe(false);
    await expect(currentPosition()).rejects.toThrow("geo-consent-required");
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("nach Widerruf keine weitere Abfrage", async () => {
    setGeoConsent(true);
    await currentPosition();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    setGeoConsent(false);
    await expect(currentPosition()).rejects.toThrow("geo-consent-required");
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  });
});
