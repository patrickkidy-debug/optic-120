import { LOCALES } from './lib/locale-resolve';
import { Outlet } from 'react-router-dom';
import { PwaControls } from './components/PwaControls';
import { CookieBanner } from './components/CookieBanner';
import { ToastProvider } from './components/Toast';
import { ActivationPage } from './pages/activation/ActivationPage';
import { ActivationReturnPage } from './pages/activation/ActivationReturnPage';
import { lazy, Suspense, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { RequireAuth, RequirePermission } from './components/RouteGuards';
import { PageLoader } from './components/ui';
import { useAuthStore } from './store/auth';
import { named } from './lib/lazyChunk';
// Import statique (jamais `lazy()`) : c'est le filet de secours d'un chunk qui
// ne charge plus — s'il dépendait lui-même d'un import différé, il pourrait
// échouer exactement de la même façon et ne resterait alors plus rien à afficher.
import { RouteErrorPage } from './pages/RouteErrorPage';

/**
 * Pages chargées à la demande (code-splitting) : seul le code de la page
 * visitée est téléchargé, ce qui allège fortement le bundle initial (les
 * dépendances lourdes comme chart.js ne se chargent que sur le dashboard).
 * `named` protège contre les chunks obsolètes après déploiement — voir lib/lazyChunk.ts.
 */

// La coquille applicative (barre latérale, top-bar, bannières, chat support +
// leurs icônes) n'est chargée que pour les routes protégées : les pages
// publiques (accueil, connexion) restent ainsi plus légères.
const AppShell = lazy(() => named(import('./components/layout/AppShell'), 'AppShell'));
const KkiapayCheckoutPage = lazy(() => named(import('./pages/payment/KkiapayCheckoutPage'), 'KkiapayCheckoutPage'));
const LandingPage = lazy(() => named(import('./pages/LandingPage'), 'LandingPage'));
const LoginPage = lazy(() => named(import('./pages/auth/LoginPage'), 'LoginPage'));
const SignupPage = lazy(() => named(import('./pages/auth/SignupPage'), 'SignupPage'));
const ActivateSubscriptionPage = lazy(() =>
  named(import('./pages/auth/ActivateSubscriptionPage'), 'ActivateSubscriptionPage'),
);
const ForgotPasswordPage = lazy(() => named(import('./pages/auth/ForgotPasswordPage'), 'ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => named(import('./pages/auth/ResetPasswordPage'), 'ResetPasswordPage'));
const VerifyEmailPage = lazy(() => named(import('./pages/auth/VerifyEmailPage'), 'VerifyEmailPage'));
const DashboardPage = lazy(() => named(import('./pages/DashboardPage'), 'DashboardPage'));
const DemoCompletePage = lazy(() => named(import('./pages/demo/DemoCompletePage'), 'DemoCompletePage'));
const DemoVideosPage = lazy(() => named(import('./pages/demo/DemoVideosPage'), 'DemoVideosPage'));
const ProductsPage = lazy(() => named(import('./pages/optique/ProductsPage'), 'ProductsPage'));
const StockPage = lazy(() => named(import('./pages/optique/StockPage'), 'StockPage'));
const ClientsPage = lazy(() => named(import('./pages/optique/ClientsPage'), 'ClientsPage'));
const ProspectsPage = lazy(() => named(import('./pages/optique/ProspectsPage'), 'ProspectsPage'));
const TestDeVuePage = lazy(() => named(import('./pages/public/TestDeVuePage'), 'TestDeVuePage'));
const PosPage = lazy(() => named(import('./pages/optique/PosPage'), 'PosPage'));
const SalesPage = lazy(() => named(import('./pages/optique/SalesPage'), 'SalesPage')) as LazyExoticComponent<
  ComponentType<{ kind: 'SALE' | 'QUOTE' }>
>;
const LensOrdersPage = lazy(() => named(import('./pages/optique/LensOrdersPage'), 'LensOrdersPage'));
const portalPage = (name: string) => lazy(() => named(import('./pages/portal/PortalApp'), name));
const PortalLogin = portalPage('PortalLogin');
const PortalInvite = portalPage('PortalInvite');
const PortalShell = portalPage('PortalShell');
const PortalHome = portalPage('PortalHome');
const PortalOrders = portalPage('PortalOrders');
const PortalOrder = portalPage('PortalOrder');
const PortalPackages = portalPage('PortalPackages');
const PortalPackage = portalPage('PortalPackage');
const PortalScan = portalPage('PortalScan');
const PortalReturn = portalPage('PortalReturn');
const TrackPublicPage = lazy(() => named(import('./pages/portal/TrackPublic'), 'TrackPublicPage'));
const ScanLanding = lazy(() => named(import('./pages/portal/TrackPublic'), 'ScanLanding'));
const OculoTrackPage = lazy(() => named(import('./pages/optique/oculotrack/OculoTrackPage'), 'OculoTrackPage'));
const OculoLabPage = lazy(() => named(import('./pages/oculolab/OculoLabPage'), 'OculoLabPage'));
const OculoLabEditor = lazy(() => named(import('./pages/oculolab/OculoLabEditor'), 'OculoLabEditor'));
const OculoRxPage = lazy(() => named(import('./pages/oculorx/OculoRxPage'), 'OculoRxPage'));
const MeasurementsPage = lazy(() => named(import('./pages/optique/MeasurementsPage'), 'MeasurementsPage'));
const RepairsPage = lazy(() => named(import('./pages/optique/RepairsPage'), 'RepairsPage'));
const RenewalsPage = lazy(() => named(import('./pages/optique/RenewalsPage'), 'RenewalsPage'));
const LabelsPage = lazy(() => named(import('./pages/optique/LabelsPage'), 'LabelsPage'));
const CashRegisterPage = lazy(() => named(import('./pages/optique/CashRegisterPage'), 'CashRegisterPage'));
const RolesPage = lazy(() => named(import('./pages/settings/RolesPage'), 'RolesPage'));
const UsersPage = lazy(() => named(import('./pages/settings/UsersPage'), 'UsersPage'));
const GoogleCallbackPage = lazy(() => named(import('./pages/auth/GoogleCallbackPage'), 'GoogleCallbackPage'));
const BranchesPage = lazy(() => named(import('./pages/settings/BranchesPage'), 'BranchesPage'));
const BranchDetailPage = lazy(() => named(import('./pages/settings/BranchDetailPage'), 'BranchDetailPage'));
const AuditPage = lazy(() => named(import('./pages/settings/AuditPage'), 'AuditPage'));
const ProfilePage = lazy(() => named(import('./pages/settings/ProfilePage'), 'ProfilePage'));
const SubscriptionPage = lazy(() => named(import('./pages/settings/SubscriptionPage'), 'SubscriptionPage'));
const StoreSetupPage = lazy(() => named(import('./pages/settings/StoreSetupPage'), 'StoreSetupPage'));
const PlatformPage = lazy(() => named(import('./pages/platform/ConsolePage'), 'ConsolePage'));
const CrmPage = lazy(() => named(import('./pages/platform/CrmPage'), 'CrmPage'));
const PrivacyPage = lazy(() => named(import('./pages/legal/LegalPages'), 'PrivacyPage'));
const AccountDeletionPage = lazy(() => named(import('./pages/legal/LegalPages'), 'AccountDeletionPage'));
const AdvisorStatsPage = lazy(() => named(import('./pages/platform/AdvisorStatsPage'), 'AdvisorStatsPage'));
const NotFound = lazy(() => named(import('./pages/NotFound'), 'NotFound'));
const SupportPage = lazy(() => named(import('./pages/SupportPage'), 'SupportPage'));
const ClinicDashboardPage = lazy(() => named(import('./pages/clinic/ClinicDashboardPage'), 'ClinicDashboardPage'));
const PatientsPage = lazy(() => named(import('./pages/clinic/PatientsPage'), 'PatientsPage'));
const ConsultationsPage = lazy(() => named(import('./pages/clinic/ConsultationsPage'), 'ConsultationsPage'));
const AppointmentsPage = lazy(() => named(import('./pages/clinic/AppointmentsPage'), 'AppointmentsPage'));
const SurgeriesPage = lazy(() => named(import('./pages/clinic/SurgeriesPage'), 'SurgeriesPage'));
const EmployeesPage = lazy(() => named(import('./pages/management/EmployeesPage'), 'EmployeesPage'));
const FinancePage = lazy(() => named(import('./pages/management/FinancePage'), 'FinancePage'));
const CashFlowPage = lazy(() => named(import('./pages/management/CashFlowPage'), 'CashFlowPage'));
const SuppliersPage = lazy(() => named(import('./pages/management/SuppliersPage'), 'SuppliersPage'));
const ReceivablesPage = lazy(() => named(import('./pages/management/ReceivablesPage'), 'ReceivablesPage'));
const ReportsPage = lazy(() => named(import('./pages/management/ReportsPage'), 'ReportsPage'));
const InsurancePage = lazy(() => named(import('./pages/management/InsurancePage'), 'InsurancePage'));
const AnomaliesPage = lazy(() => named(import('./pages/anomalies/AnomaliesPage'), 'AnomaliesPage'));

/** Enveloppe les pages publiques (hors AppShell) dans un Suspense. */
function pub(el: ReactNode) {
  return <Suspense fallback={<PageLoader />}>{el}</Suspense>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

/**
 * Vrai dans l'application mobile empaquetée (Capacitor). La vitrine
 * marketing n'y a pas sa place : celui qui a installé l'app veut se connecter.
 */
function isNativeApp(): boolean {
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() ?? false;
}

/** Accueil : vitrine sur le web, écran de connexion dans l'app mobile. */
function Home() {
  if (isNativeApp()) return <Navigate to="/login" replace />;
  return <PublicOnly>{pub(<LandingPage />)}</PublicOnly>;
}

function perm(permission: string, el: ReactNode) {
  return <RequirePermission permission={permission}>{el}</RequirePermission>;
}

/** Réservé à l'éditeur du SaaS (console plateforme). */
function OperatorOnly({ children }: { children: ReactNode }) {
  const isOperator = useAuthStore((s) => s.user?.isPlatformOperator ?? false);
  if (!isOperator) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

/**
 * Enveloppe racine : rend les routes et, par-dessus, les bandeaux PWA.
 *
 * Ils vivaient hors du routeur, donc sans acces a l'URL courante — impossible
 * d'y masquer l'invite d'installation sur une page precise.
 */
function RootLayout() {
  return (
    // Les retours d'action (toasts) sont montes ici, au-dessus de toutes les
    // routes : un ecran qui declenche une action puis navigue doit pouvoir
    // afficher son retour apres la navigation.
    <ToastProvider>
      <Outlet />
      <PwaControls />
      <CookieBanner />
    </ToastProvider>
  );
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    // Route-enveloppe sans chemin : React Router lui rend un <Outlet/>
    // implicite (elle n'ajoute donc aucun habillage), mais son `errorElement`
    // couvre TOUTES les routes ci-dessous. Sans lui, une erreur non rattrapée
    // — notamment un chunk qui ne charge plus après déploiement une fois les
    // tentatives de lib/lazyChunk.ts épuisées — retombait sur l'écran
    // générique "Unexpected Application Error!" de React Router.
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/', element: <Home /> },
      // URLs localisees : cibles canoniques du hreflang. Un lien /pt partage sur
      // WhatsApp doit ouvrir la vitrine en portugais, quel que soit le visiteur.
      ...LOCALES.map((l) => ({
        path: `/${l.code}`,
        element: <PublicOnly>{pub(<LandingPage />)}</PublicOnly>,
      })),
      { path: '/login', element: <PublicOnly>{pub(<LoginPage />)}</PublicOnly> },
      { path: '/signup', element: <PublicOnly>{pub(<SignupPage />)}</PublicOnly> },
      { path: '/auth/google/callback', element: pub(<GoogleCallbackPage />) },
      // Lien d'activation partagé aux prospects (WhatsApp) : volontairement hors
      // PublicOnly, il doit fonctionner aussi pour un client déjà connecté.
      { path: '/activer', element: pub(<ActivateSubscriptionPage />) },
      // Tunnel commercial : accessible sans compte, c'est son point de depart.
      { path: '/activation', element: pub(<ActivationPage />) },
      // Retour du paiement : c'est le serveur qui tranche l'activation.
      { path: '/activation/retour', element: pub(<ActivationReturnPage />) },
      // Widget KkiaPay : public, le tunnel d'activation n'a pas encore de session.
      { path: '/paiement/kkiapay', element: pub(<KkiapayCheckoutPage />) },
      { path: '/forgot-password', element: <PublicOnly>{pub(<ForgotPasswordPage />)}</PublicOnly> },
      { path: '/reset-password', element: pub(<ResetPasswordPage />) },
      { path: '/verifier-email', element: pub(<VerifyEmailPage />) },
      // OculoTrack : portail fournisseurs / transporteurs (session séparée) et suivi public.
      { path: '/portail', element: pub(<PortalLogin />) },
      { path: '/portail/invitation/:token', element: pub(<PortalInvite />) },
      {
        path: '/portail/app',
        element: pub(<PortalShell />),
        children: [
          { index: true, element: pub(<PortalHome />) },
          { path: 'commandes', element: pub(<PortalOrders />) },
          { path: 'commande/:id', element: pub(<PortalOrder />) },
          { path: 'colis', element: pub(<PortalPackages />) },
          { path: 'colis/:id', element: pub(<PortalPackage />) },
          { path: 'scan', element: pub(<PortalScan />) },
          { path: 'retour', element: pub(<PortalReturn />) },
        ],
      },
      { path: '/track/:token', element: pub(<TrackPublicPage />) },
      // Formulaire des publicités : « test de vue gratuit », sans compte.
      { path: '/test-de-vue/:key', element: pub(<TestDeVuePage />) },
      // Pages légales (Google Play) : accessibles sans compte, y compris connecté.
      { path: '/confidentialite', element: pub(<PrivacyPage />) },
      { path: '/suppression-compte', element: pub(<AccountDeletionPage />) },
      { path: '/s/:token', element: pub(<ScanLanding />) },
      {
        element: <RequireAuth />,
        children: [
          {
            element: pub(<AppShell />),
            children: [
              { path: '/dashboard', element: perm('dashboard.view', <DashboardPage />) },
              { path: '/configuration-boutique', element: perm('dashboard.view', <StoreSetupPage />) },
              { path: '/onboarding/complete', element: perm('dashboard.view', <DemoCompletePage />) },
              { path: '/demo/videos', element: perm('dashboard.view', <DemoVideosPage />) },
              { path: '/optique/produits', element: perm('optique.products.view', <ProductsPage />) },
              { path: '/optique/stock', element: perm('optique.stock.view', <StockPage />) },
              { path: '/optique/clients', element: perm('optique.customers.view', <ClientsPage />) },
              { path: '/optique/prospects', element: perm('optique.customers.view', <ProspectsPage />) },
              { path: '/optique/caisse', element: perm('optique.sales.create', <PosPage />) },
              { path: '/optique/ventes', element: perm('optique.sales.view', <SalesPage kind="SALE" />) },
              { path: '/optique/devis', element: perm('optique.quotes.view', <SalesPage kind="QUOTE" />) },
              { path: '/optique/commandes-verres', element: perm('optique.sales.view', <LensOrdersPage />) },
              { path: '/optique/mesures', element: perm('optique.prescriptions.view', <MeasurementsPage />) },
              { path: '/optique/oculotrack', element: perm('oculotrack.view', <OculoTrackPage />) },
              { path: '/oculolab', element: perm('optique.prescriptions.view', <OculoLabPage />) },
              { path: '/oculolab/nouveau', element: perm('optique.prescriptions.create', <OculoLabEditor />) },
              { path: '/oculolab/:id', element: perm('optique.prescriptions.view', <OculoLabEditor />) },
              { path: '/oculorx/:tab?', element: perm('oculorx.view', <OculoRxPage />) },
              { path: '/optique/reparations', element: perm('optique.sales.view', <RepairsPage />) },
              { path: '/optique/renouvellements', element: perm('optique.customers.view', <RenewalsPage />) },
              { path: '/optique/etiquettes', element: perm('optique.products.view', <LabelsPage />) },
              { path: '/optique/caisse-session', element: perm('optique.cashregister.view', <CashRegisterPage />) },
              { path: '/parametres/roles', element: perm('rbac.roles.view', <RolesPage />) },
              { path: '/parametres/utilisateurs', element: perm('rbac.users.view', <UsersPage />) },
              { path: '/parametres/magasins', element: perm('settings.branches.view', <BranchesPage />) },
              { path: '/parametres/magasins/:id', element: perm('settings.branches.view', <BranchDetailPage />) },
              { path: '/parametres/journal', element: perm('audit.logs.view', <AuditPage />) },
              { path: '/parametres/abonnement', element: perm('billing.view', <SubscriptionPage />) },
              { path: '/parametres/profil', element: <ProfilePage /> },
              { path: '/aide', element: <SupportPage /> },
              { path: '/plateforme', element: <OperatorOnly><PlatformPage /></OperatorOnly> },
              // La section de la console vit dans l'URL : un lien est
              // partageable et un rechargement ne ramene pas a l'accueil.
              // `/plateforme/crm` est statique, donc prioritaire sur ce motif.
              { path: '/plateforme/:section', element: <OperatorOnly><PlatformPage /></OperatorOnly> },
              { path: '/plateforme/crm', element: <OperatorOnly><CrmPage /></OperatorOnly> },
              { path: '/plateforme/conseiller-ia', element: <OperatorOnly><AdvisorStatsPage /></OperatorOnly> },

              { path: '/clinique/dashboard', element: perm('clinic.patients.view', <ClinicDashboardPage />) },
              { path: '/clinique/patients', element: perm('clinic.patients.view', <PatientsPage />) },
              { path: '/clinique/consultations', element: perm('clinic.consultations.view', <ConsultationsPage />) },
              { path: '/clinique/rendez-vous', element: perm('clinic.appointments.view', <AppointmentsPage />) },
              { path: '/clinique/chirurgies', element: perm('clinic.surgeries.view', <SurgeriesPage />) },

              { path: '/gestion/personnel', element: perm('hr.employees.view', <EmployeesPage />) },
              { path: '/gestion/creances', element: perm('optique.sales.view', <ReceivablesPage />) },
              { path: '/gestion/rapports', element: perm('optique.sales.view', <ReportsPage />) },
              { path: '/gestion/finance', element: perm('finance.expenses.view', <FinancePage />) },
              { path: '/gestion/depenses-versements', element: perm('finance.expenses.view', <CashFlowPage />) },
              { path: '/gestion/fournisseurs', element: perm('suppliers.view', <SuppliersPage />) },
              { path: '/gestion/assurances', element: perm('insurance.view', <InsurancePage />) },
              { path: '/anomalies', element: perm('anomalies.view', <AnomaliesPage />) },

              { path: '*', element: <NotFound /> },
            ],
          },
        ],
      },
    ],
  },
]);
