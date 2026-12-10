import { describe, expect, it } from 'vitest';
import { createAccountSwitchHandler } from './accountSwitch';

function setup(initial: { tenantId: string; id: string } | null, remembered: Record<string, string> = {}) {
  const log: string[] = [];
  let branch: string | null = 'ancienne';
  const onUser = createAccountSwitchHandler(initial, {
    clearCache: () => log.push('cache'),
    clearCart: () => log.push('panier'),
    setActiveBranch: (id) => {
      branch = id;
    },
    rememberedBranch: (userId) => remembered[userId] ?? null,
  });
  return { onUser, log, branch: () => branch };
}

const A = { tenantId: 't-a', id: 'u-a' };
const B = { tenantId: 't-b', id: 'u-b' };

describe('changement de compte sans rechargement', () => {
  it('déconnexion puis autre compte : cache, panier et magasin oubliés', () => {
    const s = setup(A);
    s.onUser(null);
    s.onUser(B);
    expect(s.log).toEqual(['cache', 'cache', 'panier']);
    expect(s.branch()).toBeNull();
  });

  it('reprend le magasin mémorisé pour le nouveau compte', () => {
    const s = setup(A, { 'u-b': 'branche-b' });
    s.onUser(B);
    expect(s.branch()).toBe('branche-b');
  });

  it('première connexion après ouverture de la page : rien à vider', () => {
    const s = setup(null);
    s.onUser(A);
    expect(s.log).toEqual([]);
    expect(s.branch()).toBe('ancienne');
  });

  it('même compte revalidé (ou reconnecté) : rien ne bouge', () => {
    const s = setup(A);
    s.onUser({ ...A });
    s.onUser(null);
    s.onUser(A);
    expect(s.log).toEqual(['cache']);
    expect(s.branch()).toBe('ancienne');
  });
});
