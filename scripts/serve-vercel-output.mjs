#!/usr/bin/env node
/**
 * Opt-in local server for the PRODUCTION build (`npm run build` → `.vercel/output`), mimicking Vercel's
 * routing: first a file in `static/` (assets, sw.js, manifest, …), otherwise the SSR function.
 * Needed because `vite preview` cannot serve the Nitro "vercel" preset output (it looks for
 * `dist/server/server.js`). Not part of CI; nothing is deployed.
 *
 *   node scripts/serve-vercel-output.mjs [port]
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const port = Number(process.argv[2] ?? 4173);
const out = resolve(".vercel/output");
const staticDir = join(out, "static");
const fn = (await import(pathToFileURL(join(out, "functions/__server.func/index.mjs")).href))
  .default;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    const file = join(staticDir, rel);
    if (
      file.startsWith(staticDir) &&
      rel !== "/" &&
      (await stat(file).catch(() => null))?.isFile()
    ) {
      const headers = { "content-type": TYPES[extname(file)] ?? "application/octet-stream" };
      if (rel.startsWith("/assets/"))
        headers["cache-control"] = "public, max-age=31536000, immutable";
      res.writeHead(200, headers);
      res.end(await readFile(file));
      return;
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      body: ["GET", "HEAD"].includes(req.method ?? "GET") ? undefined : Buffer.concat(chunks),
    });
    const response = await fn.fetch(request, {});
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(String(error));
  }
}).listen(port, "127.0.0.1", () =>
  console.log(`serving .vercel/output on http://127.0.0.1:${port}`),
);
