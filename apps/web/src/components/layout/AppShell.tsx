import { Suspense, useEffect } from 'react';
import { PushPrompt } from '../push/PushControls';
import { Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { TrialBanner } from '../TrialBanner';
import { SupportChatWidget } from '../SupportChatWidget';
import { AnnouncementPopup } from './AnnouncementPopup';
import { PageLoader } from '../ui';
import { useUIStore } from '../../store/ui';
import { usePremiumUi } from './premium';
import { useAuthStore } from '../../store/auth';
import { prefetchRoute } from '../../lib/routePrefetch';

/** Pages importantes où afficher la bulle d'assistance (support intégré). */
const SUPPORT_CHAT_PAGES = new Set([
  '/dashboard',
  '/optique/caisse',
  '/optique/clients',
  '/optique/stock',
  '/parametres/abonnement',
]);

const IDLE_MS = 10 * 60 * 1000; // verrouillage après 10 min d'inactivité

export function AppShell() {
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const setSidebar = useUIStore((s) => s.setSidebar);
  const { pathname } = useLocation();
  const showSupportChat = SUPPORT_CHAT_PAGES.has(pathname);

  /**
   * La console fondateur garde la barre laterale de l'application — sa propre
   * navigation est horizontale — mais pas la largeur bridee a max-w-7xl : ses
   * tableaux (utilisateurs, factures, paiements) y perdaient la place qui leur
   * manquait, et les colonnes de droite se faisaient couper.
   */
  const isConsole = pathname === '/plateforme' || pathname.startsWith('/plateforme/');
  // Pas de fenêtre surgissante en pleine vente ni dans la console fondateur.
  const showAnnouncementPopup = !isConsole && pathname !== '/optique/caisse';

  // Garde-fou mobile : #root défile verticalement et masque le débordement
  // horizontal, mais un scrollIntoView ou un focus peut quand même le décaler
  // sur le côté (page coupée à gauche, bande vide à droite). On le recale.
  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;
    const reset = () => {
      if (root.scrollLeft !== 0) root.scrollLeft = 0;
    };
    reset();
    root.addEventListener('scroll', reset, { passive: true });
    return () => root.removeEventListener('scroll', reset);
  }, [pathname]);

  // Préchargement en tâche de fond (quand le navigateur est libre) des pages les
  // plus consultées → premières navigations instantanées, sans gêner le rendu.
  useEffect(() => {
    const ric =
      window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1200));
    const id = ric(() => {
      ['/dashboard', '/optique/caisse', '/optique/ventes', '/optique/clients'].forEach(
        prefetchRoute,
      );
    });
    return () => window.cancelIdleCallback?.(id as number);
  }, []);

  // Développement seulement : « ?verrou » dans l'adresse verrouille tout de
  // suite, pour voir l'écran de veille sans attendre 10 min. Absent en ligne.
  useEffect(() => {
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('verrou')) {
      useAuthStore.getState().setLocked(true);
    }
  }, []);

  useEffect(() => {
    let timer: number;
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => useAuthStore.getState().setLocked(true), IDLE_MS);
    };
    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, []);

  const premium = usePremiumUi();
  // Menu rétractable (interface premium).
  const sidebarCollapsed = useUIStore((st) => st.sidebarCollapsed) && premium;

  return (
    <div className="app-shell min-h-screen bg-bg">
      {/* Menu latéral : déplié (libellés) ou replié en colonne d'icônes. */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-30 hidden border-r bg-bg-subtle transition-[width] duration-200 lg:block',
          sidebarCollapsed ? 'w-[84px]' : 'w-64',
        )}
      >
        <Sidebar collapsed={sidebarCollapsed} premium={premium} />
      </aside>

      <div className={clsx('fixed inset-0 z-40 lg:hidden', !sidebarOpen && 'pointer-events-none')}>
        <div
          className={clsx(
            'absolute inset-0 bg-black/50 transition-opacity',
            sidebarOpen ? 'opacity-100' : 'opacity-0',
          )}
          onClick={() => setSidebar(false)}
        />
        <aside
          className={clsx(
            'absolute inset-y-0 left-0 w-64 border-r bg-bg-subtle shadow-card-lg transition-transform',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <Sidebar />
        </aside>
      </div>

      <div className={clsx('transition-[padding] duration-200', sidebarCollapsed ? 'lg:pl-[84px]' : 'lg:pl-64')}>
        <Topbar />
        <TrialBanner />
        {/* Bandeau de confirmation d'email retiré : la vérification n'est pas
            encore opérationnelle, le message serait donc sans issue pour
            l'utilisateur. Remonter <EmailVerifyBanner /> ici le jour où
            l'envoi des emails sera actif. */}
        <main
          className={clsx(
            'animate-fade-in',
            // La console gere elle-meme ses marges et sa largeur : la brider a
            // max-w-7xl couperait ses tableaux.
            isConsole ? 'w-full' : 'mx-auto max-w-7xl px-4 py-6 sm:px-6',
          )}
        >
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {showSupportChat && <SupportChatWidget />}
      {showAnnouncementPopup && <AnnouncementPopup />}
      <PushPrompt />
    </div>
  );
}
