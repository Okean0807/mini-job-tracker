/** Web Share Target: Übergabe der Datei aus `public/share-target-sw.js` an die Seite. */
export const SHARE_TARGET_PATH = "/share-target";
export const SHARE_CACHE = "mjc-share-target-v1";
export const SHARE_KEY = "/share-target/backup.json";
export const SHARE_MAX_BYTES = 10 * 1024 * 1024;
export const SHARE_PARAM = "shared-backup";

/** Geteilte Datei abholen; der Zwischenspeicher ist danach in jedem Fall leer. */
export async function takeSharedBackup(): Promise<Blob | null> {
  if (typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(SHARE_CACHE);
    const response = await cache.match(SHARE_KEY);
    return response ? await response.blob() : null;
  } finally {
    await caches.delete(SHARE_CACHE);
  }
}

/**
 * Fängt der Service Worker den POST nicht ab (noch nicht aktiv), führt der Server nur zur
 * Fehlermeldung weiter. Der Inhalt der Anfrage wird weder gelesen noch gespeichert.
 */
export function shareTargetFallback(request: Request): Response | null {
  if (request.method !== "POST" || new URL(request.url).pathname !== SHARE_TARGET_PATH) return null;
  return new Response(null, {
    status: 303,
    headers: { location: `/einstellungen?${SHARE_PARAM}=error`, "cache-control": "no-store" },
  });
}
