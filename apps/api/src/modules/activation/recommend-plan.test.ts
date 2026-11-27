import { describe, it, expect } from 'vitest';
import {
  ACTIVATION_STEP_COUNT,
  ACTIVATION_STEP_ORDER,
  PLAN_CATALOG,
  activationStepNumber,
  recommendPlan,
} from '@oculo/shared-types';

const limitOf = (code: string) => PLAN_CATALOG.find((p) => p.code === code)?.maxBranches ?? null;

describe('recommendPlan (offre unique)', () => {
  it('ne propose plus qu’une seule offre, à 10 000 FCFA/mois', () => {
    expect(PLAN_CATALOG).toHaveLength(1);
    expect(PLAN_CATALOG[0]!.code).toBe('STARTER');
    expect(PLAN_CATALOG[0]!.priceMonthly).toBe(10000);
  });

  it('conseille toujours l’offre unique, avec une raison', () => {
    const cases = [
      recommendPlan('ONE', ['SALES', 'STOCK'], 'INDEPENDENT'),
      recommendPlan('TEN_PLUS', ['MULTI_SHOP', 'EMPLOYEES'], 'CENTER'),
      recommendPlan(null, []),
    ];
    for (const r of cases) {
      expect(r.planCode).toBe('STARTER');
      expect(r.reason).toBeTruthy();
    }
  });

  /**
   * La règle qui compte : ne jamais conseiller une offre que le magasin
   * dépasserait dès le premier jour. L'offre unique est illimitée.
   */
  it('ne conseille jamais une offre dont la limite est déjà dépassée', () => {
    for (const branches of ['ONE', 'TWO', 'THREE_FIVE', 'SIX_TEN', 'TEN_PLUS'] as const) {
      const { planCode } = recommendPlan(branches, ['SALES']);
      expect(limitOf(planCode)).toBeNull();
    }
  });
});

describe('étapes du tunnel', () => {
  it('numérote les étapes à partir de 1', () => {
    expect(activationStepNumber('ACTIVITY')).toBe(1);
    expect(activationStepNumber('PAYMENT')).toBe(ACTIVATION_STEP_COUNT);
  });

  it('compte cinq étapes, conformément à « Étape X sur 5 »', () => {
    expect(ACTIVATION_STEP_COUNT).toBe(5);
    expect(ACTIVATION_STEP_ORDER).toHaveLength(5);
  });

  it('exclut l’état terminal de la numérotation', () => {
    expect(activationStepNumber('DONE')).toBe(0);
  });
});
