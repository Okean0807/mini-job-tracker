import {
  ASK_GATEWAY_TIMEOUT_MESSAGE,
  ASK_GATEWAY_TIMEOUT_MS,
  isAbortOrTimeoutError,
} from "@/lib/ai-ask";
import { AiGuardError } from "@/lib/ai-guard";
import type { AIProvider, AskRequest, AskResponse, AskSource } from "@/lib/ai/types";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-3.6-flash";

export const GROUNDING_UNAVAILABLE_NOTE =
  "Hinweis: Die aktuelle Web-Prüfung ist momentan nicht verfügbar. " +
  "Die folgende Antwort basiert nur auf den gespeicherten Daten bzw. dem Modellwissen.";

/** Strip surrounding quotes often introduced by Vercel/env paste mistakes. */
function normalizeEnvSecret(raw: string): string {
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

/** Deprecated Gemini model ids that 404 for new API users → current replacements. */
const DEPRECATED_GEMINI_MODEL_REMAP: Record<string, string> = {
  "gemini-2.5-flash": "gemini-3.6-flash",
  "gemini-2.5-flash-lite": "gemini-3.5-flash-lite",
};

/**
 * Normalize GEMINI_MODEL: trim, strip surrounding quotes, strip a single
 * leading `models/` prefix, remap deprecated ids. Empty after sanitize → DEFAULT_MODEL.
 */
export function normalizeGeminiModelId(raw: string | undefined): string {
  if (typeof raw !== "string") return DEFAULT_MODEL;
  let value = normalizeEnvSecret(raw);
  if (value.startsWith("models/")) {
    value = value.slice("models/".length).trim();
  }
  if (!value) return DEFAULT_MODEL;
  return DEPRECATED_GEMINI_MODEL_REMAP[value] ?? value;
}

/** Build generateContent URL — never double `models/` or append `:generateContent` twice. */
export function buildGenerateContentUrl(model: string): string {
  const id = normalizeGeminiModelId(model);
  return `${GEMINI_API_BASE}/${encodeURIComponent(id)}:generateContent`;
}

/** Single config helper — never log or return the API key. */
export function resolveGeminiConfig(env: Record<string, string | undefined> = process.env): {
  apiKey: string | undefined;
  model: string;
} {
  const rawKey = env["GEMINI_API_KEY"];
  let apiKey: string | undefined;
  if (typeof rawKey === "string") {
    const normalized = normalizeEnvSecret(rawKey);
    apiKey = normalized ? normalized : undefined;
  }
  const model = normalizeGeminiModelId(env["GEMINI_MODEL"]);
  return { apiKey, model };
}

export function buildSystemInstruction(language: string): string {
  return (
    `Du bist ein informationaler Arbeitsberater in der App MiniJob Tracker (Themen: Minijob, Arbeitszeit, Lohn, Urlaub, Krankheit, Feiertage, Arbeitsrecht, Mindestlohn, Verdienstgrenzen). ` +
    `Antworte immer auf ${language}, klar und konkret. ` +
    "Du bist KEIN Anwalt und gibst keine Rechtsberatung. Unterscheide ausdrücklich zwischen allgemeiner Information und rechtlicher Beratung. " +
    "Erfinde niemals Gesetze, Paragraphen, Grenzwerte, Urteile oder URLs. " +
    "Wenn dir Suchergebnisse bereitgestellt werden, stütze aktuelle Grenzwerte und Rechtsangaben bevorzugt darauf und nenne nur URLs aus diesen Ergebnissen. " +
    "Bevorzuge Tier1-offizielle Quellen; bei Widersprüchen zuerst offizielle Behördenquellen, dann die frischere Angabe. Social/UGC nie als primäre Rechtsgrundlage. " +
    "Behaupte niemals „web-geprüft“ / „aktuell geprüft“, wenn keine Suchergebnisse vorliegen. " +
    "Wenn Suchergebnisse vorliegen, strukturiere die Antwort idealerweise mit: 🌐 Aktuell geprüft (oder 🔎 Aktuelle Information), 📊 Deine Daten (wenn Nutzer-Stunden/Verdienst in der Datenbasis vorkommen), 📈 Einschätzung. " +
    "Wenn keine Suchergebnisse vorliegen, kennzeichne Unsicherheit offen und erfinde keine Quellen. " +
    "Unterscheide bundesweite Regeln von betrieblichen/tariflichen Regelungen. " +
    "Du erhältst die Arbeitszeit-Daten des Nutzers als JSON-Zusammenfassung: nutze sie für persönliche Berechnungen, nenne Zahlen mit Einheit (Stunden bzw. Euro) und weise auf Trends, Muster oder die Minijob-Grenze hin. " +
    "Für jeden Vergleich mit der Minijob-Grenze verwende ausschließlich minijobEarnings/minijobHours; earnings/hours umfassen alle Jobs inklusive Hauptbeschäftigung. " +
    "Wenn multipleMinijobsWithMainJob true ist (Hauptbeschäftigung plus mehrere Minijobs), bewerte minijobEarnings NICHT eindeutig als „über“ oder „unter“ der Grenze: neben einer Hauptbeschäftigung bleibt in der Regel nur der zuerst aufgenommene Minijob geringfügig, weitere werden mit der Hauptbeschäftigung zusammengerechnet. Weise darauf hin und empfiehl eine Prüfung (z. B. Minijob-Zentrale oder Krankenkasse). " +
    "months, jobs und historicalYears enthalten nur Summen ALLER Jobs (inklusive Hauptbeschäftigung): stelle diese Gesamtverdienste niemals als Minijob-Verdienst dar und ziehe daraus keinen kategorischen Schluss, die Minijob-Grenze sei überschritten oder eingehalten. Für vergangene Monate und Jahre liegt kein grenzrelevanter Minijob-Wert vor; sage das offen. " +
    "Für Prognosen nutze Durchschnitte der vorhandenen Monate und kennzeichne sie als Schätzung. Wenn Daten fehlen, sage das offen."
  );
}

type GeminiGroundingChunk = {
  web?: { uri?: string; title?: string };
};

type GeminiGenerateResponse = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    groundingMetadata?: {
      groundingChunks?: GeminiGroundingChunk[];
    };
  }>;
  error?: { message?: string; status?: string; code?: number };
};

/** Extract sources from groundingMetadata — never invent citations. Kept for tests/compat; production sources come from Tavily. */
export function extractSourcesFromGrounding(metadata: unknown): AskSource[] {
  if (!metadata || typeof metadata !== "object") return [];
  const chunks = (metadata as { groundingChunks?: unknown }).groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const sources: AskSource[] = [];
  for (const chunk of chunks) {
    if (!chunk || typeof chunk !== "object") continue;
    const web = (chunk as GeminiGroundingChunk).web;
    if (!web || typeof web !== "object") continue;
    const uri = typeof web.uri === "string" ? web.uri.trim() : "";
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    const title = typeof web.title === "string" ? web.title.trim() : "";
    if (title) {
      sources.push({ url: uri, title });
    } else {
      sources.push({ url: uri });
    }
  }
  return sources;
}

function isAiGuardErrorLike(error: unknown): error is AiGuardError {
  return (
    error instanceof AiGuardError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { name?: string }).name === "AiGuardError")
  );
}

/** Map Gemini HTTP failures to safe user-facing AiGuardError — never include API key, env names, or raw body. */
export function mapHttpError(status: number, bodyText: string): AiGuardError {
  if (status === 401) {
    return new AiGuardError(
      "unavailable",
      "Anmeldung bei der KI fehlgeschlagen. Bitte später erneut versuchen.",
    );
  }
  if (status === 429) {
    return new AiGuardError(
      "rate_limited",
      "Zu viele Anfragen oder Kontingent erschöpft – bitte kurz warten.",
    );
  }
  if (status === 403) {
    const lower = bodyText.toLowerCase();
    if (lower.includes("quota") || lower.includes("billing") || lower.includes("free")) {
      return new AiGuardError(
        "unavailable",
        "KI-Kontingent aufgebraucht oder Zugriff gesperrt. Bitte später erneut versuchen.",
      );
    }
    return new AiGuardError(
      "unavailable",
      "KI-Zugriff derzeit nicht möglich. Bitte später erneut versuchen.",
    );
  }
  if (status === 404) {
    return new AiGuardError(
      "unavailable",
      "KI-Dienst vorübergehend nicht erreichbar. Bitte später erneut versuchen.",
    );
  }
  if (status === 400) {
    if (/quota|RESOURCE_EXHAUSTED/i.test(bodyText)) {
      return new AiGuardError(
        "unavailable",
        "KI-Kontingent aufgebraucht. Bitte später erneut versuchen.",
      );
    }
    if (/API_KEY|API key|invalid.?argument|INVALID_ARGUMENT/i.test(bodyText)) {
      return new AiGuardError(
        "unavailable",
        "Anmeldung bei der KI fehlgeschlagen. Bitte später erneut versuchen.",
      );
    }
  }
  return new AiGuardError(
    "unavailable",
    "Die KI konnte nicht antworten. Bitte später erneut versuchen.",
  );
}

/**
 * Server-side diagnostics for a non-OK Gemini response. Logs only: stage, HTTP status,
 * the (normalized) model id and Gemini's short status enum (e.g. UNAVAILABLE). Never the
 * API key, URL, headers, prompt/context, user data or the raw response body.
 */
function logGeminiHttpError(status: number, model: string, bodyText: string): void {
  const entry: Record<string, unknown> = {
    stage: "gemini_http_error",
    status,
    model: /^[A-Za-z0-9._-]{1,64}$/.test(model) ? model : "invalid",
  };
  const providerStatus = extractProviderStatus(bodyText);
  if (providerStatus) entry["providerStatus"] = providerStatus;
  console.error(JSON.stringify(entry));
}

/** Gemini's `error.status` enum only, and only if it looks like one (no free text). */
function extractProviderStatus(bodyText: string): string | undefined {
  try {
    const status = (JSON.parse(bodyText) as GeminiGenerateResponse).error?.status;
    return typeof status === "string" && /^[A-Z_]{3,40}$/.test(status) ? status : undefined;
  } catch {
    return undefined;
  }
}

/** Append clear note when web verification / grounding is unavailable. */
export function withGroundingUnavailableNote(response: AskResponse): AskResponse {
  if (
    response.answer.includes("Web-Prüfung ist momentan nicht verfügbar") ||
    response.answer.includes("Web-Prüfung ist vorübergehend nicht verfügbar")
  ) {
    return response;
  }
  const answer = `${response.answer.trim()}\n\n${GROUNDING_UNAVAILABLE_NOTE}`;
  if (response.sources && response.sources.length > 0) {
    return { answer, sources: response.sources };
  }
  return { answer };
}

/** Gemini reasoning provider — generateContent only, no tools or Google Search grounding. */
export class GeminiProvider implements AIProvider {
  async ask(req: AskRequest, opts?: { signal?: AbortSignal }): Promise<AskResponse> {
    const { apiKey, model } = resolveGeminiConfig();
    if (!apiKey) {
      throw new AiGuardError("unavailable", "KI ist derzeit nicht verfügbar.");
    }

    const language = req.language?.trim() || "Deutsch";
    const userText = `Datenbasis:\n${req.context}\n\nFrage: ${req.question}`;
    const signal = opts?.signal ?? AbortSignal.timeout(ASK_GATEWAY_TIMEOUT_MS);

    try {
      return await this.generate(apiKey, model, language, userText, signal);
    } catch (error) {
      if (isAiGuardErrorLike(error)) throw error;
      if (isAbortOrTimeoutError(error)) {
        throw new AiGuardError("unavailable", ASK_GATEWAY_TIMEOUT_MESSAGE);
      }
      throw new AiGuardError("unavailable", "Die KI konnte nicht antworten.");
    }
  }

  private async generate(
    apiKey: string,
    model: string,
    language: string,
    userText: string,
    signal: AbortSignal,
  ): Promise<AskResponse> {
    const url = buildGenerateContentUrl(model);
    const body: Record<string, unknown> = {
      systemInstruction: {
        parts: [{ text: buildSystemInstruction(language) }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: userText }],
        },
      ],
    };

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal,
        body: JSON.stringify(body),
      });
    } catch (error) {
      if (isAbortOrTimeoutError(error)) throw error;
      throw new AiGuardError("unavailable", "Die KI konnte nicht antworten.");
    }

    const bodyText = await response.text();

    if (!response.ok) {
      logGeminiHttpError(response.status, model, bodyText);
      throw mapHttpError(response.status, bodyText);
    }

    let json: GeminiGenerateResponse;
    try {
      json = JSON.parse(bodyText) as GeminiGenerateResponse;
    } catch {
      throw new AiGuardError("unavailable", "Die KI konnte nicht antworten.");
    }

    const candidate = json.candidates?.[0];
    const answer =
      candidate?.content?.parts
        ?.map((p) => (typeof p.text === "string" ? p.text : ""))
        .join("")
        .trim() || "Keine Antwort erhalten.";

    // Production path does not use Gemini grounding; ignore any residual metadata.
    return { answer };
  }
}
