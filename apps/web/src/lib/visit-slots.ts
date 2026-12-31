/**
 * Créneaux de passage en boutique proposés sur la page « Réserve ton test de vue ».
 * Heure de Daloa (GMT, pas d'heure d'été) : on calcule tout en UTC.
 * Horaires : lundi–vendredi 9 h–18 h, samedi 9 h–14 h, fermé le dimanche.
 * Même règle côté serveur (leads.routes.ts › visitSlot).
 */
export const VISIT_DAYS_AHEAD = 14;
const SLOT_MINUTES = 30;

/** Heures d'ouverture [début, fin) en minutes, par jour (0 = dimanche). */
export function openingMinutes(weekday: number): [number, number] | null {
  if (weekday === 0) return null;
  if (weekday === 6) return [9 * 60, 14 * 60];
  return [9 * 60, 18 * 60];
}

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** Créneaux libres d'un jour (« 09:00 », « 09:30 »…), sans ceux déjà passés (+1 h de marge). */
export function slotsFor(day: string, now = new Date()): string[] {
  const d = new Date(`${day}T00:00:00Z`);
  const open = openingMinutes(d.getUTCDay());
  if (!open) return [];
  const minStart = now.getTime() + 60 * 60_000;
  const out: string[] = [];
  for (let m = open[0]; m + SLOT_MINUTES <= open[1]; m += SLOT_MINUTES) {
    if (d.getTime() + m * 60_000 >= minStart) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  }
  return out;
}

/** Les jours ouverts des 14 prochains jours qui ont encore au moins un créneau. */
export function visitDays(now = new Date()): string[] {
  const days: string[] = [];
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  for (let i = 0; i <= VISIT_DAYS_AHEAD; i++) {
    const day = isoDay(new Date(start.getTime() + i * 86_400_000));
    if (slotsFor(day, now).length) days.push(day);
  }
  return days;
}
