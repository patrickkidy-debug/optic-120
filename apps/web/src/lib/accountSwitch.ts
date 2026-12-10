/**
 * Changement de compte sans rechargement de la page.
 *
 * Les données en cache (magasins, stock, clients…) ne sont pas indexées par
 * établissement : après « Se déconnecter » puis connexion à un autre compte,
 * la caisse gardait le magasin de l'ancien compte. La vente partait alors avec
 * un magasin inconnu du serveur (« Succursale introuvable ») et tout le stock
 * s'affichait à 0.
 *
 * À la déconnexion et à chaque changement de compte, on vide donc le cache, le
 * panier de caisse et le magasin actif. Une simple revalidation de la même
 * session (même compte) ne touche à rien.
 */

export interface AccountRef {
  tenantId: string;
  id: string;
}

export interface AccountSwitchDeps {
  clearCache: () => void;
  clearCart: () => void;
  /** Magasin à activer pour le nouveau compte (null : le sélecteur choisira). */
  setActiveBranch: (id: string | null) => void;
  rememberedBranch: (userId: string) => string | null;
}

const keyOf = (u: AccountRef | null | undefined) => (u ? `${u.tenantId}:${u.id}` : null);

/** Renvoie la fonction à appeler à chaque changement de l'utilisateur connecté. */
export function createAccountSwitchHandler(initial: AccountRef | null, deps: AccountSwitchDeps) {
  let current = keyOf(initial);
  let lastAccount = current;
  return (user: AccountRef | null) => {
    const key = keyOf(user);
    if (key === current) return;
    current = key;

    if (key === null) {
      // Déconnexion : rien de l'ancien compte ne doit rester affiché.
      if (lastAccount !== null) deps.clearCache();
      return;
    }
    if (lastAccount !== null && lastAccount !== key) {
      deps.clearCache();
      deps.clearCart();
      // Magasin mémorisé pour CE compte, sinon le sélecteur prendra le
      // magasin principal dès que la liste des magasins sera chargée.
      deps.setActiveBranch(deps.rememberedBranch(user!.id));
    }
    lastAccount = key;
  };
}
