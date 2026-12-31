/* Web Share Target (v1.2.1), loaded by the generated sw.js via workbox `importScripts`.
 * Keeps the shared file on the device: the POST never reaches the server.
 * Names and limit must match src/lib/minijob/share-target.ts (share-target.test.ts). */
const SHARE_CACHE = "mjc-share-target-v1";
const SHARE_KEY = "/share-target/backup.json";
const SHARE_MAX_BYTES = 10 * 1024 * 1024;

async function receiveSharedBackup(request) {
  let result = "error";
  try {
    await caches.delete(SHARE_CACHE);
    const file = (await request.formData()).get("backup");
    if (file instanceof File) {
      if (file.size > SHARE_MAX_BYTES) {
        result = "too-large";
      } else {
        const cache = await caches.open(SHARE_CACHE);
        await cache.put(
          SHARE_KEY,
          new Response(file, { headers: { "content-type": "application/json" } }),
        );
        result = "1";
      }
    }
  } catch {
    result = "error";
  }
  return Response.redirect(`/einstellungen?shared-backup=${result}`, 303);
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "POST") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname !== "/share-target") return;
  event.respondWith(receiveSharedBackup(event.request));
});
