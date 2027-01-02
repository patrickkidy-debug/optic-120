import { useTranslation } from 'react-i18next';
import { greeting } from '../lib/greeting';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { type ReactNode, type CSSProperties } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Filler,
} from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import {
  Banknote,
  TrendingUp,
  ShoppingBag,
  AlertTriangle,
  Receipt,
  Building2,
  Trophy,
  Wallet,
  Users,
  Package,
  ArrowUp,
  ArrowDown,
  UserPlus,
  ShoppingCart,
  Sparkles,
  Coffee,
  Sun,
  Moon,
  Sunrise,
  Flame,
  ShieldCheck,
  HandCoins,
  ClipboardList,
  Target,
  type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuthStore, usePermission } from '../store/auth';
import { useUIStore } from '../store/ui';
import { getDashboard, getAdminDashboard, listLensOrders } from '../features/optique/api';
import { StatCard, EmptyState, Badge, CurrencyDisplay, Button, STICKER_TONES } from '../components/ui';
import { Mascot } from '../components/brand/Mascot';
import { apiErrorMessage } from '../lib/api';
import { ForecastPanel } from '../components/ForecastPanel';
import { WatchDemoCard } from '../features/demo/WatchDemoCard';
import { formatCurrency, formatDate, formatDateTime } from '../lib/format';
import { getInsurerUpcoming } from '../features/management/api';
import { PerformanceChart } from '../components/dashboard/PerformanceChart';
import { WorkflowKanbanWidget } from '../components/dashboard/WorkflowKanban';
import { ActivityFeed } from '../components/dashboard/ActivityFeed';
import { StockSummary } from '../components/dashboard/StockSummary';
import { RenewalsWidget } from '../components/dashboard/RenewalsWidget';
import { InsuranceWidget } from '../components/dashboard/InsuranceWidget';
import { AlertsToday } from '../components/dashboard/AlertsToday';
import { StoreSetupCard } from '../components/dashboard/StoreSetupCard';
import { MonthGoalCard } from '../components/dashboard/MonthGoalCard';
import { tr } from '../lib/tr';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, ArcElement, Tooltip, Filler);

interface Motivation {
  text: string;
  icon: LucideIcon;
  color: string;
}

function getMotivationMessage(salesCount: number, revenue: number): Motivation {
  const hour = new Date().getHours();
  let timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night' = 'morning';

  if (hour >= 5 && hour < 12) {
    timeOfDay = 'morning';
  } else if (hour >= 12 && hour < 18) {
    timeOfDay = 'afternoon';
  } else if (hour >= 18 && hour < 22) {
    timeOfDay = 'evening';
  } else {
    timeOfDay = 'night';
  }

  let progress: 'empty' | 'normal' | 'great' = 'empty';
  if (salesCount === 0) {
    progress = 'empty';
  } else if (salesCount <= 3) {
    progress = 'normal';
  } else {
    progress = 'great';
  }

  const dayOfMonth = new Date().getDate();

  const messages: Record<
    typeof timeOfDay,
    Record<typeof progress, Motivation[]>
  > = {
    morning: {
      empty: [
        { text: tr('ui.DashboardPage.uneNouvelleJourneeCommencePreparez'), icon: Sunrise, color: "text-amber-500" },
        { text: tr('ui.DashboardPage.chaqueMatinEstUnePage'), icon: Sparkles, color: "text-violet-500" },
        { text: tr('ui.DashboardPage.leCafeEstChaudL'), icon: Coffee, color: "text-amber-700" }
      ],
      normal: [
        { text: tr('ui.DashboardPage.dejaDeBellesRealisationsCe'), icon: Sparkles, color: "text-violet-500" },
        { text: tr('ui.DashboardPage.laJourneeDemarreBienAvec', { salesCount: salesCount }), icon: Sunrise, color: "text-amber-500" }
      ],
      great: [
        { text: tr('ui.DashboardPage.quelDepartFoudroyantDejaSalescount', { salesCount: salesCount }), icon: Flame, color: "text-rose-500" },
        { text: tr('ui.DashboardPage.uneMatineeExceptionnelleAvecSalescount', { salesCount: salesCount }), icon: Trophy, color: "text-yellow-500" }
      ]
    },
    afternoon: {
      empty: [
        { text: tr('ui.DashboardPage.gardezLeSourireLeProchain'), icon: Sparkles, color: "text-violet-500" },
        { text: tr('ui.DashboardPage.laPatienceEtLaPerseverance'), icon: Sun, color: "text-amber-500" },
        { text: tr('ui.DashboardPage.uneApresMidiDynamiqueS'), icon: Sparkles, color: "text-teal-500" }
      ],
      normal: [
        { text: tr('ui.DashboardPage.leCompteurTourneFelicitationsPour', { salesCount: salesCount }), icon: Sparkles, color: "text-teal-500" },
        { text: tr('ui.DashboardPage.bonTravailSalescountVentesEnregistrees', { salesCount: salesCount }), icon: Sun, color: "text-amber-500" }
      ],
      great: [
        { text: tr('ui.DashboardPage.quellePerformanceIncroyableSalescountVen', { salesCount: salesCount, revenue: formatCurrency(revenue) }), icon: Trophy, color: "text-yellow-500" },
        { text: tr('ui.DashboardPage.rienNeVousArreteAujourd', { salesCount: salesCount }), icon: Flame, color: "text-rose-500" }
      ]
    },
    evening: {
      empty: [
        { text: tr('ui.DashboardPage.laJourneeSeTermineDoucement'), icon: Moon, color: "text-indigo-400" },
        { text: tr('ui.DashboardPage.memeLesJourneesCalmesPreparent'), icon: Sparkles, color: "text-indigo-400" }
      ],
      normal: [
        { text: tr('ui.DashboardPage.uneBelleJourneeProductiveS', { salesCount: salesCount }), icon: Moon, color: "text-indigo-400" },
        { text: tr('ui.DashboardPage.bravoPourCetteJourneeDe', { salesCount: salesCount }), icon: Sparkles, color: "text-indigo-400" }
      ],
      great: [
        { text: tr('ui.DashboardPage.quelleMagnifiqueMoissonSalescountVentes', { salesCount: salesCount }), icon: Trophy, color: "text-yellow-500" },
        { text: tr('ui.DashboardPage.uneJourneeMemorableSeTermine', { salesCount: salesCount, revenue: formatCurrency(revenue) }), icon: Flame, color: "text-rose-500" }
      ]
    },
    night: {
      empty: [
        { text: tr('ui.DashboardPage.leCalmeDeLaNuit'), icon: Moon, color: "text-indigo-400" },
        { text: tr('ui.DashboardPage.uneJourneeSEteintUne'), icon: Moon, color: "text-indigo-400" }
      ],
      normal: [
        { text: tr('ui.DashboardPage.lesVentesTardivesTemoignentDe'), icon: Moon, color: "text-indigo-400" },
        { text: tr('ui.DashboardPage.journeeTermineeAvecSalescountVentes', { salesCount: salesCount }), icon: Moon, color: "text-indigo-400" }
      ],
      great: [
        { text: tr('ui.DashboardPage.exceptionnelJusquAuBoutUne', { salesCount: salesCount }), icon: Trophy, color: "text-yellow-500" },
        { text: tr('ui.DashboardPage.victoireUneJourneeGrandioseDe', { salesCount: salesCount }), icon: Flame, color: "text-rose-500" }
      ]
    }
  };

  const list = messages[timeOfDay][progress];
  const index = dayOfMonth % list.length;
  return list[index];
}

const METHOD_LABELS: Record<string, string> = {
  get CASH() { return tr('ui.DashboardPage.especes'); },
  WAVE: 'Wave',
  ORANGE_MONEY: 'Orange Money',
  MTN_MOMO: 'MTN MoMo',
  get MOOV_MONEY() { return tr('ui.DashboardPage.moov'); },
  get FREE_MONEY() { return tr('ui.DashboardPage.free'); },
  get CARD() { return tr('ui.DashboardPage.carte'); },
  get CHEQUE() { return tr('ui.DashboardPage.cheque'); },
  AIRTEL_MONEY: 'Airtel Money',
};
const METHOD_COLORS = ['#3b82f6', '#22d3ee', '#f97316', '#20c997', '#a855f7', '#f59e0b', '#ef4444'];

function statusTone(status: string) {
  if (status === 'PAID') return 'success' as const;
  if (status === 'PARTIALLY_PAID' || status === 'CONFIRMED') return 'warning' as const;
  if (status === 'CANCELLED') return 'danger' as const;
  return 'neutral' as const;
}

/** Variation en % entre une valeur courante et précédente (null si non pertinent). */
function pctDelta(current: number, prev: number): number | null {
  if (prev <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - prev) / prev) * 100);
}

function DeltaChip({ pct, label }: { pct: number | null; label?: string }) {
  if (pct === null) return null;
  const up = pct >= 0;
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold',
        up ? 'bg-[color:var(--success)]/15 text-success' : 'bg-[color:var(--danger)]/15 text-danger',
      )}
    >
      {up ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
      {Math.abs(pct)}%{label ? <span className="ml-1 font-normal text-content-faint">{label}</span> : null}
    </span>
  );
}

/**
 * Objectif mensuel de CA : progression vers l'objectif fixé dans les réglages
 * du cabinet, avec le rythme attendu au prorata des jours écoulés (un repère
 * fin sur la barre). Vert = objectif atteint ; sinon « bon rythme » quand le
 * réalisé dépasse le prorata.
 */
function MonthTargetCard({ revenue, target }: { revenue: number; target: number }) {
  const { t } = useTranslation();
  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const expectedPct = Math.round((now.getDate() / daysInMonth) * 100);
  const pct = Math.min(100, Math.round((revenue / target) * 100));
  const reached = revenue >= target;
  const onTrack = pct >= expectedPct;
  return (
    <div className="mt-6 card card-sticker p-5" style={{ '--sticker': reached ? '#22c55e' : '#7c3aed' } as CSSProperties}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display font-bold text-content">
          <Target className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('dashboard.monthTarget')}
        </h3>
        <Badge tone={reached ? 'success' : onTrack ? 'success' : 'warning'}>
          {reached
            ? t('dashboard.monthTargetReached')
            : onTrack
              ? t('dashboard.monthTargetOnTrack')
              : t('dashboard.monthTargetBehind')}
        </Badge>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-arcade text-[22px] leading-tight text-content">
          {formatCurrency(revenue)} <span className="text-sm text-content-faint">/ {formatCurrency(target)}</span>
        </p>
        {!reached && (
          <p className="text-xs text-content-muted">
            {formatCurrency(Math.max(0, target - revenue))} {t('dashboard.monthTargetRemaining')}
          </p>
        )}
      </div>
      <div
        className="relative mt-3 h-3 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t('dashboard.monthTarget')}
      >
        <div
          className="h-full rounded-full transition-[width] duration-700"
          style={{ width: `${pct}%`, background: 'linear-gradient(90deg,#7c3aed,#ec4899,#f97316)' }}
        />
        {/* Repère du rythme attendu (prorata des jours écoulés). */}
        {!reached && expectedPct > 2 && expectedPct < 98 && (
          <span
            aria-hidden
            className="absolute inset-y-0 w-0.5 bg-content/40"
            style={{ left: `${expectedPct}%` }}
          />
        )}
      </div>
      <p className="mt-1.5 text-right font-arcade text-sm text-content">{pct}%</p>
    </div>
  );
}

/** Mini graphe en ligne (tendance), tracé en SVG, dégradé de marque. */
function Sparkline({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const max = Math.max(1, ...data);
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * 100},${30 - (v / max) * 26 - 2}`)
    .join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-full">
      <defs>
        <linearGradient id="sparkGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7c3aed" />
          <stop offset="1" stopColor="#ec4899" />
        </linearGradient>
      </defs>
      <polyline
        points={pts}
        fill="none"
        stroke="url(#sparkGrad)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Tons des cartes chiffrées : teintes « sticker » partagées (ombre + pastille).
const KPI_TONES = {
  primary: STICKER_TONES.primary,
  success: STICKER_TONES.success,
  accent: STICKER_TONES.accent,
  danger: STICKER_TONES.danger,
};

function KpiCard({
  icon: Icon,
  label,
  value,
  tone = 'primary',
  delta,
  deltaLabel,
  spark,
  sub,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: keyof typeof KPI_TONES;
  delta?: number | null;
  deltaLabel?: string;
  spark?: number[];
}) {
  return (
    <div className="card card-sticker group relative overflow-hidden p-5" style={{ '--sticker': KPI_TONES[tone].shadow } as CSSProperties}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm text-content-muted">{label}</p>
          <p className="mt-1.5 font-arcade text-[20px] leading-tight text-content">{value}</p>
          {sub && <p className="mt-1 text-xs text-content-muted">{sub}</p>}
          {delta !== undefined && (
            <div className="mt-2">
              <DeltaChip pct={delta ?? null} label={deltaLabel} />
            </div>
          )}
        </div>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#120a2b]" style={{ background: KPI_TONES[tone].chip }}>
          <Icon className="h-5 w-5" />
        </span>
      </div>
      {spark && <div className="-mb-1 mt-3 opacity-80">{<Sparkline data={spark} />}</div>}
    </div>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
  tone = 'primary',
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  tone?: keyof typeof KPI_TONES;
}) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#120a2b]" style={{ background: KPI_TONES[tone].chip }}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-xs text-content-muted">{label}</p>
        <p className="font-arcade text-base text-content">{value}</p>
      </div>
    </div>
  );
}

function TopProductsCard({
  products,
}: {
  products: { name: string; revenue: number; quantity: number }[];
}) {
  const { t } = useTranslation();
  const max = Math.max(1, ...products.map((p) => p.revenue));
  return (
    <div className="card p-5 lg:col-span-2">
      <div className="mb-4 flex items-center gap-2">
        <Package className="h-4 w-4 text-primary" />
        <h3 className="font-display font-bold text-content">{t('dashboard.topProducts')}</h3>
      </div>
      {products.length === 0 ? (
        <div className="grid h-40 place-items-center text-sm text-content-muted">
          {t('dashboard.noSalesRecorded')}
        </div>
      ) : (
        <div className="space-y-3">
          {products.map((p, i) => (
            <div key={`${p.name}-${i}`}>
              <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                <span className="truncate text-content">
                  {i + 1}. {p.name}
                </span>
                <span className="shrink-0 font-semibold text-content">
                  {formatCurrency(p.revenue)}
                  <span className="ml-2 text-xs font-normal text-content-faint">
                    {p.quantity} vendu{p.quantity > 1 ? 's' : ''}
                  </span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                <div
                  className="h-full rounded-full bg-brand transition-all duration-500"
                  style={{ width: `${(p.revenue / max) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Ossature affichée pendant le chargement du tableau de bord (perçu instantané). */
function DashboardSkeleton({ welcome, title }: { welcome: string; title: string }) {
  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h1 className="font-arcade text-[26px] leading-tight text-content sm:text-[32px]">{welcome}</h1>
          <p className="mt-1 text-sm text-content-muted">{title}</p>
        </div>
        <div className="flex w-full max-w-lg items-center gap-3 rounded-2xl border border-surface-3 bg-surface-2/50 p-3.5 animate-pulse">
          <div className="h-9 w-9 shrink-0 rounded-xl bg-surface-3" />
          <div className="w-full space-y-2">
            <div className="h-2 w-24 rounded bg-surface-3" />
            <div className="h-3.5 w-4/5 rounded bg-surface-3" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card animate-pulse p-5">
            <div className="h-3 w-24 rounded bg-surface-3" />
            <div className="mt-3 h-7 w-32 rounded bg-surface-3" />
          </div>
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card h-64 animate-pulse lg:col-span-2" />
        <div className="card h-64 animate-pulse" />
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const branchId = useUIStore((s) => s.activeBranchId);

  const isAdmin = usePermission('finance.expenses.view');

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ['dashboard', branchId],
    queryFn: () => getDashboard(branchId ?? undefined),
  });

  const { data: admin } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: getAdminDashboard,
    enabled: isAdmin,
  });

  // Paiements mensuels à venir des assurances (visible avec insurance.view).
  const canSeeInsurers = usePermission('insurance.view');
  const { data: insurerUpcoming } = useQuery({
    queryKey: ['insurer-upcoming'],
    queryFn: () => getInsurerUpcoming(),
    enabled: canSeeInsurers,
  });

  // Permissions des nouveaux widgets (workflow verres, stock, renouvellements).
  const canSeeOrders = usePermission('optique.sales.view');
  const canSeeCustomers = usePermission('optique.customers.view');
  const canSeeStock = usePermission('optique.stock.view');

  // Commandes en cours (KPI + widgets) : même clé de cache que la page
  // Commandes de verres, pour éviter une requête réseau redondante.
  const { data: lensOrders } = useQuery({
    queryKey: ['lens-orders'],
    queryFn: () => listLensOrders(),
    enabled: canSeeOrders,
  });
  const ongoingOrders = (lensOrders ?? []).filter((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED').length;

  // Échec définitif (pas juste "en cours") : sans ce garde-fou distinct de
  // isLoading, la page restait bloquée sur le squelette pour toujours, sans
  // jamais indiquer qu'une erreur s'était produite.
  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[color:var(--danger)]/15 text-danger">
          <AlertTriangle className="h-7 w-7" />
        </span>
        <p className="font-display text-lg font-bold text-content">{tr('ui.DashboardPage.impossibleDeChargerLeTableau')}</p>
        <p className="max-w-sm text-sm text-content-muted">{apiErrorMessage(error)}</p>
        <Button onClick={() => refetch()} loading={isFetching}>{tr('ui.DashboardPage.reessayer')}</Button>
      </div>
    );
  }

  // On affiche tout de suite l'ossature de la page (titre + cartes en attente)
  // plutôt qu'un spinner plein écran : l'accès paraît instantané, les chiffres
  // se remplissent dès que getDashboard répond.
  if (isLoading || !data) return <DashboardSkeleton welcome={`${greeting()}, ${user?.firstName ?? ''}`} title={t('dashboard.title')} />;

  const salesByDay = data.revenueByDay.map((d) => d.sales ?? 0);
  const todaySalesTrendPrev = salesByDay.slice(0, -1);
  const avgPrevDailySales = todaySalesTrendPrev.length
    ? todaySalesTrendPrev.reduce((a, b) => a + b, 0) / todaySalesTrendPrev.length
    : 0;

  const hasPayments = data.paymentBreakdown.length > 0;
  const doughnutData = {
    labels: data.paymentBreakdown.map((p) => METHOD_LABELS[p.method] ?? p.method),
    datasets: [
      {
        data: data.paymentBreakdown.map((p) => p.total),
        backgroundColor: METHOD_COLORS,
        borderWidth: 0,
      },
    ],
  };

  const motivation = getMotivationMessage(data.todaySalesCount ?? 0, data.todayRevenue ?? 0);
  const MotivationIcon = motivation.icon;

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h1 className="font-arcade text-[26px] leading-tight text-content sm:text-[32px]">
            {greeting()}, <span className="text-gradient">{user?.firstName}</span>
          </h1>
          <p className="mt-1 text-sm text-content-muted">{t('dashboard.title')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/optique/caisse" className="btn-primary h-9 rounded-xl px-3.5 text-sm">
              <ShoppingCart className="h-4 w-4" /> {tr('ui.DashboardPage.nouvelleVente')}
            </Link>
            <Link to="/optique/clients" className="btn-outline h-9 rounded-xl px-3.5 text-sm">
              <UserPlus className="h-4 w-4" /> {tr('ui.DashboardPage.nouveauClient')}
            </Link>
            <WatchDemoCard mini />
          </div>
        </div>
        <div className="flex max-w-lg items-end gap-2">
          <div className="min-w-0 flex-1 rounded-2xl rounded-br-sm bg-white px-4 py-3 text-[#120a2b] shadow-[5px_5px_0_#7c3aed]">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#6d28d9]">
              <MotivationIcon className={clsx('h-3.5 w-3.5', motivation.color)} />
              {tr('ui.DashboardPage.inspirationDuMoment')}
            </p>
            <p className="mt-1 text-xs font-semibold leading-relaxed md:text-sm">{motivation.text}</p>
          </div>
          <Mascot className="w-[78px] shrink-0 md:w-[92px]" />
        </div>
      </div>

      {/* Seul encart mis en avant du tableau de bord : la configuration de la
          boutique (disparaît une fois toutes les étapes terminées ET la fin
          confirmée). La démonstration vidéo n'est plus qu'un bouton discret
          dans la barre d'actions ci-dessus, pour ne pas lui faire concurrence. */}
      <StoreSetupCard />

      {/* KPI principaux */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard icon={Banknote} label={t('dashboard.todayRevenueFull')} value={<CurrencyDisplay amount={data.todayRevenue} />} tone="primary" />
        <KpiCard
          icon={TrendingUp}
          label={`${t('dashboard.monthRevenueFull')} net`}
          value={<CurrencyDisplay amount={data.monthRevenue} />}
          sub={
            data.monthRevenueGross !== undefined ? (
              <>
                {tr('ui.DashboardPage.caBrutMois')} : <span className="font-semibold text-content">{formatCurrency(data.monthRevenueGross)}</span>
                {' · '}
                {tr('ui.DashboardPage.depensesMois')} : {formatCurrency(data.monthExpenses ?? 0)}
              </>
            ) : undefined
          }
          tone="success"
          delta={pctDelta(data.monthRevenue ?? 0, data.prevMonthToDateRevenue ?? 0)}
          deltaLabel={t('dashboard.vsPrevMonth')}
          spark={(data.revenueByDay ?? []).map((d) => d.revenue)}
        />
        <KpiCard
          icon={ShoppingBag}
          label={t('dashboard.todaySales')}
          value={String(data.todaySalesCount)}
          sub={
            <>
              {tr('ui.DashboardPage.ventesDuMois')} : <span className="font-semibold text-content">{data.monthSalesCount ?? 0}</span>
            </>
          }
          tone="accent"
          delta={pctDelta(data.todaySalesCount ?? 0, avgPrevDailySales)}
          deltaLabel={tr('ui.DashboardPage.vsMoy6j')}
          spark={salesByDay}
        />
        <KpiCard icon={ShoppingCart} label={t('dashboard.avgBasket')} value={<CurrencyDisplay amount={data.avgBasket ?? 0} />} tone="primary" />
        {data.activeCustomers !== undefined && (
          <KpiCard
            icon={Users}
            label={tr('ui.DashboardPage.clientsActifs30j')}
            value={String(data.activeCustomers)}
            tone="accent"
            delta={pctDelta(data.activeCustomers ?? 0, data.activeCustomersPrev ?? 0)}
            deltaLabel={tr('ui.DashboardPage.vs30jPrec')}
          />
        )}
        {canSeeOrders && (
          <KpiCard icon={ClipboardList} label={tr('ui.DashboardPage.commandesEnCours')} value={String(ongoingOrders)} tone="success" />
        )}
      </div>

      {/* Objectif mensuel de CA (réglages du cabinet) : barre de progression
          et rythme attendu au prorata du mois écoulé. Masqué si aucun objectif. */}
      {data.monthTarget ? (
        <MonthGoalCard mt={data.monthTarget} canEdit={!!data.canEditTarget} />
      ) : (data.monthlyTarget ?? 0) > 0 && (
        <MonthTargetCard revenue={data.monthRevenue ?? 0} target={data.monthlyTarget ?? 0} />
      )}

      {/* Workflow des commandes de verres, en un coup d'œil. */}
      <div className="mt-6">
        <WorkflowKanbanWidget enabled={canSeeOrders} />
      </div>

      {/* Répartition du CA : encaissé auprès des clients vs pris en charge par les assurances. */}
      <div className="mt-6 card p-5">
        <h3 className="mb-4 font-display font-bold text-content">
          {tr('ui.DashboardPage.chiffreDAffairesEncaisseVs')}
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <MiniStat
            icon={HandCoins}
            label={tr('ui.DashboardPage.encaisseClientsJour')}
            value={formatCurrency(data.todayCollected ?? 0)}
            tone="success"
          />
          <MiniStat
            icon={ShieldCheck}
            label={tr('ui.DashboardPage.partAssurancesJour')}
            value={formatCurrency(data.todayInsurance ?? 0)}
            tone="accent"
          />
          <MiniStat
            icon={Receipt}
            label={tr('ui.DashboardPage.depensesJour')}
            value={`- ${formatCurrency(data.todayExpenses ?? 0)}`}
            tone="danger"
          />
          <MiniStat
            icon={HandCoins}
            label={tr('ui.DashboardPage.encaisseClientsMois')}
            value={formatCurrency(data.monthCollected ?? 0)}
            tone="success"
          />
          <MiniStat
            icon={ShieldCheck}
            label={tr('ui.DashboardPage.partAssurancesMois')}
            value={formatCurrency(data.monthInsurance ?? 0)}
            tone="accent"
          />
        </div>
      </div>

      {/* Paiements mensuels à venir des assurances. */}
      {canSeeInsurers && insurerUpcoming && insurerUpcoming.items.length > 0 && (
        <div className="mt-6 card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-content">
              {tr('ui.DashboardPage.paiementsAssurancesAVenir')}
            </h3>
            <Badge tone="info">
              {tr('ui.DashboardPage.echeance')} {formatDate(insurerUpcoming.dueDate)}
            </Badge>
          </div>
          <div className="space-y-2">
            {insurerUpcoming.items.map((i) => (
              <div
                key={i.insurerId}
                className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2"
              >
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary-soft text-primary">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-content">{i.name}</p>
                    <p className="text-xs text-content-faint">{i.salesCount} {tr('ui.DashboardPage.venteSCeMois')}</p>
                  </div>
                </div>
                <span className="font-display font-bold text-content">{formatCurrency(i.amount)}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-between border-t pt-3 text-sm">
            <span className="text-content-muted">{tr('ui.DashboardPage.totalAttenduCeMois')}</span>
            <span className="font-display font-bold text-content">{formatCurrency(insurerUpcoming.total)}</span>
          </div>
        </div>
      )}

      <ForecastPanel stockOnly={!!data.monthTarget && data.monthTarget.target > 0} />

      {/* Analyses : top produits + indicateurs clés */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <TopProductsCard products={data.topProducts ?? []} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-1">
          <MiniStat icon={UserPlus} label={t('dashboard.newCustomers')} value={String(data.newCustomersMonth ?? 0)} tone="accent" />
          <MiniStat icon={Users} label={t('dashboard.totalCustomers')} value={String(data.customersCount)} tone="primary" />
          <MiniStat
            icon={AlertTriangle}
            label={t('dashboard.lowStockLabel')}
            value={String(data.lowStockCount)}
            tone={data.lowStockCount > 0 ? 'danger' : 'success'}
          />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <PerformanceChart branchId={branchId} />

        <div className="card p-5">
          <h3 className="mb-4 font-display font-bold text-content">{t('dashboard.paymentMethods')}</h3>
          {hasPayments ? (
            <div className="h-64">
              <Doughnut
                data={doughnutData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: '65%',
                  plugins: { legend: { position: 'bottom', labels: { color: '#94a3b8', boxWidth: 12 } } },
                }}
              />
            </div>
          ) : (
            <div className="grid h-64 place-items-center text-sm text-content-muted">
              {t('dashboard.noSales')}
            </div>
          )}
        </div>
      </div>

      {/* Activité du jour + alertes à traiter. */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ActivityFeed branchId={branchId} />
        <AlertsToday
          lowStockCount={data.lowStockCount}
          canOrders={canSeeOrders}
          canCustomers={canSeeCustomers}
          canInsurance={canSeeInsurers}
        />
      </div>

      {/* Stock, renouvellements et assurances. */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <StockSummary branchId={branchId} enabled={canSeeStock} />
        <RenewalsWidget enabled={canSeeCustomers} />
        <InsuranceWidget enabled={canSeeInsurers} />
      </div>

      <div className="card mt-6 overflow-hidden">
        <div className="border-b px-5 py-4">
          <h3 className="font-display font-bold text-content">{t('dashboard.recentSales')}</h3>
        </div>
        {data.recentSales.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={Receipt} title={t('dashboard.noSales')} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-content-faint">
                  <th className="table-cell font-semibold">{t('sales.number')}</th>
                  <th className="table-cell font-semibold">{t('sales.customer')}</th>
                  <th className="table-cell font-semibold">{t('common.status')}</th>
                  <th className="table-cell text-right font-semibold">{t('common.total')}</th>
                  <th className="table-cell text-right font-semibold">{t('sales.date')}</th>
                </tr>
              </thead>
              <tbody>
                {data.recentSales.map((s) => (
                  <tr key={s.id} className="border-b last:border-0 hover:bg-surface-2/50">
                    <td className="table-cell font-medium text-content">{s.number}</td>
                    <td className="table-cell text-content-muted">{s.customer ?? '—'}</td>
                    <td className="table-cell">
                      <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                    </td>
                    <td className="table-cell text-right font-semibold text-content">
                      {formatCurrency(s.total)}
                    </td>
                    <td className="table-cell text-right text-content-muted">
                      {formatDateTime(s.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ---- Vue administrateur (enrichie) ---- */}
      {isAdmin && admin && (
        <div className="mt-8">
          <div className="mb-4 flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary-soft text-primary">
              <Building2 className="h-4 w-4" />
            </span>
            <h2 className="font-display text-lg font-bold text-content">{t('dashboard.adminView')}</h2>
            <span className="text-xs text-content-faint">{tr('ui.DashboardPage.moisEnCours')}</span>
          </div>

          {/* Finance du mois */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard icon={Banknote} label={t('dashboard.revenueMonth')} value={formatCurrency(admin.finance.monthRevenue)} tone="success" />
            <StatCard icon={Wallet} label={t('dashboard.expensesMonth')} value={formatCurrency(admin.finance.monthExpenses)} tone="danger" />
            <StatCard
              icon={TrendingUp}
              label={t('dashboard.netMonth')}
              value={formatCurrency(admin.finance.net)}
              tone={admin.finance.net >= 0 ? 'primary' : 'danger'}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Par magasin */}
            <div className="card p-5">
              <h3 className="mb-4 flex items-center gap-2 font-display font-bold text-content">
                <Building2 className="h-4 w-4 text-primary" /> {tr('ui.DashboardPage.parMagasin')}
              </h3>
              {admin.branchBreakdown.length === 0 ? (
                <p className="text-sm text-content-muted">{t('dashboard.noDataMonth')}</p>
              ) : (
                <div className="space-y-3">
                  {admin.branchBreakdown.map((b) => {
                    const max = Math.max(1, ...admin.branchBreakdown.map((x) => x.revenue));
                    return (
                      <div key={b.name}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="text-content">{b.name}</span>
                          <span className="font-semibold text-content">
                            {formatCurrency(b.revenue)}
                            <span className="ml-2 text-xs font-normal text-content-faint">{b.salesCount} ventes</span>
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                          <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((b.revenue / max) * 100)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top vendeurs */}
            <div className="card p-5">
              <h3 className="mb-4 flex items-center gap-2 font-display font-bold text-content">
                <Trophy className="h-4 w-4 text-accent" /> {tr('ui.DashboardPage.meilleursVendeurs')}
              </h3>
              {admin.topSellers.length === 0 ? (
                <p className="text-sm text-content-muted">{t('dashboard.noSalesMonth')}</p>
              ) : (
                <div className="space-y-2">
                  {admin.topSellers.map((s, i) => (
                    <div key={s.name + i} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2">
                      <span className="flex items-center gap-3 text-sm">
                        <span className="grid h-6 w-6 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary">{i + 1}</span>
                        <span className="text-content">{s.name}</span>
                      </span>
                      <span className="text-sm font-semibold text-content">
                        {formatCurrency(s.revenue)}
                        <span className="ml-2 text-xs font-normal text-content-faint">{s.salesCount}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Équipe */}
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard icon={Users} label={t('dashboard.activeUsers')} value={`${admin.team.usersActive} / ${admin.team.usersTotal}`} tone="primary" />
          </div>
        </div>
      )}
    </div>
  );
}
