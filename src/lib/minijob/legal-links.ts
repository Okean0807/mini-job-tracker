/** The public legal documents linked in the app (routes need no login); names: i18n `legal.link.*`. */
export const LEGAL_LINKS = [{ href: "/impressum" }, { href: "/datenschutz" }] as const;

/** Still reachable (AI page, imprint, privacy notice) but no longer listed in „Rechtliches“. */
export const AI_NOTICE_PATH = "/ki-hinweise";

export type LegalHref = (typeof LEGAL_LINKS)[number]["href"] | typeof AI_NOTICE_PATH;

/** Overview page reached from the AI page; it only lists the documents above. */
export const LEGAL_OVERVIEW_PATH = "/rechtliches";

const LEGAL_PATHS: readonly string[] = [
  ...LEGAL_LINKS.map((link) => link.href),
  AI_NOTICE_PATH,
  LEGAL_OVERVIEW_PATH,
];

/** True for the public legal routes (documents + overview) (which must never be covered by onboarding/overlays). */
export function isLegalPath(pathname: string): boolean {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return LEGAL_PATHS.includes(normalized);
}
