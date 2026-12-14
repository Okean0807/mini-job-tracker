/**
 * Security headers and per-request CSP nonce injection for SSR HTML responses (T-45).
 *
 * TanStack Start SSR emits inline bootstrap/stream scripts (`data-tsr-stream-part`,
 * `document.currentScript.remove()`). Adding a fresh cryptographic nonce per HTML
 * response allows those SSR scripts to execute under `script-src 'self' 'nonce-...'`
 * without ever relaxing CSP to `'unsafe-inline'`.
 */

export const STATIC_CSP_VALUE =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.supabase.co https://nominatim.openstreetmap.org; img-src 'self' data: blob:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests";

export const BASE_SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "permissions-policy": "camera=(), microphone=(), payment=(), usb=(), geolocation=(self)",
};

export function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

export function buildCspHeader(nonce?: string): string {
  const scriptSrc = nonce ? `script-src 'self' 'nonce-${nonce}'` : "script-src 'self'";
  return `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.supabase.co https://nominatim.openstreetmap.org; img-src 'self' data: blob:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests`;
}

/**
 * Injects `nonce="<nonce>"` into every `<script ...>` opening tag in an SSR HTML
 * document that does not already carry a `nonce` attribute.
 */
export function injectScriptNonce(html: string, nonce: string): string {
  return html.replace(/<script\b([^>]*)>/gi, (match, attrs: string) => {
    if (/\bnonce\s*=/i.test(attrs)) return match;
    return `<script nonce="${nonce}"${attrs}>`;
  });
}

export async function applySecurityHeaders(response: Response): Promise<Response> {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }

  const contentType = headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    const nonce = generateCspNonce();
    const html = await response.text();
    const withNonce = injectScriptNonce(html, nonce);
    headers.set("content-security-policy", buildCspHeader(nonce));
    headers.delete("content-length");
    return new Response(withNonce, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  if (!headers.has("content-security-policy")) {
    headers.set("content-security-policy", buildCspHeader());
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
