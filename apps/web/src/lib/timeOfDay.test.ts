import { describe, expect, it } from 'vitest';
import { greetingMoment } from './greeting';
import { effectiveTheme, isDaytime } from './theme';

const at = (h: number, m = 0) => new Date(2026, 10, 27, h, m);

describe('thème selon la journée', () => {
  it('clair de 7 h à 19 h, sombre la nuit', () => {
    expect(isDaytime(at(6, 59))).toBe(false);
    expect(isDaytime(at(7))).toBe(true);
    expect(isDaytime(at(18, 59))).toBe(true);
    expect(isDaytime(at(19))).toBe(false);
    expect(effectiveTheme('auto', at(10))).toBe('light');
    expect(effectiveTheme('auto', at(22))).toBe('dark');
  });

  it('un choix manuel reste prioritaire', () => {
    expect(effectiveTheme('dark', at(10))).toBe('dark');
    expect(effectiveTheme('light', at(22))).toBe('light');
  });
});

describe('salutation selon l’heure', () => {
  it('matin, après-midi, soir', () => {
    expect(greetingMoment(at(4, 59))).toBe('evening');
    expect(greetingMoment(at(5))).toBe('morning');
    expect(greetingMoment(at(11, 59))).toBe('morning');
    expect(greetingMoment(at(12))).toBe('afternoon');
    expect(greetingMoment(at(17, 59))).toBe('afternoon');
    expect(greetingMoment(at(18))).toBe('evening');
  });
});
