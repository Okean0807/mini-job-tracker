/** Von Vite aus package.json gesetzt; der Festwert gilt nur ohne Build (Tests). */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === "string" && __APP_VERSION__ ? __APP_VERSION__ : "2.1.0";

/** Erzeuger-Angabe in PDF-/Excel-Metadaten. */
export const APP_PRODUCER = `MiniJob Tracker ${APP_VERSION}`;
