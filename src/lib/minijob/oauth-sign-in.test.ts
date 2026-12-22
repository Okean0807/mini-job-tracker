import { describe, expect, it, vi, beforeEach } from "vitest";

const signInWithOAuth = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      signInWithOAuth: (...args: unknown[]) => signInWithOAuth(...args),
    },
  },
}));

describe("signInWithOAuthProvider", () => {
  beforeEach(() => {
    signInWithOAuth.mockReset();
    signInWithOAuth.mockResolvedValue({ data: { url: "https://example", provider: "google" }, error: null });
  });

  it("calls supabase.auth.signInWithOAuth with google and redirectTo (not Lovable broker)", async () => {
    const { signInWithOAuthProvider } = await import("./oauth-sign-in");
    const result = await signInWithOAuthProvider("google", "https://app-example.vercel.app/einstellungen");
    expect(result.error).toBeNull();
    expect(signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "https://app-example.vercel.app/einstellungen",
        skipBrowserRedirect: false,
        queryParams: { prompt: "select_account" },
      },
    });
  });

  it("defaults redirectTo to /einstellungen on current origin", async () => {
    vi.stubGlobal("window", { location: { origin: "https://app.example" } });
    vi.resetModules();
    const { signInWithOAuthProvider } = await import("./oauth-sign-in");
    await signInWithOAuthProvider("google");
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "https://app.example/einstellungen",
        skipBrowserRedirect: false,
        queryParams: { prompt: "select_account" },
      },
    });
    vi.unstubAllGlobals();
  });

  it("on a Preview deployment, redirectTo is that deployment's /einstellungen", async () => {
    const preview = "https://mini-job-tracker-abc123-example-team.vercel.app";
    vi.stubGlobal("window", { location: { origin: preview } });
    vi.resetModules();
    const { signInWithOAuthProvider } = await import("./oauth-sign-in");
    await signInWithOAuthProvider("google");
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: `${preview}/einstellungen`,
        skipBrowserRedirect: false,
        queryParams: { prompt: "select_account" },
      },
    });
    vi.unstubAllGlobals();
  });

  it("propagates supabase errors", async () => {
    signInWithOAuth.mockResolvedValue({ data: { url: null, provider: "google" }, error: new Error("provider disabled") });
    const { signInWithOAuthProvider } = await import("./oauth-sign-in");
    const result = await signInWithOAuthProvider("google", "https://example.com/einstellungen");
    expect(result.error?.message).toBe("provider disabled");
  });

  it("exports only google as OAuthProvider (Apple absent from public API)", async () => {
    const mod = await import("./oauth-sign-in");
    // Type-level: OAuthProvider is "google". Runtime sanity: no apple helper.
    expect(typeof mod.signInWithOAuthProvider).toBe("function");
    expect(Object.keys(mod)).not.toContain("signInWithApple");
  });
});
