import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BadgeCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  Crown,
  FileText,
  HeartPulse,
  Loader2,
  MessageCircle,
  Receipt,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  Users,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';
import { TEAM_WHATSAPP_DISPLAY, transferReceiptLink } from '../../lib/whatsapp';
import type { PaymentMethod, BillingCycle } from '@oculo/shared-types';
import {
  getPlans,
  getSubscription,
  getInvoices,
  subscribe,
  payInvoice,
  billingPaymentStatus,
  simulateBillingPayment,
  getPayInfo,
  subscribeManual,
  type Plan,
  type ManualPaymentChannel,
  type ManualSubscribeResult,
} from '../../features/billing/api';
import { useAuthStore, usePermission } from '../../store/auth';
import { planPrice, planPriceForCycle, BILLING_CYCLE_MONTHS, BILLING_CYCLE_DISCOUNT } from '@oculo/shared-types';
import { apiErrorMessage } from '../../lib/api';
import { trackPixelEvent } from '../../lib/pixel';
import { formatCurrency, formatDate, getActiveCurrency } from '../../lib/format';
import { PageHeader, Button, Modal, Badge, PageLoader, StatCard } from '../../components/ui';
import { PaymentMethodLogos } from '../../components/PaymentMethodLogos';
import { tr } from '../../lib/tr';
import { trFr } from '../../lib/sharedLabels';

// Trace un paiement lancé en plein écran (redirection Moneroo) le temps que
// l'utilisateur revienne sur la page, afin de pouvoir confirmer le Purchase
// Meta Pixel sans dépendre d'un paramètre d'URL renvoyé par Moneroo.
const PENDING_PURCHASE_KEY = 'oculo-pending-purchase';

const STATUS: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'info' }> = {
  TRIALING: { get label() { return tr('ui.SubscriptionPage.enAttenteDePaiement'); }, tone: 'warning' },
  ACTIVE: { get label() { return tr('ui.SubscriptionPage.actif'); }, tone: 'success' },
  PAST_DUE: { get label() { return tr('ui.SubscriptionPage.paiementEnRetard'); }, tone: 'warning' },
  SUSPENDED: { get label() { return tr('ui.SubscriptionPage.suspendu'); }, tone: 'danger' },
  CANCELLED: { get label() { return tr('ui.SubscriptionPage.annule'); }, tone: 'danger' },
};

/** Factures qu'on peut (re)payer depuis cette page. */
const PAYABLE = new Set(['PENDING', 'PARTIALLY_PAID', 'FAILED']);

/** Statut d'une facture : libellé et couleur. */
function invoiceStatus(status: string): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  switch (status) {
    case 'PAID':
      return { label: tr('ui.SubscriptionPage.payee'), tone: 'success' };
    case 'FAILED':
      return { label: tr('ui.SubscriptionPage.echouee'), tone: 'danger' };
    case 'CANCELLED':
    case 'VOID':
      return { label: tr('ui.SubscriptionPage.factureAnnulee'), tone: 'neutral' };
    case 'REFUNDED':
    case 'PARTIALLY_REFUNDED':
      return { label: tr('ui.SubscriptionPage.factureRemboursee'), tone: 'neutral' };
    default:
      return { label: tr('ui.SubscriptionPage.enAttente'), tone: 'warning' };
  }
}

/** Cycle choisi sur la landing : URL (?cycle=) d'abord, sinon mémorisé à l'inscription. */
function readSelectedCycle(params: URLSearchParams): BillingCycle {
  const fromUrl = params.get('cycle');
  if (fromUrl === 'QUARTERLY' || fromUrl === 'SEMIANNUAL') return fromUrl;
  const stored = sessionStorage.getItem('oculo-cycle');
  return stored === 'QUARTERLY' || stored === 'SEMIANNUAL' ? stored : 'MONTHLY';
}

const CYCLES: BillingCycle[] = ['MONTHLY', 'QUARTERLY', 'SEMIANNUAL'];
const CYCLE_LABEL: Record<BillingCycle, () => string> = {
  MONTHLY: () => tr('ui.SubscriptionPage.n1Mois'),
  QUARTERLY: () => tr('ui.SubscriptionPage.n3Mois'),
  SEMIANNUAL: () => tr('ui.SubscriptionPage.n6Mois'),
};

/**
 * Choix de la durée à payer, présenté en trois cartes : total, équivalent
 * mensuel et économie. Remplace l'ancienne grille d'offres (offre unique).
 */
function DurationPicker({
  planCode,
  currency,
  cycle,
  onChange,
}: {
  planCode: string;
  currency: string;
  cycle: BillingCycle;
  onChange: (c: BillingCycle) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="radiogroup" aria-label={tr('ui.SubscriptionPage.choisissezLaDuree')}>
      {CYCLES.map((c) => {
        const months = BILLING_CYCLE_MONTHS[c];
        const total = planPriceForCycle(planCode, currency, c);
        const discount = BILLING_CYCLE_DISCOUNT[c];
        const savings = planPrice(planCode, currency) * months - total;
        const active = cycle === c;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(c)}
            className={clsx(
              'relative flex flex-col items-start rounded-2xl border-2 p-4 text-left transition',
              active ? 'border-primary bg-primary-soft shadow-glow' : 'border-line bg-surface hover:border-primary/50',
            )}
          >
            <span className="flex w-full items-center justify-between gap-2">
              <span className="text-sm font-bold text-content">{CYCLE_LABEL[c]()}</span>
              {discount > 0 ? (
                <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-extrabold text-success">
                  −{Math.round(discount * 100)}%
                </span>
              ) : (
                <span
                  className={clsx(
                    'grid h-5 w-5 place-items-center rounded-full border-2',
                    active ? 'border-primary bg-primary text-white' : 'border-line',
                  )}
                  aria-hidden="true"
                >
                  {active && <Check className="h-3 w-3" />}
                </span>
              )}
            </span>
            <span className="mt-2 font-arcade text-xl leading-tight text-content">{formatCurrency(total)}</span>
            {months > 1 ? (
              <>
                <span className="mt-0.5 text-xs text-content-muted">
                  {tr('ui.SubscriptionPage.environParMois', { amount: formatCurrency(Math.round(total / months)) })}
                </span>
                <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-success">
                  <Tag className="h-3 w-3" /> {tr('ui.SubscriptionPage.economisez')} {formatCurrency(savings)}
                </span>
              </>
            ) : (
              <span className="mt-0.5 text-xs text-content-muted">{tr('ui.SubscriptionPage.sansEngagement')}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SubscriptionPage() {
  const currency = getActiveCurrency();
  const qc = useQueryClient();
  const canManage = usePermission('billing.manage');
  const setSuspended = useAuthStore((s) => s.setSuspended);
  const [payFor, setPayFor] = useState<{ kind: 'plan' | 'invoice'; id: string; label: string; amount: number; currency?: string; xof?: number; cycle: BillingCycle } | null>(null);
  const payRef = useRef<HTMLDivElement | null>(null);

  const { data: sub, isLoading } = useQuery({ queryKey: ['subscription'], queryFn: getSubscription });
  const { data: plans } = useQuery({ queryKey: ['plans'], queryFn: getPlans });
  const { data: invoices } = useQuery({ queryKey: ['invoices'], queryFn: getInvoices });

  // Offre à payer : celle de l'abonnement si elle est encore proposée, sinon
  // l'offre unique (un abonnement resté sur une ancienne offre paie la nouvelle).
  const payPlan: Plan | undefined = plans?.find((p) => p.code === sub?.plan.code) ?? plans?.[0];

  // On ne lève la garde que si l'abonnement donne RÉELLEMENT accès : statut
  // actif ET période en cours non expirée. Un statut "TRIALING" (en attente de
  // paiement, période déjà expirée) ne doit jamais débloquer le dashboard,
  // sinon l'utilisateur accéderait à son espace sans avoir payé.
  useEffect(() => {
    const hasAccess =
      sub != null &&
      sub.status !== 'SUSPENDED' &&
      sub.status !== 'CANCELLED' &&
      new Date(sub.currentPeriodEnd).getTime() > Date.now();
    if (hasAccess) setSuspended(false);
  }, [sub, setSuspended]);

  // Retour d'une redirection plein écran vers Moneroo (forfait payant choisi
  // à l'inscription) : on reprend le suivi du paiement amorcé avant le départ
  // pour confirmer l'événement Purchase une fois le paiement validé.
  const resumedPurchase = useRef(false);
  // Retour de la page de paiement : sans message, le client revenait sur
  // cette même page (succès, échec ou annulation) et croyait que « rien ne
  // s'était passé ». On affiche donc le résultat du paiement.
  const [returnState, setReturnState] = useState<'checking' | 'success' | 'failed' | 'unknown' | null>(null);
  useEffect(() => {
    if (resumedPurchase.current) return;
    resumedPurchase.current = true;
    const raw = sessionStorage.getItem(PENDING_PURCHASE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(PENDING_PURCHASE_KEY);
    let pending: { paymentId: string; planName: string; amount: number };
    try {
      pending = JSON.parse(raw);
    } catch {
      return;
    }
    let attempts = 0;
    setReturnState('checking');
    const iv = setInterval(async () => {
      attempts += 1;
      try {
        const s = await billingPaymentStatus(pending.paymentId);
        if (s.status === 'SUCCESS') {
          // eventID identique au eventId envoyé côté serveur (Conversions API) → déduplication Meta.
          trackPixelEvent(
            'Purchase',
            { value: pending.amount, currency: 'XOF', content_name: pending.planName },
            `purchase_${pending.paymentId}`,
          );
          qc.invalidateQueries({ queryKey: ['subscription'] });
          qc.invalidateQueries({ queryKey: ['invoices'] });
          setSuspended(false);
          setReturnState('success');
          clearInterval(iv);
        } else if (s.status === 'FAILED' || s.status === 'CANCELLED') {
          setReturnState('failed');
          clearInterval(iv);
        } else if (attempts >= 24) {
          setReturnState('unknown');
          clearInterval(iv);
        }
      } catch {
        setReturnState('unknown');
        clearInterval(iv);
      }
    }, 2500);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Offre présélectionnée depuis la landing (?plan=CODE&cycle=SEMIANNUAL).
  const [params, setParams] = useSearchParams();

  // Durée à payer (1, 3 ou 6 mois) — initialisée depuis l'URL si le visiteur a
  // déjà choisi « 6 mois » sur la landing.
  const [cycle, setCycle] = useState<BillingCycle>(readSelectedCycle(params));

  const openPayment = (c: BillingCycle) => {
    if (!payPlan) return;
    setPayFor({
      kind: 'plan',
      id: payPlan.id,
      label: payPlan.name,
      amount: planPriceForCycle(payPlan.code, currency, c),
      xof: planPriceForCycle(payPlan.code, 'XOF', c),
      cycle: c,
    });
  };

  // « Activer l'abonnement » (bandeau d'essai) arrive avec ?pay=1 : on ouvre
  // aussitôt le paiement de l'offre en cours, même si on est déjà sur la page.
  useEffect(() => {
    if (params.get('pay') !== '1' || !sub || !payPlan || !canManage) return;
    openPayment(cycle);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, sub, payPlan, canManage, currency, cycle, setParams]);
  const autoOpened = useRef(false);
  const [autoLaunch, setAutoLaunch] = useState(false);
  useEffect(() => {
    const code = params.get('plan');
    if (!code || autoOpened.current || !plans || plans.length === 0) return;
    // Ancien lien (?plan=GROWTH…) : on retombe sur l'offre unique.
    const plan = plans.find((p) => p.code === code) ?? plans[0]!;
    autoOpened.current = true;
    // Cycle porté depuis la landing (?cycle=SEMIANNUAL), sinon mensuel par défaut.
    const initCycle: BillingCycle = readSelectedCycle(params);
    const amount = planPriceForCycle(plan.code, currency, initCycle);
    // Plus d'essai gratuit : l'offre présélectionnée après l'inscription lance
    // directement le paiement.
    setAutoLaunch(true);
    subscribe(plan.id, 'WAVE', undefined, initCycle)
      .then((res) => {
        // eventID identique au eventId envoyé côté serveur (Conversions API) → déduplication Meta.
        trackPixelEvent(
          'InitiateCheckout',
          { value: amount, currency, content_name: plan.name },
          `checkout_${res.paymentId}`,
        );
        if (res.redirectUrl) {
          // Mémorise le paiement pour confirmer le Purchase au retour de Moneroo.
          sessionStorage.setItem(
            PENDING_PURCHASE_KEY,
            JSON.stringify({ paymentId: res.paymentId, planName: plan.name, amount }),
          );
          window.location.href = res.redirectUrl;
        } else {
          setAutoLaunch(false);
          setPayFor({ kind: 'plan', id: plan.id, label: plan.name, amount, cycle: initCycle });
        }
      })
      .catch(() => {
        setAutoLaunch(false);
        setPayFor({ kind: 'plan', id: plan.id, label: plan.name, amount, cycle: initCycle });
      });
  }, [params, plans, currency]);

  if (isLoading) return <PageLoader />;
  if (autoLaunch)
    return (
      <div className="grid min-h-[60vh] place-items-center text-center">
        <div>
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
          <p className="mt-3 text-sm text-content-muted">
            {tr('ui.SubscriptionPage.redirectionVersLePaiementSecurise')}
          </p>
        </div>
      </div>
    );

  const now = Date.now();
  const end = sub ? new Date(sub.currentPeriodEnd).getTime() : 0;
  const start = sub ? new Date(sub.currentPeriodStart).getTime() : 0;
  const expired = !!sub && end <= now;
  const needsActivation = !!sub && (sub.status !== 'ACTIVE' || expired);
  const daysLeft = sub ? Math.max(0, Math.ceil((end - now) / 86_400_000)) : 0;
  const periodDays = Math.max(1, Math.round((end - start) / 86_400_000));
  const remainingPct = expired ? 0 : Math.min(100, Math.max(3, Math.round((daysLeft / periodDays) * 100)));
  const soon = !needsActivation && daysLeft <= 15;
  const priceCode = payPlan?.code ?? sub?.plan.code ?? 'STARTER';
  const features = payPlan?.features ?? [];
  // Abonnement déjà payé une fois puis expiré → « Réactivez » ; jamais payé → « Activez ».
  const reactivation = needsActivation && expired && sub?.status !== 'TRIALING';

  const payTitle = needsActivation
    ? reactivation
      ? tr('ui.SubscriptionPage.reactivezVotreEspace')
      : tr('ui.SubscriptionPage.activezVotreAbonnement')
    : tr('ui.SubscriptionPage.prolongezVotreAbonnement');
  const payText = needsActivation
    ? reactivation
      ? tr('ui.SubscriptionPage.reactiverDesc')
      : tr('ui.SubscriptionPage.activerDesc')
    : tr('ui.SubscriptionPage.vousNePerdezAucunJour', { currentPeriodEnd: sub ? formatDate(sub.currentPeriodEnd) : '' });

  return (
    <div>
      <PageHeader title={tr('ui.SubscriptionPage.abonnement')} subtitle={tr('ui.SubscriptionPage.votreOffreVotreConsommationEt')} />

      {returnState && (
        <div
          role="status"
          className={clsx(
            'mb-6 flex items-start gap-3 rounded-xl p-4 text-sm font-medium',
            returnState === 'success' && 'bg-success/10 text-success',
            returnState === 'failed' && 'bg-danger/10 text-danger',
            (returnState === 'checking' || returnState === 'unknown') && 'bg-surface-2 text-content',
          )}
        >
          {returnState === 'checking' && <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-primary" />}
          {returnState === 'success' && <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />}
          {returnState === 'failed' && <XCircle className="mt-0.5 h-5 w-5 shrink-0" />}
          {returnState === 'unknown' && <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-warning" />}
          <span className="flex-1">
            {returnState === 'checking' && tr('ui.SubscriptionPage.retourVerification')}
            {returnState === 'success' && tr('ui.SubscriptionPage.retourSucces')}
            {returnState === 'failed' && tr('ui.SubscriptionPage.retourEchec')}
            {returnState === 'unknown' && tr('ui.SubscriptionPage.retourInconnu')}
          </span>
          {returnState !== 'checking' && (
            <button type="button" className="shrink-0 text-xs underline" onClick={() => setReturnState(null)}>
              {tr('ui.SubscriptionPage.retourFermer')}
            </button>
          )}
        </div>
      )}

      {sub && (
        <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-5">
          {/* Carte de l'offre : nom, statut, prix unique. */}
          <div
            className="card card-sticker relative overflow-hidden bg-hero p-6 lg:col-span-3"
            style={{ ['--sticker' as string]: '#7c3aed' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand text-white shadow-card">
                  <Crown className="h-6 w-6" />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-content-muted">
                    {tr('ui.SubscriptionPage.monAbonnement')}
                  </p>
                  <h3 className="font-arcade text-2xl leading-tight text-content">{payPlan?.name ?? sub.plan.name}</h3>
                </div>
              </div>
              <Badge tone={STATUS[sub.status]?.tone ?? 'neutral'}>{STATUS[sub.status]?.label ?? sub.status}</Badge>
            </div>

            <div className="mt-5 flex flex-wrap items-end gap-x-3 gap-y-1">
              <p className="font-arcade text-4xl leading-none text-content sm:text-5xl">
                {formatCurrency(planPrice(priceCode, currency))}
              </p>
              <p className="pb-1 text-sm font-medium text-content-muted">{tr('units.perMonth')}</p>
            </div>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">
              <Sparkles className="h-3.5 w-3.5" /> {tr('ui.SubscriptionPage.prixUniqueToutInclus')}
            </p>
          </div>

          {/* Carte de la période : échéance, jours restants, prolongation. */}
          <div className="card flex flex-col p-6 lg:col-span-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-content-muted">
              <CalendarClock className="h-4 w-4 text-primary" /> {tr('ui.SubscriptionPage.periodeEnCours')}
            </div>
            <p className="mt-3 font-display text-lg font-bold text-content">
              {sub.status === 'TRIALING' && !expired
                ? tr('ui.SubscriptionPage.activezVotreAbonnementPourAcceder')
                : expired
                  ? tr('ui.SubscriptionPage.expireDepuis', { date: formatDate(sub.currentPeriodEnd) })
                  : tr('ui.SubscriptionPage.valableJusquAu', { date: formatDate(sub.currentPeriodEnd) })}
            </p>
            {!expired && sub.status === 'ACTIVE' && (
              <>
                <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className={clsx('h-full rounded-full', soon ? 'bg-warning' : 'bg-brand')}
                    style={{ width: `${remainingPct}%` }}
                  />
                </div>
                <p className={clsx('mt-2 text-xs font-semibold', soon ? 'text-warning' : 'text-content-muted')}>
                  {daysLeft <= 1 ? tr('ui.SubscriptionPage.dernierJour') : tr('ui.SubscriptionPage.daysleftJoursRestants', { daysLeft })}
                </p>
              </>
            )}
            {canManage && payPlan && (
              <div className="mt-auto pt-5">
                <Button
                  variant={needsActivation || soon ? undefined : 'outline'}
                  className="w-full"
                  onClick={() => payRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                >
                  {needsActivation ? payTitle : tr('ui.SubscriptionPage.prolongerMonAbonnement')}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Utilisation : tout est illimité, on affiche simplement les volumes. */}
      {sub && (
        <div className="mb-6">
          <h3 className="mb-3 font-display text-lg font-bold text-content">{tr('ui.SubscriptionPage.votreUtilisation')}</h3>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={Users} label={tr('ui.SubscriptionPage.utilisateurs')} value={sub.usage.users} hint={limitHint(sub.plan.maxUsers)} tone="primary" />
            <StatCard icon={Store} label={tr('ui.SubscriptionPage.magasins')} value={sub.usage.branches} hint={limitHint(sub.plan.maxBranches)} tone="pink" />
            <StatCard icon={HeartPulse} label="Patients" value={sub.usage.patients} hint={limitHint(sub.plan.maxPatients)} tone="accent" />
            <StatCard icon={Receipt} label={tr('ui.SubscriptionPage.ventes')} value={sub.usage.sales} hint={limitHint(sub.plan.maxSales)} tone="success" />
          </div>
        </div>
      )}

      {/* Paiement : durée au choix, puis un seul bouton. */}
      {canManage && payPlan && (
        <div ref={payRef} className={clsx('card mb-6 p-6', needsActivation && 'border-2 border-primary shadow-glow')}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl">
              <h3 className="font-display text-xl font-bold text-content">{payTitle}</h3>
              <p className="mt-1 text-sm text-content-muted">{payText}</p>
            </div>
            <PaymentMethodLogos />
          </div>
          <p className="mb-3 mt-5 text-sm font-semibold text-content">{tr('ui.SubscriptionPage.choisissezLaDuree')}</p>
          <DurationPicker planCode={payPlan.code} currency={currency} cycle={cycle} onChange={setCycle} />
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-xs text-content-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              {tr('ui.SubscriptionPage.paiementSecuriseInfo')}
            </p>
            <Button className="h-12 w-full px-6 text-base sm:w-auto" onClick={() => openPayment(cycle)}>
              {tr('ui.SubscriptionPage.payerMontant', { amount: formatCurrency(planPriceForCycle(payPlan.code, currency, cycle)) })}
            </Button>
          </div>
        </div>
      )}

      {/* Tout est inclus. */}
      {features.length > 0 && (
        <div className="card mb-6 p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-success/15 text-success">
              <BadgeCheck className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-lg font-bold text-content">{tr('ui.SubscriptionPage.toutEstInclus')}</h3>
              <p className="text-sm text-content-muted">{tr('ui.SubscriptionPage.toutEstInclusDesc')}</p>
            </div>
          </div>
          <ul className="mt-5 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm font-medium text-content">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-white">
                  <Check className="h-3 w-3" />
                </span>
                {trFr(f)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {invoices && invoices.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b px-5 py-4">
            <FileText className="h-5 w-5 text-primary" />
            <h3 className="font-display font-bold text-content">{tr('ui.SubscriptionPage.factures')}</h3>
          </div>
          {/* Téléphone : une ligne compacte par facture. */}
          <ul className="divide-y sm:hidden">
            {invoices.map((inv) => {
              const st = invoiceStatus(inv.status);
              return (
                <li key={inv.id} className="flex items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-content">{formatCurrency(Number(inv.amount), inv.currency)}</p>
                    <p className="truncate text-xs text-content-muted">
                      {inv.number} · {formatDate(inv.periodStart)} → {formatDate(inv.periodEnd)}
                    </p>
                  </div>
                  {canManage && PAYABLE.has(inv.status) ? (
                    <Button
                      onClick={() => setPayFor({ kind: 'invoice', id: inv.id, label: inv.number, amount: Number(inv.amount), currency: inv.currency, cycle: 'MONTHLY' })}
                      className="h-8 shrink-0 px-3 text-xs"
                    >
                      {tr('ui.SubscriptionPage.payer')}
                    </Button>
                  ) : (
                    <Badge tone={st.tone}>{st.label}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-content-faint">
                  <th className="table-cell font-semibold">N°</th>
                  <th className="table-cell font-semibold">{tr('ui.SubscriptionPage.periode')}</th>
                  <th className="table-cell text-right font-semibold">{tr('ui.SubscriptionPage.montant')}</th>
                  <th className="table-cell font-semibold">{tr('ui.SubscriptionPage.statut')}</th>
                  <th className="table-cell text-right font-semibold">{tr('ui.SubscriptionPage.action')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const st = invoiceStatus(inv.status);
                  return (
                    <tr key={inv.id} className="border-b last:border-0 hover:bg-surface-2/50">
                      <td className="table-cell font-medium text-content">{inv.number}</td>
                      <td className="table-cell text-content-muted">
                        {formatDate(inv.periodStart)} → {formatDate(inv.periodEnd)}
                      </td>
                      <td className="table-cell text-right font-semibold text-content">{formatCurrency(Number(inv.amount), inv.currency)}</td>
                      <td className="table-cell">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="table-cell text-right">
                        {canManage && PAYABLE.has(inv.status) && (
                          <Button
                            onClick={() => setPayFor({ kind: 'invoice', id: inv.id, label: inv.number, amount: Number(inv.amount), currency: inv.currency, cycle: 'MONTHLY' })}
                            className="h-8 px-3 text-xs"
                          >
                            {tr('ui.SubscriptionPage.payer')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {payFor && (
        <BillingPaymentModal
          target={payFor}
          onClose={() => setPayFor(null)}
          onPaid={() => {
            qc.invalidateQueries({ queryKey: ['subscription'] });
            qc.invalidateQueries({ queryKey: ['invoices'] });
            setSuspended(false);
            setPayFor(null);
          }}
        />
      )}
    </div>
  );
}

/** Sous-titre d'une carte d'utilisation : « Illimité » ou « sur N ». */
function limitHint(max: number | null): string {
  return max == null ? tr('ui.SubscriptionPage.illimite') : tr('ui.SubscriptionPage.surMax', { max });
}

function BillingPaymentModal({
  target,
  onClose,
  onPaid,
}: {
  /** `currency` : devise de la facture ; absente = devise de l'établissement (prix d'offre). */
  /** `xof` : montant réellement facturé en FCFA (abonnement toujours facturé en FCFA). */
  target: { kind: 'plan' | 'invoice'; id: string; label: string; amount: number; currency?: string; xof?: number; cycle: BillingCycle };
  onClose: () => void;
  onPaid: () => void;
}) {
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [phase, setPhase] = useState<'choose' | 'pending' | 'done' | 'manual' | 'redirect'>('choose');
  // Lien de la page de paiement : affiché en bouton si la redirection
  // automatique ne part pas (navigateur intégré, appli installée…).
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [isSimulation, setIsSimulation] = useState(false);
  const purchaseTracked = useRef(false);

  // Moyens réellement disponibles (passerelle en ligne, règlement direct).
  const { data: payInfo } = useQuery({ queryKey: ['pay-info'], queryFn: getPayInfo });

  // Règlement direct (Mobile Money ou virement bancaire) : crée la facture et
  // le paiement en attente ; le fondateur confirme ensuite depuis la console
  // (onglet « À confirmer »).
  const [manualChannel, setManualChannel] = useState<ManualPaymentChannel | null>(null);
  const [manualResult, setManualResult] = useState<ManualSubscribeResult | null>(null);
  const tenantName = useAuthStore((s) => s.user?.tenantName ?? null);
  // Hors zone FCFA (Europe) : Moneroo n'encaisse pas, seul le virement est proposé.
  const outsideCfa = !['XOF', 'XAF'].includes(getActiveCurrency());
  const manualMut = useMutation({
    mutationFn: (channel: ManualPaymentChannel) => subscribeManual(target.id, target.cycle, channel),
    onSuccess: (res, channel) => {
      setManualResult(res);
      setManualChannel(channel);
      setPhase('manual');
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  const payMut = useMutation({
    mutationFn: (method: PaymentMethod) =>
      target.kind === 'plan' ? subscribe(target.id, method, undefined, target.cycle) : payInvoice(target.id, method),
    onSuccess: (res) => {
      setPaymentId(res.paymentId);
      // eventID identique au eventId envoyé côté serveur (Conversions API) → déduplication Meta.
      trackPixelEvent(
        'InitiateCheckout',
        { value: target.amount, currency: 'XOF', content_name: target.label },
        `checkout_${res.paymentId}`,
      );
      setIsSimulation(res.simulation);
      // Redirection vers le checkout hébergé (Moneroo/PayTech). `window.open`
      // depuis ce callback (après un aller-retour réseau, donc hors du geste de
      // clic d'origine) est bloqué silencieusement par la plupart des
      // navigateurs mobiles — aucune erreur, littéralement rien ne se passe à
      // l'écran. On redirige donc l'onglet courant, comme le fait déjà le
      // lancement automatique depuis l'inscription (?plan=) plus haut, et on
      // mémorise le paiement pour reprendre sa confirmation au retour.
      if (res.redirectUrl) {
        sessionStorage.setItem(
          PENDING_PURCHASE_KEY,
          JSON.stringify({ paymentId: res.paymentId, planName: target.label, amount: target.amount }),
        );
        setCheckoutUrl(res.redirectUrl);
        setPhase('redirect');
        window.location.href = res.redirectUrl;
        return;
      }
      setPhase(res.status === 'SUCCESS' ? 'done' : 'pending');
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  useEffect(() => {
    if (phase !== 'pending' || !paymentId) return;
    const iv = setInterval(async () => {
      const s = await billingPaymentStatus(paymentId);
      if (s.status === 'SUCCESS') {
        setPhase('done');
        clearInterval(iv);
      } else if (s.status === 'FAILED') {
        setError(tr('ui.SubscriptionPage.paiementEchoue'));
        setPhase('choose');
        clearInterval(iv);
      }
    }, 2500);
    return () => clearInterval(iv);
  }, [phase, paymentId]);

  useEffect(() => {
    if (phase !== 'done' || purchaseTracked.current || !paymentId) return;
    purchaseTracked.current = true;
    // eventID identique au eventId envoyé côté serveur (Conversions API) → déduplication Meta.
    trackPixelEvent(
      'Purchase',
      { value: target.amount, currency: 'XOF', content_name: target.label },
      `purchase_${paymentId}`,
    );
  }, [phase, target, paymentId]);

  return (
    <Modal open onClose={onClose} title={tr('ui.SubscriptionPage.paiementLabel', { label: target.label })} size="sm">
      <div className="mb-4 flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-2.5">
        <span className="text-sm text-content-muted">
          {tr('ui.SubscriptionPage.montantARegler')}{target.kind === 'plan' ? tr('ui.SubscriptionPage.valueMois', { value: BILLING_CYCLE_MONTHS[target.cycle] }) : ''}
        </span>
        <span className="font-display text-lg font-bold text-content">{formatCurrency(target.amount, target.currency)}</span>
      </div>
      {/* Frais d'hébergement : seulement pour un paiement en ligne par la
          passerelle (Wave en direct et règlement manuel n'en ont pas). */}
      {!!payInfo?.gatewayFee && payInfo.gateway && phase === 'choose' && (
        <p className="-mt-2 mb-4 rounded-xl bg-surface-2 px-3.5 py-2 text-xs text-content-muted">
          {tr('ui.SubscriptionPage.hostingFeeNote', {
            fee: formatCurrency(payInfo.gatewayFee, 'XOF'),
            // Hors zone FCFA, le montant affiché est indicatif : le total
            // réellement payé à la passerelle est en francs CFA.
            total:
              outsideCfa && target.xof
                ? formatCurrency(target.xof + payInfo.gatewayFee, 'XOF')
                : formatCurrency(target.amount + payInfo.gatewayFee, target.currency),
          })}
          {payInfo.waveDirect && getActiveCurrency() === 'XOF' ? ` ${tr('ui.SubscriptionPage.hostingFeeWaveFree')}` : ''}
        </p>
      )}
      {/* Hors zone FCFA (Rwanda, Europe…) : réglé en francs CFA. */}
      {outsideCfa && (
        <p className="-mt-2 mb-4 text-xs text-content-muted">
          {tr('ui.SubscriptionPage.regleEnFrancsCfa')}
          {target.xof ? ` : ${formatCurrency(target.xof, 'XOF')}` : ''}
          {getActiveCurrency() === 'EUR' ? tr('ui.SubscriptionPage.n1655957FcfaParite') : ' ; le montant dans votre devise est indicatif.'}
        </p>
      )}
      {phase === 'choose' && (
        <>
          {/* Paiement en ligne : uniquement si une passerelle est configurée.
              Moneroo héberge lui-même le choix du moyen (Wave, Orange Money,
              carte…) sur sa page de checkout — un choix ici en plus était pure
              friction, sans le moindre effet sur le paiement réel. */}
          {/* Wave en direct (sans agrégateur) : bouton à part, frais réduits. */}
          {payInfo?.waveDirect && !outsideCfa && getActiveCurrency() === 'XOF' && (
            <Button
              className="mb-2 w-full"
              loading={payMut.isPending && payMut.variables === 'WAVE'}
              disabled={payMut.isPending || manualMut.isPending}
              onClick={() => payMut.mutate('WAVE')}
            >
              Payer avec Wave
            </Button>
          )}
          {/* Passerelle proposée à tous, y compris hors zone FCFA (Rwanda…) :
              le paiement part en francs CFA, la page GeniusPay montre les
              moyens qu'elle accepte. */}
          {payInfo?.gateway !== false && (
            <>
              {payInfo?.waveDirect && getActiveCurrency() === 'XOF' ? (
                <Button
                  variant="outline"
                  className="w-full"
                  loading={payMut.isPending && payMut.variables !== 'WAVE'}
                  disabled={payMut.isPending || manualMut.isPending}
                  onClick={() => payMut.mutate('ORANGE_MONEY')}
                >
                  Orange Money, MTN, Moov ou carte
                </Button>
              ) : (
                <Button
                  className="w-full"
                  loading={payMut.isPending}
                  disabled={payMut.isPending || manualMut.isPending}
                  onClick={() => payMut.mutate('WAVE')}
                >
                  {tr('ui.SubscriptionPage.sAbonnerMaintenant')}
                </Button>
              )}
              <div className="mt-3 border-t pt-3">
                {/* Pas de nom de passerelle : elle est choisie côté serveur
                    selon les clés configurées (KkiaPay, DexPay, Moneroo).
                    L'écrire en dur affichait une passerelle qui n'encaissait
                    plus. */}
                <p className="mb-2 text-center text-xs text-content-faint">
                  {tr('ui.SubscriptionPage.paiementSecuriseChoisissezVotreMoyen')}
                </p>
                <PaymentMethodLogos />
              </div>
            </>
          )}

          {/* Règlement direct sur le numéro de l'éditeur : toujours proposé si
              configuré, et seule option quand aucune passerelle n'est active. */}
          {target.kind === 'plan' && payInfo?.manual && !outsideCfa && (
            <div className={payInfo.gateway ? 'mt-4 border-t pt-3' : ''}>
              <p className="text-sm font-medium text-content">
                {payInfo.gateway ? tr('ui.SubscriptionPage.ouPayerDirectementParMobile') : tr('ui.SubscriptionPage.payerParMobileMoney')}
              </p>
              <div className="mt-2 rounded-xl bg-surface-2 p-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-content-muted">{tr('ui.SubscriptionPage.numero')}</span>
                  <span className="font-bold text-content">{payInfo.manual.number}</span>
                </div>
                {payInfo.manual.name && (
                  <div className="flex justify-between">
                    <span className="text-content-muted">{tr('ui.SubscriptionPage.nom')}</span>
                    <span className="font-semibold text-content">{payInfo.manual.name}</span>
                  </div>
                )}
                {payInfo.manual.network && (
                  <div className="flex justify-between">
                    <span className="text-content-muted">{tr('ui.SubscriptionPage.reseau')}</span>
                    <span className="text-content">{payInfo.manual.network}</span>
                  </div>
                )}
                <div className="mt-1 flex justify-between border-t pt-1">
                  <span className="text-content-muted">{tr('ui.SubscriptionPage.montant')}</span>
                  <span className="font-display font-bold text-content">
                    {formatCurrency(target.amount)}
                  </span>
                </div>
              </div>
              <Button
                className="mt-3 w-full"
                variant={payInfo.gateway ? 'outline' : undefined}
                loading={manualMut.isPending && manualMut.variables === 'MOBILE_MONEY'}
                disabled={manualMut.isPending}
                onClick={() => manualMut.mutate('MOBILE_MONEY')}
              >
                {tr('ui.SubscriptionPage.jAiPayeEnregistrerMa')}
              </Button>
              <p className="mt-1.5 text-xs text-content-faint">
                {tr('ui.SubscriptionPage.envoyezLeMontantAuNumero')}
              </p>
            </div>
          )}

          {/* Virement bancaire direct sur le compte de l'éditeur : même principe
              que le Mobile Money ci-dessus. */}
          {target.kind === 'plan' && payInfo?.bank && (
            <div className={payInfo.gateway || (!outsideCfa && payInfo.manual) ? 'mt-4 border-t pt-3' : ''}>
              <p className="text-sm font-medium text-content">
                {payInfo.gateway || (!outsideCfa && payInfo.manual) ? tr('ui.SubscriptionPage.ouPayerParVirementBancaire') : tr('ui.SubscriptionPage.payerParVirementBancaire')}
              </p>
              <div className="mt-2 rounded-xl bg-surface-2 p-3 text-sm">
                {payInfo.bank.bankName && (
                  <div className="flex justify-between">
                    <span className="text-content-muted">{tr('ui.SubscriptionPage.banque')}</span>
                    <span className="font-semibold text-content">{payInfo.bank.bankName}</span>
                  </div>
                )}
                {payInfo.bank.accountName && (
                  <div className="flex justify-between">
                    <span className="text-content-muted">{tr('ui.SubscriptionPage.titulaire')}</span>
                    <span className="font-semibold text-content">{payInfo.bank.accountName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-content-muted">{tr('ui.SubscriptionPage.compteIban')}</span>
                  <span className="font-bold text-content">{payInfo.bank.accountNumber}</span>
                </div>
                {payInfo.bank.swift && (
                  <div className="flex justify-between">
                    <span className="text-content-muted">{tr('ui.SubscriptionPage.swiftBic')}</span>
                    <span className="text-content">{payInfo.bank.swift}</span>
                  </div>
                )}
                <div className="mt-1 flex justify-between border-t pt-1">
                  <span className="text-content-muted">{tr('ui.SubscriptionPage.montant')}</span>
                  <span className="font-display font-bold text-content">
                    {target.xof ? formatCurrency(target.xof, 'XOF') : formatCurrency(target.amount, target.currency)}
                  </span>
                </div>
              </div>
              <Button
                className="mt-3 w-full"
                variant={payInfo.gateway || (!outsideCfa && payInfo.manual) ? 'outline' : undefined}
                loading={manualMut.isPending && manualMut.variables === 'BANK_TRANSFER'}
                disabled={manualMut.isPending}
                onClick={() => manualMut.mutate('BANK_TRANSFER')}
              >
                {tr('ui.SubscriptionPage.jAiPayeEnregistrerMa')}
              </Button>
              <p className="mt-1.5 text-xs text-content-faint">
                {tr('ui.SubscriptionPage.effectuezLeVirementSurLe')} {TEAM_WHATSAPP_DISPLAY}{tr('ui.SubscriptionPage.nousVerifionsLeVirementEt')}
              </p>
            </div>
          )}

          {/* Rien n'est disponible : on le dit clairement au lieu d'échouer. */}
          {payInfo && !payInfo.bank && !payInfo.gateway && (outsideCfa || !payInfo.manual) && (
            <p className="rounded-xl bg-[color:var(--warning)]/10 p-3 text-sm text-content">
              {tr('ui.SubscriptionPage.lePaiementEnLigneN')}
            </p>
          )}

          {error && <p className="mt-3 rounded-xl bg-danger/10 p-3 text-sm font-medium text-danger" role="alert">{error}</p>}
        </>
      )}

      {phase === 'manual' && (
        <div className="py-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
          <p className="mt-3 font-display text-lg font-bold text-content">{tr('ui.SubscriptionPage.demandeEnregistree')}</p>
          <p className="mt-1 text-sm text-content-muted">
            {manualChannel === 'BANK_TRANSFER'
              ? tr('ui.SubscriptionPage.envoyezMaintenantLaCaptureD', { TEAM_WHATSAPP_DISPLAY: TEAM_WHATSAPP_DISPLAY })
              : tr('ui.SubscriptionPage.desQueNousAuronsVerifie')}
          </p>
          {manualChannel === 'BANK_TRANSFER' && (
            <a
              href={transferReceiptLink({
                invoiceNumber: manualResult?.number,
                establishment: tenantName,
                amount: manualResult ? formatCurrency(manualResult.amount, manualResult.currency) : undefined,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="mx-auto mt-4 flex max-w-xs items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 font-semibold text-white hover:brightness-95"
            >
              <MessageCircle className="h-4 w-4" /> {tr('ui.SubscriptionPage.envoyerMonRecuSurWhatsapp')}
            </a>
          )}
          <Button className="mt-5" onClick={onClose}>
            {tr('ui.SubscriptionPage.fermer')}
          </Button>
        </div>
      )}

      {phase === 'redirect' && checkoutUrl && (
        <div className="py-6 text-center">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
          <p className="mt-3 text-sm text-content-muted">{tr('ui.SubscriptionPage.redirectionPaiement')}</p>
          <a
            href={checkoutUrl}
            className="mt-4 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-white"
          >
            {tr('ui.SubscriptionPage.ouvrirPagePaiement')}
          </a>
        </div>
      )}

      {phase === 'pending' && (
        <div className="py-6 text-center">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
          <p className="mt-3 text-sm text-content-muted">
            {tr('ui.SubscriptionPage.finalisezLePaiementDansL')}
          </p>
          {paymentId && isSimulation && (
            <Button variant="outline" className="mt-4" onClick={() => void simulateBillingPayment(paymentId)}>
              {tr('ui.SubscriptionPage.simulerLaConfirmation')}
            </Button>
          )}
        </div>
      )}

      {phase === 'done' && (
        <div className="py-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
          <p className="mt-3 font-display text-lg font-bold text-content">{tr('ui.SubscriptionPage.abonnementActive')}</p>
          <Button className="mt-5" onClick={onPaid}>{tr('ui.SubscriptionPage.continuer')}</Button>
        </div>
      )}
    </Modal>
  );
}
