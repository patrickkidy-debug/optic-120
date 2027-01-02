import { PaymentStatus, SaleStatus, SaleType, StockMovementType, isMadeToOrderCategory } from '@oculo/shared-types';
import { prisma } from '../../lib/prisma.js';
import { getOpticalSettings } from '../../lib/optical-settings.js';

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function startOfMonth(): Date {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Premier jour du mois précédent, à minuit. */
function startOfPrevMonth(): Date {
  const d = startOfMonth();
  d.setMonth(d.getMonth() - 1);
  return d;
}
/**
 * Même instant le mois précédent (le 15 à 14 h → le 15 du mois d'avant à 14 h),
 * borné au dernier jour du mois quand il est plus court (le 31 mars → le 28/29
 * février). Sert à comparer le mois en cours « à avancement égal ».
 */
function sameMomentPrevMonth(): Date {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1, now.getHours(), now.getMinutes(), now.getSeconds());
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(now.getDate(), lastDay));
  return d;
}

const PAID_LIKE = [SaleStatus.PAID, SaleStatus.PARTIALLY_PAID, SaleStatus.CONFIRMED];

/**
 * COMPTABILITÉ DE CAISSE : le chiffre d'affaires est rattaché au jour où
 * l'argent est RÉELLEMENT encaissé, pas au jour de la vente. Un client qui
 * règle son reliquat deux semaines plus tard fait monter le CA du jour de ce
 * second encaissement — et les journées déjà closes ne changent plus jamais
 * rétroactivement.
 *
 * La source de vérité est donc la table Payment (un Payment SUCCESS par
 * encaissement, horodaté), et NON Sale.paidAmount (qui est un cumul rattaché
 * à la date de la vente). La part prise en charge par une assurance fait
 * exception : elle est injectée dans Sale.paidAmount à la vente sans créer de
 * Payment, elle reste donc rattachée à la date de la vente.
 */
function paymentWhere(tenantId: string, branchId: string | undefined, from: Date, to?: Date) {
  return {
    tenantId,
    status: PaymentStatus.SUCCESS,
    createdAt: to ? { gte: from, lt: to } : { gte: from },
    sale: {
      type: SaleType.SALE,
      status: { in: PAID_LIKE },
      ...(branchId ? { branchId } : {}),
    },
  };
}

export async function getDashboard(tenantId: string, branchId?: string) {
  const branchFilter = branchId ? { branchId } : {};
  const saleBase = { tenantId, type: SaleType.SALE, ...branchFilter };

  const [
    todayAgg,
    monthAgg,
    todayPaidAgg,
    monthPaidAgg,
    todayCount,
    customersCount,
    lowStockItems,
    recentSales,
    weekSales,
    paymentGroups,
    monthCount,
    newCustomersMonth,
    topProductGroups,
    prevWeekAgg,
    activeCustomersRaw,
    activeCustomersPrevRaw,
    todayExpensesAgg,
    prevMonthPaidAgg,
    prevMonthInsAgg,
    opticalSettings,
    monthExpensesAgg,
    prevMonthExpensesAgg,
  ] = await Promise.all([
    // Part assurance : acquise a la vente (aucun Payment n'est cree pour elle).
    prisma.sale.aggregate({
      where: { ...saleBase, status: { in: PAID_LIKE }, createdAt: { gte: startOfToday() } },
      _sum: { insuranceAmount: true },
    }),
    prisma.sale.aggregate({
      where: { ...saleBase, status: { in: PAID_LIKE }, createdAt: { gte: startOfMonth() } },
      _sum: { insuranceAmount: true },
    }),
    // Encaisse reel du jour / du mois, date au jour ou l'argent est rentre.
    prisma.payment.aggregate({
      where: paymentWhere(tenantId, branchId, startOfToday()),
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: paymentWhere(tenantId, branchId, startOfMonth()),
      _sum: { amount: true },
    }),
    prisma.sale.count({ where: { ...saleBase, status: { in: PAID_LIKE }, createdAt: { gte: startOfToday() } } }),
    prisma.customer.count({ where: { tenantId } }),
    prisma.stockItem.findMany({
      where: { tenantId, ...branchFilter },
      select: { quantity: true, minAlert: true, product: { select: { category: true, trackStock: true } } },
    }),
    prisma.sale.findMany({
      where: { tenantId, ...branchFilter },
      orderBy: { createdAt: 'desc' },
      take: 8,
      include: { customer: true, branch: true },
    }),
    prisma.payment.findMany({
      where: paymentWhere(tenantId, branchId, new Date(Date.now() - 6 * 24 * 3600 * 1000)),
      select: { createdAt: true, amount: true },
    }),
    prisma.payment.groupBy({
      by: ['method'],
      where: { tenantId, status: 'SUCCESS', createdAt: { gte: startOfMonth() } },
      _sum: { amount: true },
    }),
    // Nombre de ventes du mois (pour le panier moyen).
    prisma.sale.count({ where: { ...saleBase, status: { in: PAID_LIKE }, createdAt: { gte: startOfMonth() } } }),
    // Nouveaux clients ce mois.
    prisma.customer.count({ where: { tenantId, createdAt: { gte: startOfMonth() } } }),
    // Top 5 produits du mois (par chiffre d'affaires).
    prisma.saleItem.groupBy({
      by: ['productId'],
      where: {
        sale: { ...saleBase, status: { in: PAID_LIKE }, createdAt: { gte: startOfMonth() } },
      },
      _sum: { lineTotal: true, quantity: true },
      orderBy: { _sum: { lineTotal: 'desc' } },
      take: 5,
    }),
    // CA de la semaine précédente (pour la tendance 7 jours).
    prisma.payment.aggregate({
      where: paymentWhere(
        tenantId,
        branchId,
        new Date(Date.now() - 13 * 24 * 3600 * 1000),
        new Date(Date.now() - 6 * 24 * 3600 * 1000),
      ),
      _sum: { amount: true },
    }),
    // Clients actifs : au moins un achat sur les 30 derniers jours (et les 30
    // précédents, pour calculer une évolution).
    prisma.sale.findMany({
      where: {
        ...saleBase,
        status: { in: PAID_LIKE },
        customerId: { not: null },
        createdAt: { gte: new Date(Date.now() - 30 * 24 * 3600 * 1000) },
      },
      distinct: ['customerId'],
      select: { customerId: true },
    }),
    prisma.sale.findMany({
      where: {
        ...saleBase,
        status: { in: PAID_LIKE },
        customerId: { not: null },
        createdAt: {
          gte: new Date(Date.now() - 60 * 24 * 3600 * 1000),
          lt: new Date(Date.now() - 30 * 24 * 3600 * 1000),
        },
      },
      distinct: ['customerId'],
      select: { customerId: true },
    }),
    // Les dépenses du jour réduisent le résultat réellement réalisé aujourd'hui.
    prisma.expense.aggregate({
      where: { tenantId, ...branchFilter, date: { gte: startOfToday() }, cancelledAt: null },
      _sum: { amount: true },
    }),
    // Mois précédent À AVANCEMENT ÉGAL (du 1er au même jour/heure) : la seule
    // comparaison honnête en cours de mois — un mois entier écraserait toujours
    // un mois entamé. Même formule de CA : encaissé réel + part assurance.
    prisma.payment.aggregate({
      where: paymentWhere(tenantId, branchId, startOfPrevMonth(), sameMomentPrevMonth()),
      _sum: { amount: true },
    }),
    prisma.sale.aggregate({
      where: {
        ...saleBase,
        status: { in: PAID_LIKE },
        createdAt: { gte: startOfPrevMonth(), lt: sameMomentPrevMonth() },
      },
      _sum: { insuranceAmount: true },
    }),
    // Objectif mensuel de CA fixé dans les réglages du cabinet (0 = masqué).
    getOpticalSettings(tenantId),
    // Dépenses du mois (et du mois précédent au même avancement) : déduites
    // du CA du mois affiché.
    prisma.expense.aggregate({
      where: { tenantId, ...branchFilter, date: { gte: startOfMonth() }, cancelledAt: null },
      _sum: { amount: true },
    }),
    prisma.expense.aggregate({
      where: { tenantId, ...branchFilter, date: { gte: startOfPrevMonth(), lt: sameMomentPrevMonth() }, cancelledAt: null },
      _sum: { amount: true },
    }),
  ]);

  // Série des 7 derniers jours (CA encaissé + nombre de ventes, pour le mini
  // graphique et le panier moyen quotidien côté client).
  const days: { date: string; revenue: number; sales: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push({ date: d.toISOString().slice(0, 10), revenue: 0, sales: 0 });
  }
  const indexByDate = new Map(days.map((d, idx) => [d.date, idx]));
  for (const p of weekSales) {
    const key = p.createdAt.toISOString().slice(0, 10);
    const idx = indexByDate.get(key);
    if (idx !== undefined) {
      days[idx].revenue += Number(p.amount);
      days[idx].sales += 1;
    }
  }

  const activeCustomers = activeCustomersRaw.length;
  const activeCustomersPrev = activeCustomersPrevRaw.length;

  const weekRevenue = days.reduce((sum, d) => sum + d.revenue, 0);
  const prevWeekRevenue = Number(prevWeekAgg._sum.amount ?? 0);
  // CA = encaisse reel (date au jour du paiement) + part assurance (acquise a la vente).
  const todayCollectedValue = Number(todayPaidAgg._sum.amount ?? 0);
  const monthCollectedValue = Number(monthPaidAgg._sum.amount ?? 0);
  const monthRevenueValue = monthCollectedValue + Number(monthAgg._sum.insuranceAmount ?? 0);
  const avgBasket = monthCount > 0 ? Math.round(monthRevenueValue / monthCount) : 0;

  const topProductNames = topProductGroups.length
    ? await prisma.product.findMany({
        where: { tenantId, id: { in: topProductGroups.map((g) => g.productId) } },
        select: { id: true, name: true },
      })
    : [];
  const topProducts = topProductGroups.map((g) => ({
    name: topProductNames.find((p) => p.id === g.productId)?.name ?? '—',
    revenue: Number(g._sum.lineTotal ?? 0),
    quantity: Number(g._sum.quantity ?? 0),
  }));

  // Répartition du CA : part prise en charge par les assurances (rattachée à
  // la date de la vente) vs encaissé auprès des clients (daté au paiement).
  const todayInsurance = Number(todayAgg._sum.insuranceAmount ?? 0);
  const monthInsurance = Number(monthAgg._sum.insuranceAmount ?? 0);
  const todayExpenses = Number(todayExpensesAgg._sum.amount ?? 0);
  const monthExpenses = Number(monthExpensesAgg._sum.amount ?? 0);
  const prevMonthExpenses = Number(prevMonthExpensesAgg._sum.amount ?? 0);

  return {
    // CA du jour : encaissements + part assurance (les dépenses sont déduites
    // du mois, pas du jour : un jour de grosse dépense n'affiche plus un CA négatif).
    todayRevenue: todayCollectedValue + todayInsurance,
    todayExpenses,
    // CA net du mois : CA - dépenses du mois, jamais sous zéro.
    monthRevenue: Math.max(0, monthRevenueValue - monthExpenses),
    monthRevenueGross: monthRevenueValue,
    monthExpenses,
    todayInsurance,
    monthInsurance,
    todayCollected: todayCollectedValue,
    monthCollected: monthCollectedValue,
    todaySalesCount: todayCount,
    customersCount,
    // Verres (fabriqués sur commande) exclus des alertes de stock bas.
    lowStockCount: lowStockItems.filter(
      (i) => !isMadeToOrderCategory(i.product.category) && i.product.trackStock && i.quantity <= i.minAlert,
    ).length,
    recentSales: recentSales.map((s) => ({
      id: s.id,
      number: s.number,
      total: Number(s.totalAmount),
      paid: Number(s.paidAmount),
      status: s.status,
      type: s.type,
      customer: s.customer ? `${s.customer.firstName} ${s.customer.lastName}` : null,
      branch: s.branch.name,
      createdAt: s.createdAt,
    })),
    revenueByDay: days,
    paymentBreakdown: paymentGroups.map((g) => ({
      method: g.method,
      total: Number(g._sum.amount ?? 0),
    })),
    monthSalesCount: monthCount,
    avgBasket,
    newCustomersMonth,
    weekRevenue,
    prevWeekRevenue,
    topProducts,
    activeCustomers,
    activeCustomersPrev,
    // Mois précédent au même avancement (même formule que monthRevenue).
    prevMonthToDateRevenue: Math.max(
      0,
      Number(prevMonthPaidAgg._sum.amount ?? 0) + Number(prevMonthInsAgg._sum.insuranceAmount ?? 0) - prevMonthExpenses,
    ),
    monthlyTarget: opticalSettings.monthlyRevenueTarget,
  };
}

/** Clé « AAAA-MM » d'un mois (heure du serveur, comme startOfMonth). */
export function monthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Objectif du mois : mois par mois s'il est fixé, sinon l'objectif par défaut. */
function targetFor(settings: { monthlyTargets?: Record<string, number>; monthlyRevenueTarget?: number }, key: string): number {
  const own = settings.monthlyTargets?.[key];
  return typeof own === 'number' ? own : (settings.monthlyRevenueTarget ?? 0);
}

/** Jour d'ouverture : lundi–vendredi = 1, samedi = ½, dimanche = fermé. */
function openingWeight(d: Date): number {
  const w = d.getDay();
  return w === 0 ? 0 : w === 6 ? 0.5 : 1;
}

export type ForecastMethod = 'weekday' | 'simple' | 'none';

/**
 * Prévision de l'encaissé jusqu'à la fin du mois (argent réellement rentré,
 * même définition que l'objectif).
 * - « weekday » dès qu'il y a assez d'historique (≥ 28 jours depuis le premier
 *   encaissement et ≥ 12 jours avec encaissement) : moyenne par jour de la
 *   semaine sur les 8 dernières semaines, ajustée de la tendance récente
 *   (14 derniers jours vs la période, bornée entre −20 % et +25 %).
 * - « simple » sinon : moyenne des jours d'ouverture déjà terminés du mois.
 * - « none » : aucun jour d'ouverture terminé avec encaissement ce mois-ci.
 */
export function cashForecast(
  history: Map<string, number>,
  monthStart: Date,
  byDay: number[],
  target: number,
) {
  const now = new Date();
  const y = monthStart.getFullYear();
  const m = monthStart.getMonth();
  const days = byDay.length;
  const todayIdx = now.getDate() - 1;
  const todayCash = byDay[todayIdx] ?? 0;
  const achieved = byDay.reduce((a, b) => a + b, 0);
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

  // Historique jour par jour jusqu'à hier (90 jours).
  const hist: { d: Date; v: number }[] = [];
  for (let i = 90; i >= 1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    hist.push({ d, v: history.get(key(d)) ?? 0 });
  }
  const firstActive = hist.findIndex((h) => h.v > 0);
  const windowStart = firstActive < 0 ? hist.length : Math.max(firstActive, hist.length - 56);
  const win = hist.slice(windowStart);
  const activeDays = win.filter((h) => h.v > 0).length;

  let method: ForecastMethod = 'none';
  let expectFor: (d: Date) => number = () => 0;
  let bestWeekday: { weekday: number; avg: number } | null = null;

  if (win.length >= 28 && activeDays >= 12) {
    method = 'weekday';
    const sum = Array(7).fill(0);
    const cnt = Array(7).fill(0);
    for (const h of win) {
      sum[h.d.getDay()] += h.v;
      cnt[h.d.getDay()] += 1;
    }
    const wdAvg = sum.map((s, i) => (cnt[i] ? s / cnt[i] : 0));
    const mean = win.reduce((a, h) => a + h.v, 0) / win.length;
    const recent = win.slice(-14);
    const recentMean = recent.reduce((a, h) => a + h.v, 0) / (recent.length || 1);
    const trend = mean > 0 ? Math.min(1.25, Math.max(0.8, recentMean / mean)) : 1;
    expectFor = (d) => wdAvg[d.getDay()] * trend;
    let bi = 1;
    for (let i = 0; i < 7; i++) if (wdAvg[i] > wdAvg[bi]) bi = i;
    if (wdAvg[bi] > 0) bestWeekday = { weekday: bi, avg: Math.round(wdAvg[bi]) };
  } else {
    let w = 0;
    for (let i = 0; i < todayIdx; i++) w += openingWeight(new Date(y, m, i + 1));
    // Jours terminés sans aucun encaissement (ex. 1er janvier férié) : pas de
    // prévision plutôt qu'une projection à zéro décourageante.
    if (w > 0 && achieved - todayCash > 0) {
      method = 'simple';
      const avg = (achieved - todayCash) / w;
      expectFor = (d) => avg * openingWeight(d);
    }
  }

  if (method === 'none') {
    return { method, projection: null, expected: [] as number[], next7: [], bestWeekday };
  }

  // Attendu du jour jusqu'à la fin du mois (aujourd'hui : au moins ce qui est déjà rentré).
  const expected: number[] = [];
  for (let i = todayIdx; i < days; i++) {
    const e = expectFor(new Date(y, m, i + 1));
    expected.push(Math.round(i === todayIdx ? Math.max(todayCash, e) : e));
  }
  const projection = achieved - todayCash + expected.reduce((a, b) => a + b, 0);

  // 7 prochains jours du mois : attendu, et part de l'objectif restant à faire
  // répartie selon le profil des jours (un samedi pèse moins qu'un mardi).
  const raw = expected.map((_, k) => expectFor(new Date(y, m, todayIdx + k + 1)));
  const weights = raw.some((v) => v > 0)
    ? raw
    : expected.map((_, k) => openingWeight(new Date(y, m, todayIdx + k + 1)));
  const totalW = weights.reduce((a, b) => a + b, 0);
  const base = Math.max(0, target - (achieved - todayCash));
  const next7 = expected.slice(0, 7).map((e, k) => ({
    date: monthKey(monthStart) + '-' + String(todayIdx + k + 1).padStart(2, '0'),
    expected: e,
    needed: totalW > 0 ? Math.round((base * weights[k]) / totalW) : 0,
  }));

  return { method, projection: Math.round(projection), expected, next7, bestWeekday };
}

/**
 * Objectif du mois, tous magasins confondus : CA BRUT encaissé (paiements du
 * mois + part assurance des ventes du mois, avant dépenses), détaillé jour par
 * jour pour la courbe, avec l'objectif du mois suivant et le bilan du mois
 * précédent. Même définition du CA que monthRevenueGross.
 */
export async function getMonthTarget(tenantId: string) {
  const settings = await getOpticalSettings(tenantId);
  const monthStart = startOfMonth();
  const prevStart = startOfPrevMonth();
  const next = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);
  const key = monthKey(monthStart);
  const prevKey = monthKey(prevStart);
  const nextKey = monthKey(next);
  const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const saleBase = { tenantId, type: SaleType.SALE, status: { in: PAID_LIKE } };

  // 90 jours d'historique (prévision) couvrant aussi le mois en cours.
  const histStart = new Date();
  histStart.setHours(0, 0, 0, 0);
  histStart.setDate(histStart.getDate() - 90);
  const from = histStart < monthStart ? histStart : monthStart;

  const [payments, insured, prevPaid, prevIns] = await Promise.all([
    prisma.payment.findMany({
      where: paymentWhere(tenantId, undefined, from),
      select: { amount: true, createdAt: true },
    }),
    prisma.sale.findMany({
      where: { ...saleBase, createdAt: { gte: from }, insuranceAmount: { gt: 0 } },
      select: { insuranceAmount: true, createdAt: true },
    }),
    prisma.payment.aggregate({ where: paymentWhere(tenantId, undefined, prevStart, monthStart), _sum: { amount: true } }),
    prisma.sale.aggregate({
      where: { ...saleBase, createdAt: { gte: prevStart, lt: monthStart } },
      _sum: { insuranceAmount: true },
    }),
  ]);

  const byDay = Array.from({ length: daysInMonth }, () => 0);
  const history = new Map<string, number>();
  const add = (at: Date, v: number) => {
    const k = `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
    history.set(k, (history.get(k) ?? 0) + v);
    if (at >= monthStart && at < next) byDay[at.getDate() - 1] += v;
  };
  for (const p of payments) add(p.createdAt, Number(p.amount));
  for (const s of insured) add(s.createdAt, Number(s.insuranceAmount ?? 0));
  const achieved = byDay.reduce((a, b) => a + b, 0);
  const today = byDay[new Date().getDate() - 1] ?? 0;
  const prevTarget = targetFor(settings, prevKey);
  const target = targetFor(settings, key);

  return {
    month: key,
    target,
    achieved,
    today,
    byDay,
    forecast: cashForecast(history, monthStart, byDay, target),
    nextMonth: nextKey,
    nextTarget: targetFor(settings, nextKey),
    previous: {
      month: prevKey,
      target: prevTarget,
      achieved: Number(prevPaid._sum.amount ?? 0) + Number(prevIns._sum.insuranceAmount ?? 0),
    },
  };
}

export type DashboardRange = '7d' | '30d' | '3m' | '12m';
type Granularity = 'day' | 'week' | 'month';

function granularityForRange(range: DashboardRange): Granularity {
  if (range === '7d' || range === '30d') return 'day';
  if (range === '3m') return 'week';
  return 'month';
}
function rangeStart(range: DashboardRange): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (range === '7d') d.setDate(d.getDate() - 6);
  else if (range === '30d') d.setDate(d.getDate() - 29);
  else if (range === '3m') d.setDate(d.getDate() - 7 * 12);
  else d.setMonth(d.getMonth() - 11);
  return d;
}
function bucketKey(date: Date, granularity: Granularity): string {
  if (granularity === 'day') return date.toISOString().slice(0, 10);
  if (granularity === 'week') {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    const dayIdx = (d.getDay() + 6) % 7; // 0 = lundi
    d.setDate(d.getDate() - dayIdx);
    return d.toISOString().slice(0, 10);
  }
  return date.toISOString().slice(0, 7);
}
function buildBuckets(range: DashboardRange): string[] {
  const granularity = granularityForRange(range);
  const cursor = rangeStart(range);
  const now = new Date();
  const keys: string[] = [];
  while (cursor <= now) {
    const key = bucketKey(cursor, granularity);
    if (keys[keys.length - 1] !== key) keys.push(key);
    if (granularity === 'day') cursor.setDate(cursor.getDate() + 1);
    else if (granularity === 'week') cursor.setDate(cursor.getDate() + 7);
    else cursor.setMonth(cursor.getMonth() + 1);
  }
  return keys;
}

/**
 * Série multi-métrique (CA, ventes, encaissé, marge) pour le graphique
 * interactif du tableau de bord. Bucketing quotidien (7j/30j), hebdomadaire
 * (3 mois) ou mensuel (12 mois). La marge est approximée avec le prix
 * d'achat ACTUEL du produit : le SaleItem ne conserve pas de coût
 * historique, donc une variation de prix d'achat rétroactive légèrement
 * la marge des ventes passées.
 */
export async function getSeries(tenantId: string, branchId: string | undefined, range: DashboardRange) {
  const branchFilter = branchId ? { branchId } : {};
  const saleBase = { tenantId, type: SaleType.SALE, ...branchFilter };
  const granularity = granularityForRange(range);
  const since = rangeStart(range);

  const [payments, sales, items] = await Promise.all([
    // Encaissements reels, dates au jour ou l'argent est rentre.
    prisma.payment.findMany({
      where: paymentWhere(tenantId, branchId, since),
      select: { createdAt: true, amount: true },
    }),
    // Part assurance : rattachee a la date de la vente.
    prisma.sale.findMany({
      where: { ...saleBase, status: { in: PAID_LIKE }, createdAt: { gte: since } },
      select: { createdAt: true, insuranceAmount: true },
    }),
    prisma.saleItem.findMany({
      where: { sale: { ...saleBase, status: { in: PAID_LIKE }, createdAt: { gte: since } } },
      select: {
        quantity: true,
        lineTotal: true,
        sale: { select: { createdAt: true } },
        product: { select: { buyPrice: true } },
      },
    }),
  ]);

  const keys = buildBuckets(range);
  const byKey = new Map(
    keys.map((k) => [k, { date: k, revenue: 0, sales: 0, collected: 0, margin: 0 }]),
  );

  for (const p of payments) {
    const row = byKey.get(bucketKey(p.createdAt, granularity));
    if (!row) continue;
    const amount = Number(p.amount);
    row.revenue += amount;
    row.collected += amount;
    row.sales += 1;
  }
  for (const sale of sales) {
    const row = byKey.get(bucketKey(sale.createdAt, granularity));
    if (!row) continue;
    row.revenue += Number(sale.insuranceAmount ?? 0);
  }
  for (const it of items) {
    const row = byKey.get(bucketKey(it.sale.createdAt, granularity));
    if (!row) continue;
    row.margin += Number(it.lineTotal) - Number(it.product.buyPrice) * it.quantity;
  }

  return keys.map((k) => byKey.get(k)!);
}

/**
 * Fil d'activité du jour : ventes, paiements réussis, commandes de verres
 * créées, consultations et réceptions de stock, fusionnés et triés du plus
 * récent au plus ancien.
 */
export async function getActivity(tenantId: string, branchId?: string) {
  const branchFilter = branchId ? { branchId } : {};
  const start = startOfToday();

  const [sales, payments, lensOrders, consultations, movements] = await Promise.all([
    prisma.sale.findMany({
      where: { tenantId, type: SaleType.SALE, ...branchFilter, createdAt: { gte: start } },
      select: {
        id: true,
        number: true,
        paidAmount: true,
        createdAt: true,
        customer: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    prisma.payment.findMany({
      where: {
        tenantId,
        status: 'SUCCESS',
        createdAt: { gte: start },
        ...(branchId ? { sale: { branchId } } : {}),
      },
      select: { id: true, amount: true, method: true, createdAt: true, sale: { select: { number: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    branchId
      ? Promise.resolve([])
      : prisma.lensOrder.findMany({
          where: { tenantId, createdAt: { gte: start } },
          select: { id: true, number: true, description: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
    branchId
      ? Promise.resolve([])
      : prisma.consultation.findMany({
          where: { tenantId, createdAt: { gte: start } },
          select: { id: true, createdAt: true, patient: { select: { firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
    prisma.stockMovement.findMany({
      where: {
        tenantId,
        type: StockMovementType.PURCHASE_IN,
        createdAt: { gte: start },
        ...(branchId ? { stockItem: { branchId } } : {}),
      },
      select: {
        id: true,
        quantity: true,
        createdAt: true,
        stockItem: { select: { product: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
  ]);

  type Row = {
    id: string;
    type: 'sale' | 'payment' | 'lens_order' | 'consultation' | 'stock_in';
    label: string;
    detail: string | null;
    amount: number | null;
    at: Date;
  };

  const items: Row[] = [
    ...sales.map((s) => ({
      id: `sale-${s.id}`,
      type: 'sale' as const,
      label: `Vente ${s.number}`,
      detail: s.customer ? `${s.customer.firstName} ${s.customer.lastName}` : null,
      amount: Number(s.paidAmount),
      at: s.createdAt,
    })),
    ...payments.map((p) => ({
      id: `payment-${p.id}`,
      type: 'payment' as const,
      label: `Paiement ${p.sale.number}`,
      detail: p.method,
      amount: Number(p.amount),
      at: p.createdAt,
    })),
    ...lensOrders.map((o) => ({
      id: `lens-${o.id}`,
      type: 'lens_order' as const,
      label: `Commande verres ${o.number}`,
      detail: o.description,
      amount: null,
      at: o.createdAt,
    })),
    ...consultations.map((c) => ({
      id: `consult-${c.id}`,
      type: 'consultation' as const,
      label: 'Consultation',
      detail: `${c.patient.firstName} ${c.patient.lastName}`,
      amount: null,
      at: c.createdAt,
    })),
    ...movements.map((m) => ({
      id: `stock-${m.id}`,
      type: 'stock_in' as const,
      label: 'Réception stock',
      detail: `${m.stockItem.product.name} (+${m.quantity})`,
      amount: null,
      at: m.createdAt,
    })),
  ];

  items.sort((a, b) => b.at.getTime() - a.at.getTime());
  return items.slice(0, 20);
}

/**
 * Vue enrichie pour les administrateurs/propriétaires (mois en cours) :
 * répartition par magasin, meilleurs vendeurs, effectif et finance.
 * Respecte le périmètre du rôle : tous les magasins ou ceux assignés.
 */
export async function getAdminDashboard(
  tenantId: string,
  opts: { allBranches: boolean; branchIds: string[] },
) {
  const monthStart = startOfMonth();
  const scopedIds = opts.branchIds.length ? opts.branchIds : ['__none__'];
  const branchWhere = opts.allBranches ? { tenantId } : { tenantId, id: { in: scopedIds } };
  const branches = await prisma.branch.findMany({ where: branchWhere, select: { id: true, name: true } });
  const saleScope = opts.allBranches ? {} : { branchId: { in: scopedIds } };
  // Exclut les ventes annulées du chiffre d'affaires (comme le tableau de bord).
  const saleWhere = {
    tenantId,
    type: SaleType.SALE,
    status: { in: PAID_LIKE },
    createdAt: { gte: monthStart },
    ...saleScope,
  };

  // CA en base ENCAISSEMENT : on part des paiements du mois (dates au jour ou
  // l'argent est rentre) et on les rattache au magasin / vendeur de leur vente.
  const paymentScopeWhere = {
    tenantId,
    status: PaymentStatus.SUCCESS,
    createdAt: { gte: monthStart },
    sale: { type: SaleType.SALE, status: { in: PAID_LIKE }, ...saleScope },
  };
  const [monthPayments, perBranch, perCashier, expenseAgg, usersTotal, usersActive] = await Promise.all([
    prisma.payment.findMany({
      where: paymentScopeWhere,
      select: { amount: true, sale: { select: { branchId: true, cashierId: true } } },
    }),
    prisma.sale.groupBy({ by: ['branchId'], where: saleWhere, _count: { _all: true } }),
    prisma.sale.groupBy({ by: ['cashierId'], where: saleWhere, _count: { _all: true } }),
    prisma.expense.aggregate({
      where: {
        tenantId,
        date: { gte: monthStart },
        cancelledAt: null,
        ...(opts.allBranches ? {} : { OR: [{ branchId: { in: scopedIds } }, { branchId: null }] }),
      },
      _sum: { amount: true },
    }),
    prisma.user.count({ where: { tenantId } }),
    prisma.user.count({ where: { tenantId, isActive: true } }),
  ]);

  // Encaisse du mois regroupe par magasin / vendeur de la vente d'origine.
  const collectedByBranch = new Map<string, number>();
  const collectedByCashier = new Map<string, number>();
  for (const p of monthPayments) {
    const amount = Number(p.amount);
    collectedByBranch.set(p.sale.branchId, (collectedByBranch.get(p.sale.branchId) ?? 0) + amount);
    collectedByCashier.set(p.sale.cashierId, (collectedByCashier.get(p.sale.cashierId) ?? 0) + amount);
  }

  const branchBreakdown = branches
    .map((b) => {
      const g = perBranch.find((x) => x.branchId === b.id);
      return {
        name: b.name,
        revenue: collectedByBranch.get(b.id) ?? 0,
        salesCount: g?._count._all ?? 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const top = [...perCashier]
    .sort(
      (a, b) =>
        (collectedByCashier.get(b.cashierId) ?? 0) - (collectedByCashier.get(a.cashierId) ?? 0),
    )
    .slice(0, 5);
  const sellers = await prisma.user.findMany({
    where: { id: { in: top.map((t) => t.cashierId) } },
    select: { id: true, firstName: true, lastName: true },
  });
  const topSellers = top.map((t) => {
    const u = sellers.find((s) => s.id === t.cashierId);
    return {
      name: u ? `${u.firstName} ${u.lastName}` : '—',
      revenue: collectedByCashier.get(t.cashierId) ?? 0,
      salesCount: t._count._all,
    };
  });

  const monthRevenue = monthPayments.reduce((sum, p) => sum + Number(p.amount), 0);
  const monthExpenses = Number(expenseAgg._sum.amount ?? 0);

  return {
    branchBreakdown,
    topSellers,
    team: { usersTotal, usersActive },
    finance: { monthRevenue, monthExpenses, net: monthRevenue - monthExpenses },
  };
}
