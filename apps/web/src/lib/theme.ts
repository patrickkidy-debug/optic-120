export type ThemeMode = 'light' | 'dark' | 'auto';

// Par défaut, le thème suit la journée (« auto ») : clair le jour, sombre la
// nuit, d'après l'heure de l'appareil. Un choix manuel (clair ou sombre) ne
// vaut que pour la session en cours (sessionStorage) : il est oublié à la
// fermeture de l'onglet ou de l'application, qui revient alors à l'automatique.
const STORAGE_KEY = 'oculo_theme_session';

/** Plage du thème clair, en heures locales : de 7 h (inclus) à 19 h (exclu). */
export const DAY_START_HOUR = 7;
export const DAY_END_HOUR = 19;

/** Vrai entre 7 h et 19 h, heure de l'appareil. */
export function isDaytime(date: Date = new Date()): boolean {
  const h = date.getHours();
  return h >= DAY_START_HOUR && h < DAY_END_HOUR;
}

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function getStoredTheme(): ThemeMode {
  const v = storage()?.getItem(STORAGE_KEY);
  return v === 'light' || v === 'dark' || v === 'auto' ? v : 'auto';
}

export function effectiveTheme(mode: ThemeMode, date: Date = new Date()): 'light' | 'dark' {
  if (mode === 'auto') return isDaytime(date) ? 'light' : 'dark';
  return mode;
}

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  const eff = effectiveTheme(mode);
  root.classList.remove('light', 'dark');
  root.classList.add(eff);
  root.style.colorScheme = eff;
  storage()?.setItem(STORAGE_KEY, mode);
  // Ancien choix mémorisé durablement : ne doit plus imposer le clair.
  try {
    localStorage.removeItem('oculo_theme');
    localStorage.removeItem('oculo_theme_v2');
  } catch {
    /* stockage indisponible : rien à nettoyer */
  }
}

/**
 * Mode « auto » : bascule clair ↔ sombre à 7 h et 19 h sans recharger la page.
 * Vérifie chaque minute, et au retour sur l'onglet (un téléphone en veille
 * n'exécute pas les minuteries).
 */
export function watchSystemTheme(getMode: () => ThemeMode): () => void {
  const check = () => {
    if (getMode() !== 'auto') return;
    const want = effectiveTheme('auto');
    if (!document.documentElement.classList.contains(want)) applyTheme('auto');
  };
  const timer = window.setInterval(check, 60_000);
  document.addEventListener('visibilitychange', check);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', check);
  };
}
