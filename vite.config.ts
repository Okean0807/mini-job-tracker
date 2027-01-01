// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only; default target cloudflare unless overridden), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
//
// Gate A (independent Vercel Preview): explicit nitro.preset = "vercel" for builds outside the
// Lovable sandbox. Inside Lovable sandbox the config still forces cloudflare-module — that is
// expected; see docs/VERCEL_PREVIEW.md.
import { readFileSync } from "node:fs";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";

const appVersion: string =
  (
    JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as {
      version?: string;
    }
  ).version ?? "0.0.0";

// Bridge SUPABASE_* → VITE_* at config load when VITE_* is empty/missing.
// Vite only statically replaces import.meta.env.VITE_* into client chunks;
// Vercel often has SUPABASE_* for SSR while VITE_* was unset → empty bake.
(() => {
  const url = process.env["VITE_SUPABASE_URL"]?.trim();
  if (!url && process.env["SUPABASE_URL"]?.trim()) {
    process.env["VITE_SUPABASE_URL"] = process.env["SUPABASE_URL"].trim();
  }
  const key = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]?.trim();
  if (!key && process.env["SUPABASE_PUBLISHABLE_KEY"]?.trim()) {
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = process.env["SUPABASE_PUBLISHABLE_KEY"].trim();
  }
})();

// Nitro vercel preset emits hashed client assets to .vercel/output/static (not Vite's dist).
// vite-plugin-pwa defaults globDirectory/swDest to vite.build.outDir (dist), so we remap outDir
// to the Nitro static root so generateSW precaches real production assets and ships /sw.js there.
const NITRO_VERCEL_STATIC = ".vercel/output/static";

export default defineConfig({
  nitro: {
    preset: "vercel",
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    build: {
      // Schriften nie als data:-URL einbetten: die CSP erlaubt nur `font-src 'self'`.
      assetsInlineLimit: (file: string) => (file.endsWith(".woff2") ? false : undefined),
    },
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    plugins: [
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: null,
        filename: "sw.js",
        outDir: NITRO_VERCEL_STATIC,
        // Public icons/manifest are copied by Nitro after client closeBundle; include them via
        // publicDir hashing so they still land in the precache manifest.
        includeAssets: [
          "favicon.png",
          "icons/**/*.png",
          "manifest.webmanifest",
          "sprites/*.svg",
          "theme-boot.js",
        ],
        devOptions: { enabled: false },
        manifest: false,
        workbox: {
          // Handles POST /share-target before the Workbox routes (which only serve GET).
          importScripts: ["/share-target-sw.js"],
          // Only hashed Vite client emit under assets/ — public icons/manifest come from
          // includeAssets (avoids duplicate entries when generateSW also runs after Nitro
          // copyPublicAssets).
          globPatterns: ["assets/**/*.{js,css,woff,woff2,svg,png,webp}"],
          // SSR app: do not bind navigations to a missing SPA index.html.
          navigateFallback: null,
          navigateFallbackDenylist: [/^\/~oauth/, /^\/api\//],
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === "navigate",
              handler: "NetworkFirst",
              options: { cacheName: "pages" },
            },
            {
              urlPattern: ({ request, sameOrigin }) =>
                sameOrigin && ["style", "script", "image", "font"].includes(request.destination),
              handler: "CacheFirst",
              options: {
                cacheName: "assets",
                expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
          ],
        },
      }),
    ],
  },
});
