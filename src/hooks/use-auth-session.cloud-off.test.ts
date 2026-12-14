/**
 * D-29: Mit CLOUD_FEATURES_ENABLED=false greift useAuthSession nie auf Supabase zu
 * (kein Client, keine Session-Abfrage, keine Netzwerkanfrage) und meldet „signed_out“.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const touched = vi.hoisted(() => ({ count: 0 }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: new Proxy(
    {},
    {
      get() {
        touched.count += 1;
        throw new Error("supabase must not be touched");
      },
    },
  ),
}));

import { setFeatureOverridesForTest } from "@/lib/minijob/feature-flags";

import { useAuthSession } from "./use-auth-session";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  setFeatureOverridesForTest({});
  touched.count = 0;
});

function renderStatus(): string {
  let status = "";
  function Probe() {
    status = useAuthSession().status;
    return null;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(createElement(Probe)));
  act(() => root.unmount());
  return status;
}

describe("useAuthSession ohne Cloud", () => {
  it("meldet signed_out und berührt Supabase nie", () => {
    setFeatureOverridesForTest({ cloud: false });
    expect(renderStatus()).toBe("signed_out");
    expect(touched.count).toBe(0);
  });

  it("mit Cloud-Flag true (v1.1) wird Supabase wieder angefragt", () => {
    setFeatureOverridesForTest({ cloud: true });
    renderStatus();
    expect(touched.count).toBeGreaterThan(0);
  });
});
