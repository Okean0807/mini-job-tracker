#!/usr/bin/env node
/**
 * Opt-in browser check for v1.0 (D-29/D-31): the REAL app on a 360 px phone screen, local data only.
 * Starts a Vite dev server and a dummy backend stub (nothing leaves the machine), walks
 * Übersicht → Jobs → Statistik → Dokumente → Einstellungen → Einrichtungsassistent and records every
 * network request. FAILS if any request goes to a Supabase host, Google OAuth or the dummy stub.
 * Optionally saves 360 px screenshots into the directory given as the first argument.
 * Not part of `vitest run` and not CI; Playwright is intentionally not a dependency.
 *
 *   node scripts/v1-offline-network-check.mjs [screenshot-dir]
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require("playwright");
} catch {
  console.error("Playwright is not installed (intentionally not a project dependency). Skipping.");
  process.exit(2);
}
const { chromium, devices } = playwright;

const shotDir = process.argv[2];
if (shotDir) mkdirSync(shotDir, { recursive: true });
const STUB_PORT = 5992;
const DEV_PORT = 5195;
// V1_CHECK_MODE=preview: gegen den gebauten Bundle (`npm run build` vorher) über `scripts/serve-vercel-output.mjs` (`vite preview` kann den Nitro-Vercel-Build nicht ausliefern), mit aktivem Service Worker.
const PREVIEW = process.env.V1_CHECK_MODE === "preview";
const KEY = "minijob-tracker-v1:guest";
const stubHits = [];
const stub = createServer((req, res) => {
  stubHits.push(req.url);
  res.statusCode = 404;
  res.end("{}");
}).listen(STUB_PORT, "127.0.0.1");
const env = {
  ...process.env,
  SUPABASE_URL: `http://127.0.0.1:${STUB_PORT}`,
  VITE_SUPABASE_URL: `http://127.0.0.1:${STUB_PORT}`,
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_TEST",
  VITE_SUPABASE_PROJECT_ID: "test",
};
const FORBIDDEN = [/supabase/i, /accounts\.google\.com/i, /googleapis\.com/i, /oauth/i];
const isForbidden = (url) => {
  try {
    const u = new URL(url);
    if (u.port === String(STUB_PORT)) return true;
    // Quelldateien des Vite-Dev-Servers (same-origin) sind kein Backend-Aufruf.
    if (u.origin === base) return /\/(auth|rest|functions|realtime)\/v1\b/.test(u.pathname);
    return FORBIDDEN.some((re) => re.test(u.host) || re.test(u.pathname));
  } catch {
    return false;
  }
};

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${detail}`}`);
  if (!ok) failures += 1;
};
const day = (active) => ({ active, start: "08:00", end: "12:00", breakMinutes: 0 });
const data = {
  settings: {
    onboarded: true,
    wizardCompletedAt: 1,
    language: "de",
    bundesland: "BE",
    defaultRate: 15,
    autoBackup: false,
  },
  jobs: [
    {
      id: "J",
      name: "Fest",
      color: "#123456",
      rate: 15,
      mode: "fest",
      employmentType: "minijob",
      startDate: "2026-01-01",
      week: [1, 1, 1, 1, 1, 0, 0].map((a) => day(!!a)),
    },
  ],
  shifts: [
    {
      id: "w1",
      jobId: "J",
      kind: "arbeit",
      date: "2026-11-02",
      start: "08:00",
      end: "12:00",
      breakMinutes: 0,
      rate: 15,
    },
    {
      id: "k1",
      jobId: "J",
      kind: "krank",
      date: "2026-11-09",
      start: "08:00",
      end: "12:00",
      breakMinutes: 0,
      rate: 15,
    },
    {
      id: "k2",
      jobId: "J",
      kind: "krank",
      date: "2026-11-10",
      start: "08:00",
      end: "12:00",
      breakMinutes: 0,
      rate: 15,
    },
  ],
};

const dev = PREVIEW
  ? spawn("node", ["scripts/serve-vercel-output.mjs", String(DEV_PORT)], {
      env,
      stdio: "ignore",
      detached: true,
    })
  : spawn(
      "npx",
      ["vite", "dev", "--port", String(DEV_PORT), "--host", "127.0.0.1", "--strictPort"],
      { env, stdio: "ignore", detached: true },
    );
const base = `http://127.0.0.1:${DEV_PORT}`;
const phone = {
  locale: "de-DE",
  ...devices["Pixel 5"],
  viewport: { width: 360, height: 740 },
  deviceScaleFactor: 2,
};

async function session(browser, seeded) {
  const context = await browser.newContext(phone);
  await context.clock.setFixedTime(new Date("2026-11-12T10:00:00"));
  const requests = [];
  context.on("request", (r) => requests.push(r.url()));
  if (seeded) {
    await context.addInitScript(
      ({ KEY, data }) => {
        if (localStorage.getItem(KEY)) return;
        localStorage.setItem("minijob-active-scope-v1", "guest");
        localStorage.setItem(KEY, JSON.stringify(data));
      },
      { KEY, data },
    );
  }
  const page = await context.newPage();
  return { context, page, requests };
}
const shot = async (page, name) => {
  if (shotDir) await page.screenshot({ path: join(shotDir, `${name}.png`) });
};

try {
  for (let i = 0; i < 90; i += 1) {
    try {
      if ((await fetch(`${base}/`)).ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  const browser = await chromium.launch();
  try {
    // ---- A: neuer Nutzer → Einrichtungsassistent (Schrittfolge ohne Google)
    {
      const { context, page, requests } = await session(browser, false);
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2000);
      const wizard = page.locator('[data-testid="wizard-host"]');
      await wizard.waitFor({ timeout: 15000 }).catch(() => {});
      const text0 = await wizard.innerText().catch(() => "");
      check(
        "Assistent erscheint beim ersten Start",
        /Willkommen|MiniJob/i.test(text0),
        text0.slice(0, 120),
      );
      await shot(page, "wizard-1-welcome");
      const next = () => page.getByRole("button", { name: /Weiter/ }).first();
      await next()
        .click()
        .catch(() => {});
      await page.waitForTimeout(500);
      const text1 = await wizard.innerText().catch(() => "");
      check("Kein Google-Anmeldeknopf im Assistenten", !/Google/i.test(text1), text1.slice(0, 200));
      check(
        "Hinweis 'bleiben auf diesem Gerät' im Assistenten",
        /auf diesem Gerät/.test(text1),
        text1.slice(0, 200),
      );
      await shot(page, "wizard-2-local");
      for (let step = 0; step < 4; step += 1) {
        // restliche Schritte durchklicken (Netzwerklog bleibt aktiv)
        if (
          await next()
            .isEnabled()
            .catch(() => false)
        )
          await next()
            .click()
            .catch(() => {});
        await page.waitForTimeout(300);
      }
      const bad = requests.filter(isForbidden);
      check("Assistent: 0 Anfragen an Supabase/Google-OAuth", bad.length === 0, bad.join(" | "));
      await context.close();
    }
    // ---- B: Rundgang durch die App mit Daten
    {
      const { context, page, requests } = await session(browser, true);
      const routes = [
        ["/", "uebersicht"],
        ["/jobs", "jobs"],
        ["/statistik", "statistik"],
        ["/dokumente", "dokumente"],
        ["/einstellungen", "einstellungen"],
        ["/datenschutz", "datenschutz"],
      ];
      if (PREVIEW) {
        await page.goto(`${base}/`, { waitUntil: "networkidle" });
        const swActive = await page.evaluate(() =>
          Promise.race([
            navigator.serviceWorker.ready.then((r) => Boolean(r.active)),
            new Promise((res) => setTimeout(() => res(false), 20000)),
          ]),
        );
        check("Service Worker ist aktiv (Preview des Builds)", swActive === true, String(swActive));
        await page.reload({ waitUntil: "networkidle" }); // ab jetzt vom Service Worker kontrolliert
        const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
        check("Seite wird vom Service Worker kontrolliert", controlled, String(controlled));
      }
      for (const [path, name] of routes) {
        await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
        await page.waitForTimeout(500);
        await shot(page, `app-${name}`);
        const body = await page.locator("body").innerText();
        if (path === "/einstellungen") {
          check(
            "Einstellungen: kein Konto-Tab / Google",
            !/Google|Konto/.test(await page.getByRole("tablist").innerText()),
            "",
          );
          check(
            "Einstellungen: Datenhinweis sichtbar",
            /nur auf diesem Gerät/.test(body),
            body.slice(0, 200),
          );
          check(
            "Einstellungen: Standort-Einwilligung sichtbar",
            /Standortabfrage: nicht erlaubt/.test(body),
            body.slice(0, 200),
          );
        }
        if (path === "/datenschutz") {
          check(
            "Datenschutz: finale lokale Fassung, keine Cloud-Dienste",
            /Stand: 10\.12\.2026/.test(body) &&
              !/Supabase|Gemini|Tavily|Anmeldung per Google/.test(body),
            body.slice(0, 200),
          );
        }
        if (path === "/dokumente") {
          check(
            "Dokumente: keine Upload-Funktion",
            !/hochladen|Datei auswählen/i.test(body),
            body.slice(0, 200),
          );
        }
        if (path === "/statistik" || path === "/") {
          check(
            `${path}: kein Abwesenheits-Betrag 'Lohnfortzahlung'`,
            !/Lohnfortzahlung|§ 3 EntgFG/.test(body),
            "",
          );
        }
      }
      const bad = requests.filter(isForbidden);
      check("Rundgang: 0 Anfragen an Supabase/Google-OAuth", bad.length === 0, bad.join(" | "));
      check("Dummy-Backend wurde nie angesprochen", stubHits.length === 0, stubHits.join(","));
      console.log(
        `INFO  ${requests.length} Anfragen insgesamt (alle lokal/same-origin: ${requests.every((u) => u.startsWith(base) || u.startsWith("data:") || u.startsWith("blob:"))})`,
      );
      // Einwilligungsdialog vor der ersten Standortabfrage
      await page.goto(`${base}/`, { waitUntil: "networkidle" });
      await context.grantPermissions([], { origin: base });
      let geoCalls = 0;
      await page.exposeFunction("__geoCalled", () => {
        geoCalls += 1;
      });
      await page.evaluate(() => {
        Object.defineProperty(navigator, "geolocation", {
          value: { getCurrentPosition: () => window.__geoCalled() },
          configurable: true,
        });
      });
      const fab = page.locator('[data-testid="dock-new-entry"]').first();
      if (await fab.count()) {
        await fab.click().catch(() => {});
        await page.waitForTimeout(600);
        // Abschnitt „Mehr“ aufklappen (enthält Standort-Knopf)
        const more = page
          .locator('[aria-expanded="false"]')
          .filter({ has: page.locator('[data-testid="entry-more-summary"]') })
          .first();
        if (await more.count()) await more.click().catch(() => {});
        await page.waitForTimeout(300);
        const gpsBtn = page.locator('[data-testid="worklog-geo-controls"] button').first();
        if (await gpsBtn.count()) {
          await gpsBtn.scrollIntoViewIfNeeded().catch(() => {});
          await gpsBtn.click().catch(() => {});
          await page.waitForTimeout(400);
          const dialog = page.locator('[data-testid="geo-consent-dialog"]');
          check(
            "Einwilligungsdialog erscheint vor der Standortabfrage",
            (await dialog.count()) === 1,
            "",
          );
          check(
            "Vor der Einwilligung keine navigator.geolocation-Abfrage",
            geoCalls === 0,
            String(geoCalls),
          );
          await shot(page, "geo-consent-dialog");
          await page
            .locator('[data-testid="geo-consent-deny"]')
            .click()
            .catch(() => {});
          await page.waitForTimeout(300);
          check("Nach 'Nicht erlauben' keine Abfrage", geoCalls === 0, String(geoCalls));
        } else {
          console.log(
            "INFO  GPS-Knopf im Eintragsdialog nicht gefunden (Dialog-Screenshot übersprungen)",
          );
        }
      } else {
        console.log("INFO  Eintrag-Knopf nicht gefunden (Dialog-Screenshot übersprungen)");
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  try {
    process.kill(-dev.pid);
  } catch {
    /* already gone */
  }
  stub.close();
}
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
