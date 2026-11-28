import { describe, expect, it } from 'vitest';
import { formatAmount } from './push.service.js';

describe('montant des notifications de vente', () => {
  it('écrit le franc CFA en FCFA, sans décimales', () => {
    expect(formatAmount(186000, 'XOF', 'fr').replace(/\s/g, ' ')).toBe('186 000 FCFA');
    expect(formatAmount(186000, 'XAF', 'en')).toBe('186,000 FCFA');
  });

  it('utilise le symbole des autres monnaies', () => {
    expect(formatAmount(152.4, 'EUR', 'fr').replace(/\s/g, ' ')).toBe('152,40 €');
  });

  it('ne plante pas sur une monnaie inconnue', () => {
    expect(formatAmount(10, 'ZZZ1', 'fr')).toBe('10 ZZZ1');
  });
});
