import { tr } from './tr';

export type GreetingMoment = 'morning' | 'afternoon' | 'evening';

/**
 * Moment de la journée, heure de l'appareil :
 * 5 h – 12 h → matin, 12 h – 18 h → après-midi, 18 h – 5 h → soir.
 */
export function greetingMoment(date: Date = new Date()): GreetingMoment {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'afternoon';
  return 'evening';
}

/** Salutation adaptée à l'heure : « Bonjour », « Bon après-midi » ou « Bonsoir ». */
export function greeting(date: Date = new Date()): string {
  return tr(`greetings.${greetingMoment(date)}`);
}
