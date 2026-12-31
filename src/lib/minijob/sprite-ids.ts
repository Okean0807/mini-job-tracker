import type { Job, ShiftKind } from "./types";

export const SPRITE_URL = "/sprites/minijob-sprites.svg";

export const SPRITE_IDS = [
  "job-food",
  "job-cleaning",
  "job-delivery",
  "job-retail",
  "job-care",
  "job-craft",
  "job-office",
  "status-work",
  "status-break",
  "status-vacation",
  "status-sick",
  "status-off",
  "status-other",
  "style-fintech",
  "style-journal",
  "style-bento",
  "empty-shifts",
  "empty-jobs",
  "empty-cloud",
  "mascot-clock",
] as const;

export type SpriteId = (typeof SPRITE_IDS)[number];

export const KIND_SPRITE: Record<ShiftKind, SpriteId> = {
  arbeit: "status-work",
  krank: "status-sick",
  urlaub: "status-vacation",
  feiertag: "status-off",
  frei: "status-off",
  sonstige: "status-other",
};

const SECTOR_SPRITE: Record<string, SpriteId> = {
  gebaeudereinigung: "job-cleaning",
  dachdecker: "job-craft",
  geruestbauer: "job-craft",
  "maler-lackierer": "job-craft",
  elektrohandwerk: "job-craft",
  pflege: "job-care",
};

/** Stichwörter im Jobnamen (de, en, ru, tr, pl); die erste passende Zeile gewinnt. */
const NAME_SPRITE: [RegExp, SpriteId][] = [
  [/reinig|putz|clean|hausmeister|housekeep|убор|клин|temizlik|sprząt/i, "job-cleaning"],
  [
    /liefer|kurier|deliver|courier|fahrer|driver|zustell|достав|курьер|водител|kurye|teslimat|dostaw|kierowc/i,
    "job-delivery",
  ],
  [
    /gastro|restaurant|café|cafe|küche|koch|kellner|bäcker|pizz|imbiss|bistro|kitchen|waiter|ресторан|кафе|кух|повар|официант|пекар|restoran|garson|mutfak|aşçı|restaurac|kuchni|kelner|piekar/i,
    "job-food",
  ],
  [
    /verkauf|einzelhandel|supermarkt|kasse|laden|shop|store|retail|магазин|продав|касс|mağaza|market|kasiyer|satış|sklep|sprzeda/i,
    "job-retail",
  ],
  [/pflege|betreuung|nurs|care\b|kita|уход|сидел|bakım|opiek/i, "job-care"],
  [/handwerk|bau\b|baustelle|maler|elektr|montage|строй|ремонт|inşaat|budow/i, "job-craft"],
];

/** Nur Dekoration: gespeicherte Branche, sonst Stichwort im Namen, sonst neutral. */
export function jobSprite(job: Pick<Job, "name" | "industrySectorId">): SpriteId {
  const bySector = job.industrySectorId ? SECTOR_SPRITE[job.industrySectorId] : undefined;
  return bySector ?? NAME_SPRITE.find(([re]) => re.test(job.name))?.[1] ?? "job-office";
}

/** Schwarz oder Weiß – je nachdem, was auf der frei wählbaren Jobfarbe besser lesbar ist. */
export function readableOn(hex: string): "#000000" | "#ffffff" {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return "#ffffff";
  const [r = 0, g = 0, b = 0] = match.slice(1).map((part) => {
    const c = parseInt(part, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000000" : "#ffffff";
}
