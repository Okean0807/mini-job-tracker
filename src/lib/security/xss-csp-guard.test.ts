import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { applySecurityHeaders, buildCspHeader, injectScriptNonce } from "./csp";

const root = process.cwd();

function listSrcFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) listSrcFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

describe("XSS & CSP security guards (T-44 / T-45)", () => {
  it("has no dangerouslySetInnerHTML, innerHTML, eval, or new Function in src/", () => {
    const files = listSrcFiles(resolve(root, "src"));
    const hits: string[] = [];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      const rel = relative(root, file);
      if (/\bdangerouslySetInnerHTML\b/.test(src)) hits.push(`${rel}:dangerouslySetInnerHTML`);
      if (/\.innerHTML\b/.test(src)) hits.push(`${rel}:innerHTML`);
      if (/\beval\s*\(/.test(src)) hits.push(`${rel}:eval`);
      if (/\bnew\s+Function\s*\(/.test(src)) hits.push(`${rel}:new-Function`);
    }
    expect(hits).toEqual([]);
  });

  it("vercel.json defines security headers globally and static CSP on /assets/(.*) without hardcoded Supabase refs", () => {
    const raw = readFileSync(resolve(root, "vercel.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    const globalRule = parsed.headers.find((h) => h.source === "/(.*)");
    const assetsRule = parsed.headers.find((h) => h.source === "/assets/(.*)");
    expect(globalRule).toBeTruthy();
    expect(assetsRule).toBeTruthy();

    const globalMap = new Map(globalRule!.headers.map((h) => [h.key.toLowerCase(), h.value]));
    expect(globalMap.get("x-content-type-options")).toBe("nosniff");
    expect(globalMap.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(globalMap.get("x-frame-options")).toBe("DENY");
    expect(globalMap.get("permissions-policy")).toContain("geolocation=(self)");
    // No duplicate static CSP on /(.*) that would intersect the per-request SSR nonce CSP
    expect(globalMap.has("content-security-policy")).toBe(false);

    const assetsMap = new Map(assetsRule!.headers.map((h) => [h.key.toLowerCase(), h.value]));
    const csp = assetsMap.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("https://*.supabase.co");
    expect(csp).toContain("https://nominatim.openstreetmap.org");
    expect(csp).not.toMatch(/https:\/\/[a-z]{20}\.supabase\.co/);
  });

  it("applySecurityHeaders injects unique per-request CSP nonce onto SSR inline scripts without unsafe-inline", async () => {
    const sampleHtml =
      '<!doctype html><html><body><script data-tsr-stream-part="">self.$R=[];</script><script type="module" src="/assets/app.js"></script><script>document.currentScript.remove();</script></body></html>';

    const res1 = await applySecurityHeaders(
      new Response(sampleHtml, { headers: { "content-type": "text/html; charset=utf-8" } }),
    );
    const res2 = await applySecurityHeaders(
      new Response(sampleHtml, { headers: { "content-type": "text/html; charset=utf-8" } }),
    );

    const csp1 = res1.headers.get("content-security-policy") ?? "";
    const csp2 = res2.headers.get("content-security-policy") ?? "";
    const m1 = csp1.match(/script-src 'self' 'nonce-([^']+)'/);
    const m2 = csp2.match(/script-src 'self' 'nonce-([^']+)'/);
    expect(m1?.[1]).toBeTruthy();
    expect(m2?.[1]).toBeTruthy();
    expect(m1![1]).not.toBe(m2![1]);
    expect(csp1).not.toMatch(/script-src[^;]*'unsafe-inline'/);

    const body1 = await res1.text();
    const scripts = [...body1.matchAll(/<script\b([^>]*)>/gi)];
    expect(scripts).toHaveLength(3);
    for (const s of scripts) {
      expect(s[1]).toContain(`nonce="${m1![1]}"`);
    }

    expect(injectScriptNonce('<script nonce="existing"></script>', "new")).toBe(
      '<script nonce="existing"></script>',
    );
    expect(buildCspHeader("abc")).toContain("script-src 'self' 'nonce-abc'");
  });

  it("pending v1.1 SQL migration and rollback cover consent table, RPCs, trigger 42501, and CHECK NOT VALID", () => {
    const fwd = readFileSync(
      resolve(root, "supabase/pending/20261214000000_v11_cloud_consent_and_e2e_guard.sql"),
      "utf8",
    );
    const rb = readFileSync(
      resolve(
        root,
        "supabase/pending/rollback/20261214000000_v11_cloud_consent_and_e2e_guard.rollback.sql",
      ),
      "utf8",
    );

    expect(fwd).toMatch(/CREATE TABLE IF NOT EXISTS public\.user_cloud_consent/i);
    expect(fwd).toMatch(/ENABLE ROW LEVEL SECURITY/i);
    expect(fwd).toMatch(/FUNCTION public\.grant_cloud_consent/i);
    expect(fwd).toMatch(/FUNCTION public\.withdraw_cloud_consent/i);
    expect(fwd).toMatch(/SECURITY DEFINER/i);
    expect(fwd).toMatch(/SET search_path = public, pg_temp/i);
    expect(fwd).toMatch(/DELETE FROM public\.backups\s+WHERE user_id = v_uid/i);
    expect(fwd).toMatch(/FUNCTION public\.enforce_backups_consent/i);
    expect(fwd).toMatch(/USING ERRCODE = '42501'/i);
    expect(fwd).toMatch(/ADD CONSTRAINT backups_payload_e2e_v1_check/i);
    expect(fwd).toMatch(/NOT VALID;/i);
    expect(fwd).toMatch(/'shifts'/);
    expect(fwd).toMatch(/'jobs'/);

    expect(rb).toMatch(/DROP CONSTRAINT IF EXISTS backups_payload_e2e_v1_check/i);
    expect(rb).toMatch(/DROP TRIGGER IF EXISTS trg_enforce_backups_consent/i);
    expect(rb).toMatch(/DROP FUNCTION IF EXISTS public\.enforce_backups_consent/i);
    expect(rb).toMatch(/DROP FUNCTION IF EXISTS public\.withdraw_cloud_consent/i);
    expect(rb).toMatch(/DROP FUNCTION IF EXISTS public\.grant_cloud_consent/i);
    expect(rb).toMatch(/DROP TABLE IF EXISTS public\.user_cloud_consent/i);
  });
});
