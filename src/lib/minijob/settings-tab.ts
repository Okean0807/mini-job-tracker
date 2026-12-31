export type SettingsTab = "allgemein" | "design" | "lohn" | "konto";

let requested: SettingsTab | null = null;
const listeners = new Set<(tab: SettingsTab) => void>();

/** Einstellungen mit einem bestimmten Reiter öffnen, auch wenn die Seite schon offen ist. */
export function requestSettingsTab(tab: SettingsTab): void {
  requested = tab;
  listeners.forEach((listener) => listener(tab));
}

export function requestedSettingsTab(): SettingsTab | null {
  return requested;
}

export function onSettingsTabRequest(listener: (tab: SettingsTab) => void): () => void {
  requested = null;
  const handle = (tab: SettingsTab) => {
    requested = null;
    listener(tab);
  };
  listeners.add(handle);
  return () => {
    listeners.delete(handle);
  };
}
