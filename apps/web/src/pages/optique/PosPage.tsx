import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  Banknote,
  Smartphone,
  CreditCard,
  CheckCircle2,
  Loader2,
  FileText,
  Lock,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { PaymentMethod } from '@oculo/shared-types';
import {
  paymentMethodsForCountry,
  CURRENCY_FORMAT,
  type SupportedCurrency,
  DEFAULT_LENS_PRICING,
  DEFAULT_OPTICAL_SETTINGS,
} from '@oculo/shared-types';
import {
  getStock,
  createSale,
  addPayment,
  paymentStatus,
  simulatePayment,
  getSale,
  listPrescriptions,
} from '../../features/optique/api';
import {
  CustomerSearch,
  LensComposer,
  VatSelect,
  LoyaltyRedeem,
  WarrantySelect,
  EyeSelector,
} from '../../features/optique/SaleTools';
import { listInsurers } from '../../features/management/api';
import { useCustomerCoverage, decideCoverage } from '../../features/management/coverage';
import { getCurrentRegister } from '../../features/cashregister/api';
import { printSaleDocument } from '../../features/optique/saleDocument';
import { useUIStore } from '../../store/ui';
import { usePermission, useAuthStore } from '../../store/auth';
import { usePosStore, computeTotals } from '../../store/pos';
import { apiErrorMessage } from '../../lib/api';
import { invalidateSalesViews } from '../../lib/queryInvalidation';
import { inProductFamily, matchesProductSearch } from '../../lib/productSearch';
import { formatCurrency } from '../../lib/format';
import { paymentMethodLabel } from '../../lib/labels';
import { Button, Modal, PageLoader, Badge } from '../../components/ui';
import { NumberInput } from '../../components/NumberInput';
import { useWarrantyPlan } from '../../lib/beta';
import { WarrantyPlanPicker } from '../../features/optique/WarrantyPlan';
import { warrantyPlanRate, type WarrantyPlan } from '@oculo/shared-types';
import { ProductSymbol } from '../../components/brand/ProductSymbol';

const DEFAULT_WARRANTY_PLAN: WarrantyPlan = { lensMonths: 6, frame: false };

/**
 * Moyens proposés en caisse : espèces et carte partout, puis les services
 * mobiles du pays de l'établissement (Wave au Sénégal, M-Pesa au Mozambique…).
 */
function methodsFor(countryCode?: string | null) {
  const mobile = paymentMethodsForCountry(countryCode);
  return [
    { value: 'CASH' as PaymentMethod, label: paymentMethodLabel('CASH'), icon: Banknote, mobile: false },
    { value: 'CARD' as PaymentMethod, label: paymentMethodLabel('CARD'), icon: CreditCard, mobile: false },
    // Chèque : moyen habituel des assurances (tiers payant), à saisir comme
    // n'importe quel encaissement constaté au comptoir.
    { value: 'CHEQUE' as PaymentMethod, label: paymentMethodLabel('CHEQUE'), icon: FileText, mobile: false },
    ...mobile.map((m) => ({ value: m, label: paymentMethodLabel(m), icon: Smartphone, mobile: true })),
  ];
}

/** Familles proposées en filtre rapide à la caisse. */
const POS_FAMILIES = [
  { key: 'MONTURE', label: 'Montures' },
  { key: 'VERRE', label: 'Verres' },
  { key: 'LENTILLE', label: 'Lentilles' },
  { key: 'ACCESSOIRE', label: 'Accessoires' },
  { key: 'ENTRETIEN', label: 'Entretien' },
  { key: 'SERVICE', label: 'Services' },
  { key: 'AUTRE', label: 'Autres' },
];
const POS_PAGE = 24;

export function PosPage() {
  const [posCat, setPosCat] = useState<string>('ALL');
  const [shown, setShown] = useState(POS_PAGE);
  const { t } = useTranslation();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const branchId = useUIStore((s) => s.activeBranchId);
  // Un devis n'engage à rien : il ne touche ni le stock ni la caisse. Toute
  // personne autorisée à vendre peut donc en établir un, sans permission
  // dédiée ni caisse ouverte.
  const canQuote = usePermission('optique.quotes.create') || usePermission('optique.sales.create');
  const canSeeInsurers = usePermission('insurance.view');
  const pos = usePosStore();
  const [search, setSearch] = useState('');
  const [insurerId, setInsurerId] = useState('');
  // Taux de TVA de la vente en cours (null = taux de l'établissement).
  const [vatRate, setVatRate] = useState<number | null>(null);
  // Points de fidélité convertis en remise + garantie accordée sur cette vente.
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);
  const [warrantyMonths, setWarrantyMonths] = useState<number | null>(null);
  // Formule de garantie verres/monture (avant-première, compte du fondateur).
  const warrantyPlanOn = useWarrantyPlan();
  const [warrantyPlan, setWarrantyPlan] = useState<WarrantyPlan>(DEFAULT_WARRANTY_PLAN);
  const [paySale, setPaySale] = useState<{ id: string; due: number; number: string; coveredByInsurance: boolean } | null>(null);

  const { data: insurers } = useQuery({
    queryKey: ['insurers'],
    queryFn: listInsurers,
    enabled: canSeeInsurers,
  });

  // Ordonnance du client sélectionné : jointe automatiquement (la plus
  // récente) pour qu'elle apparaisse sur le devis/la facture imprimée.
  const { data: prescriptions } = useQuery({
    queryKey: ['prescriptions', pos.customerId],
    queryFn: () => listPrescriptions(pos.customerId!),
    enabled: Boolean(pos.customerId),
  });

  const { data: stock, isLoading } = useQuery({
    queryKey: ['pos-stock', branchId],
    queryFn: () => getStock(branchId!),
    enabled: Boolean(branchId),
  });

  // Session de caisse : le serveur refuse tout encaissement sans caisse
  // ouverte. On le signale ici pour éviter de composer un panier entier avant
  // de se heurter au refus.
  const { data: register } = useQuery({
    queryKey: ['cash-current', branchId],
    queryFn: () => getCurrentRegister(branchId!),
    enabled: Boolean(branchId),
  });
  const registerClosed = register === null;
  const pricing = user?.tenantLensPricing ?? DEFAULT_LENS_PRICING;

  // Taux effectif : celui choisi en caisse, sinon celui de l'établissement.
  const defaultVat = user?.tenantVatRate ?? 18;
  const effectiveVat = vatRate ?? defaultVat;
  // Réglages du cabinet (valeur du point, garantie par défaut).
  const optical = user?.tenantOpticalSettings ?? DEFAULT_OPTICAL_SETTINGS;
  // La remise fidélité s'ajoute à la remise saisie — même calcul que le serveur.
  const loyaltyDiscount = Math.round(loyaltyPoints * optical.loyaltyPointValue);
  // Chaque ligne porte sa famille (repli sur le stock chargé) : les verres
  // sont exonérés de TVA, comme côté serveur.
  const lineCategory = (l: { productId: string; category?: string }) =>
    l.category ?? (stock ?? []).find((p) => p.productId === l.productId)?.category;
  const cartLines = pos.lines.map((l) => ({ ...l, category: lineCategory(l) }));
  const baseTotals = computeTotals(
    { ...pos, lines: cartLines, discountAmount: pos.discountAmount + loyaltyDiscount },
    effectiveVat,
    optical.extraTaxes,
  );
  // Suppléments de garantie : même calcul que le serveur (sur le HT après
  // remise), ajoutés comme des lignes pour que la TVA s'y applique aussi.
  const hasLens = pos.lines.some((l) => lineCategory(l) === 'VERRE');
  const hasFrame = pos.lines.some((l) => lineCategory(l) === 'MONTURE');
  const planRates = warrantyPlanOn ? warrantyPlanRate(warrantyPlan, hasLens, hasFrame) : { lens: 0, frame: 0 };
  const feeBase = Math.max(0, baseTotals.subtotal - pos.discountAmount - loyaltyDiscount);
  const lensFee = Math.round(feeBase * planRates.lens);
  const frameFee = Math.round(feeBase * planRates.frame);
  const totals = computeTotals(
    {
      ...pos,
      lines: [...cartLines, { unitPrice: lensFee, quantity: 1 }, { unitPrice: frameFee, quantity: 1 }],
      discountAmount: pos.discountAmount + loyaltyDiscount,
    },
    effectiveVat,
    optical.extraTaxes,
  );

  // Prise en charge synchronisée avec l'assureur choisi. Si le client est
  // bénéficiaire d'un contrat actif, ce sont ses garanties — par catégorie de
  // produit, avec plafonds et franchises — qui décident ; sinon on garde le
  // taux de l'assureur. `total` ne dépend pas de la prise en charge, donc pas
  // de boucle.
  const selectedInsurer = insurers?.find((x) => x.id === insurerId);
  const { data: coverage } = useCustomerCoverage(pos.customerId, insurerId, canSeeInsurers);
  // Les garanties raisonnent par famille de produit : la catégorie vient de la
  // liste de stock déjà chargée, le panier n'a pas à la porter.
  const categoryOf = (productId: string) =>
    (stock ?? []).find((p) => p.productId === productId)?.category ?? 'AUTRE';
  const coverageLines = pos.lines.map((l) => ({
    category: categoryOf(l.productId),
    lineTotal: l.unitPrice * l.quantity,
  }));
  const decision = decideCoverage(coverageLines, totals.total, selectedInsurer, coverage);
  useEffect(() => {
    if (!selectedInsurer) return;
    if (decision.amount !== pos.insuranceAmount) pos.setInsurance(decision.amount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInsurer?.id, decision.amount]);

  // Familles présentes dans le stock : filtres rapides au-dessus de la grille.
  // Sans eux, seuls les 10 premiers produits (ordre alphabétique) étaient
  // visibles, et les verres, rangés après les montures, n'apparaissaient jamais.
  const families = POS_FAMILIES.filter((f) => (stock ?? []).some((p) => inProductFamily(p, f.key)));
  const products = (stock ?? []).filter(
    (p) =>
      // Une recherche tapée porte sur tout le catalogue : un verre reste
      // trouvable même si le filtre « Montures » est resté sélectionné.
      (posCat === 'ALL' || search.trim() !== '' || inProductFamily(p, posCat)) &&
      matchesProductSearch(p, search),
  );

  // Scan code-barres (lecteur USB = saisie rapide + Entrée) : SKU ou EAN exact
  // ajoute le produit directement, sinon un résultat unique suffit. Le champ
  // est vidé et garde le focus pour enchaîner les scans.
  const addFromScan = () => {
    const code = search.trim().toLowerCase();
    if (!code) return;
    const exact = (stock ?? []).find((p) => p.sku.toLowerCase() === code || (p.ean ?? '').toLowerCase() === code);
    const hit = exact ?? (products.length === 1 ? products[0] : undefined);
    if (!hit) return;
    pos.addLine({ productId: hit.productId, name: hit.name, sku: hit.sku, unitPrice: hit.sellPrice, category: hit.category });
    setSearch('');
  };

  const createMut = useMutation({
    mutationFn: (type: 'SALE' | 'QUOTE') =>
      createSale({
        branchId: branchId!,
        customerId: pos.customerId ?? undefined,
        type,
        items: pos.lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          reference: l.reference || undefined,
          eye: l.eye ?? undefined,
          label: l.label || undefined,
        })),
        discountAmount: pos.discountAmount,
        insuranceAmount: pos.insuranceAmount,
        // Ordonnance la plus récente du client, si elle en a une enregistrée.
        prescriptionId: prescriptions?.[0]?.id,
        // Trace l'assureur pour le suivi des paiements trimestriels.
        insurerId: pos.insuranceAmount > 0 && insurerId ? insurerId : undefined,
        // Taux de TVA choisi pour cette vente (omis = taux de l'établissement).
        vatRate: vatRate ?? undefined,
        // Points de fidélité escomptés et garantie accordée (ventes seulement).
        loyaltyPointsUsed: loyaltyPoints > 0 ? loyaltyPoints : undefined,
        warrantyMonths: type === 'SALE' && warrantyMonths !== null ? warrantyMonths : undefined,
        warrantyPlan: type === 'SALE' && warrantyPlanOn ? warrantyPlan : undefined,
      }),
    onSuccess: (sale, type) => {
      if (type === 'QUOTE') {
        pos.clear();
        setVatRate(null);
        setLoyaltyPoints(0);
        alert(t('pos.quoteCreated', { number: sale.number }));
      } else {
        const due = Number(sale.totalAmount) - Number(sale.paidAmount);
        setPaySale({
          id: sale.id,
          due,
          number: sale.number,
          coveredByInsurance: due === 0 && Number(sale.insuranceAmount) >= Number(sale.totalAmount),
        });
      }
    },
    onError: (e) => {
      // Magasin inconnu du serveur (liste de magasins périmée) : on recharge la
      // liste, le sélecteur reprend alors automatiquement un magasin valide.
      if ((e as { response?: { status?: number } })?.response?.status === 404) {
        void qc.invalidateQueries({ queryKey: ['branches'] });
      }
      alert(apiErrorMessage(e));
    },
  });

  if (!branchId) return <PageLoader />;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      {/* Catalogue */}
      <div className="lg:col-span-3">
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-faint" />
          <input
            className="input pl-9"
            placeholder={t('pos.searchProduct')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addFromScan();
              }
            }}
          />
        </div>
        <div className="mb-4">
          <LensComposer
            pricing={pricing}
            onAdd={(line) => pos.addLine(line)}
          />
        </div>
        {isLoading ? (
          <PageLoader />
        ) : (
          <>
            {families.length > 1 && (
              <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {[{ key: 'ALL', label: 'Tous' }, ...families].map((f) => {
                  const count = f.key === 'ALL' ? (stock ?? []).length : (stock ?? []).filter((p) => inProductFamily(p, f.key)).length;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => {
                        setPosCat(f.key);
                        setShown(POS_PAGE);
                      }}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                        posCat === f.key ? 'border-transparent bg-primary text-white' : 'border-line bg-surface text-content-muted hover:border-primary/40'
                      }`}
                    >
                      {f.label}
                      <span className={`rounded-full px-1.5 text-[11px] ${posCat === f.key ? 'bg-white/20' : 'bg-surface-2'}`}>{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {products.slice(0, shown).map((p) => (
                <button
                  key={p.productId}
                  onClick={() =>
                    pos.addLine({ productId: p.productId, name: p.name, sku: p.sku, unitPrice: p.sellPrice, category: p.category })
                  }
                  className="card p-3 text-left transition hover:border-primary hover:shadow-card-lg"
                >
                  {/* Symbole de la famille du produit (monture, verre, entretien…). */}
                  <ProductSymbol category={p.category} seed={p.sku || p.productId} name={p.name} brand={p.brand} className="mb-2 aspect-[2/1] w-full rounded-lg" />
                  <div className="flex items-start justify-between">
                    <span className="line-clamp-2 text-sm font-semibold text-content">{p.name}</span>
                    {!p.unlimited && p.quantity <= p.minAlert && <Badge tone="danger">{p.quantity}</Badge>}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-content-faint">{p.sku}</div>
                  <div className="mt-1.5 font-display font-bold text-primary">{formatCurrency(p.sellPrice)}</div>
                  <div className="text-xs text-content-faint">
                    {p.trackStock === false
                      ? t('pos.displayFrame')
                      : p.unlimited
                        ? t('pos.stockUnlimited')
                        : t('pos.stockQty', { count: p.quantity })}
                  </div>
                </button>
              ))}
            </div>
            {products.length > shown && (
              <div className="mt-3 text-center">
                <button
                  type="button"
                  onClick={() => setShown((v) => v + POS_PAGE)}
                  className="btn-outline h-10 rounded-xl px-4 text-sm"
                >
                  Voir plus ({products.length - shown} autres)
                </button>
              </div>
            )}
            {products.length === 0 && <p className="py-6 text-center text-sm text-content-muted">Aucun produit dans cette famille.</p>}
          </>
        )}
      </div>

      {/* Téléphone / tablette : le panier est sous la liste des produits ; ce
          bouton flottant y mène directement, avec le nombre d'articles et le total. */}
      {pos.lines.length > 0 && (
        <button
          type="button"
          onClick={() => document.getElementById('pos-cart')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          className="fixed inset-x-4 bottom-4 z-30 flex items-center justify-between gap-3 rounded-2xl bg-primary px-4 py-3 text-white shadow-card-lg lg:hidden"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <ShoppingCart className="h-5 w-5" /> {t('pos.cart')} · {t('pos.itemsCount', { count: pos.lines.length })}
          </span>
          <span className="font-display text-base font-bold">{formatCurrency(totals.dueFromCustomer)}</span>
        </button>
      )}

      {/* Panier */}
      <div id="pos-cart" className="scroll-mt-20 pb-20 lg:col-span-2 lg:pb-0">
        <div className="card sticky top-20 flex max-h-[calc(100dvh-6rem)] min-h-[70vh] flex-col overflow-hidden">
          <div className="flex items-center gap-2 border-b px-4 py-3">
            <ShoppingCart className="h-5 w-5 text-primary" />
            <h2 className="font-display font-bold text-content">{t('pos.cart')}</h2>
            <span className="ml-auto text-sm text-content-muted">{t('pos.itemsCount', { count: pos.lines.length })}</span>
          </div>

          {/* Articles et options défilent ensemble ; totaux et boutons restent
              toujours visibles en bas du panier. */}
          <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="min-h-[12rem] px-4 py-2">
            {pos.lines.length === 0 ? (
              <p className="py-10 text-center text-sm text-content-muted">{t('pos.emptyCart')}</p>
            ) : (
              <div className="space-y-2">
                {pos.lines.map((l) => (
                  <div key={l.key} className="flex items-center gap-2 rounded-xl bg-surface-2 p-2.5">
                    <ProductSymbol category={l.category ?? categoryOf(l.productId)} seed={l.sku || l.productId} name={l.name} className="h-11 w-11 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium text-content">{l.name}</p>
                      {categoryOf(l.productId) === 'VERRE' && (
                        <EyeSelector
                          eye={l.eye ?? null}
                          quantity={l.quantity}
                          onEye={(eye) => pos.setEye(l.key, eye)}
                          onSplit={() => pos.splitEyes(l.key)}
                        />
                      )}
                      <div className="mt-0.5 flex items-center gap-1">
                        <NumberInput
                          min={0}
                          value={l.unitPrice}
                          onChange={(n) => pos.setUnitPrice(l.key, n)}
                          className="h-7 w-24 rounded-lg border bg-surface px-2 text-xs text-content"
                          title={t('pos.unitPriceEditable')}
                          placeholder={t('pos.pricePlaceholder')}
                        />
                        <span className="text-[11px] text-content-faint">
                          {CURRENCY_FORMAT[(user?.tenantCurrency ?? 'XOF') as SupportedCurrency]?.symbol ?? ''}
                        </span>
                      </div>
                      {/* Référence libre de l'article remis (ex. référence fabricant
                          d'une monture) : indépendante du stock, pour distinguer des
                          articles qui partagent la même fiche produit/prix. */}
                      <input
                        type="text"
                        value={l.reference ?? ''}
                        onChange={(e) => pos.setReference(l.key, e.target.value)}
                        className="mt-1 h-7 w-full rounded-lg border bg-surface px-2 text-xs text-content"
                        placeholder={t('pos.referenceOptional')}
                        maxLength={80}
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => pos.setQuantity(l.key, l.quantity - 1)} className="btn-ghost h-7 w-7 rounded-lg p-0">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-semibold">{l.quantity}</span>
                      <button onClick={() => pos.setQuantity(l.key, l.quantity + 1)} className="btn-ghost h-7 w-7 rounded-lg p-0">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button onClick={() => pos.removeLine(l.key)} className="btn-ghost h-7 w-7 rounded-lg p-0 text-danger">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 border-t px-4 py-3">
            <CustomerSearch value={pos.customerId} onChange={(id) => pos.setCustomer(id)} />

            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-content-muted">
                {t('pos.discount')}
                <NumberInput
                  className="input mt-1"
                  value={pos.discountAmount}
                  onChange={(n) => pos.setDiscount(n)}
                  placeholder="0"
                />
              </label>
              <label className="text-xs text-content-muted">
                {t('pos.insurance')}
                <NumberInput
                  className="input mt-1"
                  value={pos.insuranceAmount}
                  onChange={(n) => pos.setInsurance(n)}
                  placeholder="0"
                />
              </label>
            </div>

            {/* Assurance : choisir un assureur calcule la prise en charge —
                par garanties si le client a un contrat, sinon au taux de
                l'assureur (montant restant modifiable au-dessus). */}
            {canSeeInsurers && insurers && insurers.length > 0 && (
              <label className="text-xs text-content-muted">
                {t('pos.insurer')}
                <select
                  className="input mt-1"
                  value={insurerId}
                  onChange={(e) => {
                    setInsurerId(e.target.value);
                    // Choisir « Aucune » remet la prise en charge à zéro ; sinon
                    // c'est l'effet ci-dessus qui la calcule et la garde à jour.
                    if (!e.target.value) pos.setInsurance(0);
                  }}
                >
                  <option value="">{t('pos.noInsurer')}</option>
                  {insurers.map((ins) => (
                    <option key={ins.id} value={ins.id}>
                      {ins.name} — {ins.coveragePercent}%
                    </option>
                  ))}
                </select>
                {insurerId && decision.rule && (
                  <span className="mt-1 block text-[11px] text-content-faint">{decision.rule}</span>
                )}
              </label>
            )}

            {/* Fidélité : convertit les points du client en remise. */}
            <LoyaltyRedeem
              customerId={pos.customerId}
              subtotal={baseTotals.subtotal}
              pointValue={optical.loyaltyPointValue}
              value={loyaltyPoints}
              onChange={setLoyaltyPoints}
            />

            <div className="grid grid-cols-2 gap-2">
              {/* TVA : exonérer ou appliquer un taux différent pour cette vente. */}
              <div className="col-span-2">
                <VatSelect value={vatRate} defaultRate={defaultVat} onChange={setVatRate} />
              </div>
              <div className="col-span-2">
                {warrantyPlanOn ? (
                  <WarrantyPlanPicker
                    value={warrantyPlan}
                    onChange={setWarrantyPlan}
                    hasLens={hasLens}
                    hasFrame={hasFrame}
                    lensFee={lensFee}
                    frameFee={frameFee}
                  />
                ) : (
                  <WarrantySelect
                    value={warrantyMonths ?? optical.defaultWarrantyMonths}
                    onChange={setWarrantyMonths}
                  />
                )}
              </div>
            </div>
          </div>
          </div>

          <div className="shrink-0 space-y-3 border-t px-4 py-3">
            <div className="space-y-1 text-sm">
              <Row label={t('pos.subtotal')} value={formatCurrency(baseTotals.subtotal)} />
              {lensFee > 0 && <Row label="Garantie verres 1 an" value={formatCurrency(lensFee)} />}
              {frameFee > 0 && <Row label="Protection monture" value={formatCurrency(frameFee)} />}
              {loyaltyPoints > 0 && (
                <Row
                  label={t('pos.loyaltyLine', { points: loyaltyPoints })}
                  value={`- ${formatCurrency(Math.round(loyaltyPoints * optical.loyaltyPointValue))}`}
                />
              )}
              {totals.taxLines.map((tl) => (
                <Row
                  key={tl.code + tl.label}
                  label={
                    tl.code === 'EXTRA'
                      ? `${tl.label} (${tl.rate} %)`
                      : effectiveVat === 0
                        ? t('pos.vatExempt')
                        : t('pos.vatRate', { rate: effectiveVat })
                  }
                  value={formatCurrency(tl.amount)}
                />
              ))}
              <div className="my-1 border-t" />
              <div className="flex justify-between font-display text-lg font-bold text-content">
                <span>{t('pos.due')}</span>
                <span>{formatCurrency(totals.dueFromCustomer)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {canQuote && (
                <Button
                  variant="outline"
                  disabled={pos.lines.length === 0 || createMut.isPending}
                  onClick={() => createMut.mutate('QUOTE')}
                >
                  {t('pos.quote')}
                </Button>
              )}
              <Button
                variant="accent"
                className={canQuote ? '' : 'col-span-2'}
                disabled={pos.lines.length === 0 || registerClosed}
                loading={createMut.isPending && createMut.variables === 'SALE'}
                onClick={() => createMut.mutate('SALE')}
                title={registerClosed ? t('pos.openRegisterToCheckout') : undefined}
              >
                {t('pos.checkout')}
              </Button>
            </div>
            {registerClosed && (
              <Link
                to="/optique/caisse-session"
                className="mt-2 flex items-center gap-2 rounded-xl border border-[color:var(--warning)]/40 bg-[color:var(--warning)]/10 px-3 py-2 text-xs font-medium text-warning transition hover:bg-[color:var(--warning)]/15"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                {t('pos.registerClosedBanner')}
              </Link>
            )}
          </div>
        </div>
      </div>

      {paySale && (
        <PaymentModal
          sale={paySale}
          onClose={() => setPaySale(null)}
          onPaid={() => {
            pos.clear();
            setInsurerId('');
            // La TVA, la fidélité et la garantie repartent des réglages.
            setVatRate(null);
            setLoyaltyPoints(0);
            setWarrantyMonths(null);
            setWarrantyPlan(DEFAULT_WARRANTY_PLAN);
            setPaySale(null);
            invalidateSalesViews(qc);
            qc.invalidateQueries({ queryKey: ['products'] });
            qc.invalidateQueries({ queryKey: ['cash-current'] });
          }}
        />
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-content-muted">
      <span>{label}</span>
      <span className="text-content">{value}</span>
    </div>
  );
}

/** Délai avant que la caisse passe automatiquement à la vente suivante. */
const AUTO_NEXT_SECONDS = 6;

export function PaymentModal({
  sale,
  onClose,
  onPaid,
  onPaidLabel,
}: {
  sale: { id: string; due: number; number: string; coveredByInsurance?: boolean };
  onClose: () => void;
  onPaid: () => void;
  onPaidLabel?: string;
}) {
  const { t, i18n } = useTranslation();
  const user = useAuthStore((s) => s.user);
  // Moyens d'encaissement du pays de l'établissement (Wave, M-Pesa, Multicaixa…).
  // La langue fait partie des dépendances : les libellés suivent le sélecteur.
  const METHODS = useMemo(
    () => methodsFor(user?.tenantCountryCode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.tenantCountryCode, i18n.language],
  );
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [amount, setAmount] = useState<number>(sale.due);
  const [settled, setSettled] = useState(0);
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [phase, setPhase] = useState<'choose' | 'pending' | 'done'>('choose');
  const [error, setError] = useState('');
  const [instruction, setInstruction] = useState<string | null>(null);
  // Compte à rebours avant de préparer automatiquement la vente suivante
  // (null = arrêté, ex. le caissier a choisi d'imprimer et prend son temps).
  const [autoNext, setAutoNext] = useState<number | null>(null);
  const autoTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Dès que le paiement est confirmé, on lance le compte à rebours : à la fin,
  // la modale se referme et la page se réinitialise pour un nouvel encaissement,
  // sans manipulation manuelle.
  useEffect(() => {
    if (phase !== 'done') return;
    setAutoNext(AUTO_NEXT_SECONDS);
    autoTimer.current = setInterval(() => {
      setAutoNext((n) => (n !== null && n > 0 ? n - 1 : n));
    }, 1000);
    return () => {
      if (autoTimer.current) clearInterval(autoTimer.current);
    };
  }, [phase]);

  useEffect(() => {
    if (autoNext === 0) onPaid();
    // onPaid démonte la modale : l'effet ne peut pas se redéclencher.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoNext]);

  /** Stoppe le passage automatique (le caissier veut rester sur cet écran). */
  function cancelAutoNext() {
    if (autoTimer.current) clearInterval(autoTimer.current);
    setAutoNext(null);
  }

  // Montant à encaisser maintenant : borné à [0, solde dû]. S'il est inférieur
  // au solde, c'est un encaissement échelonné (acompte / tranche).
  const payNow = Math.min(Math.max(0, Math.round(amount || 0)), sale.due);
  const remainingAfter = sale.due - payNow;

  async function downloadInvoice() {
    try {
      const full = await getSale(sale.id);
      printSaleDocument(full, {
        name: user?.tenantName ?? 'OculoSaaS',
        logoUrl: user?.tenantLogoUrl,
        location: user?.tenantLocation,
        contactPhone: user?.tenantContactPhone,
        contactEmail: user?.tenantContactEmail,
        ...user?.tenantInvoiceSettings,
      });
    } catch {
      window.print();
    }
  }

  const payMut = useMutation({
    mutationFn: (m: PaymentMethod) => addPayment(sale.id, { method: m, amount: payNow }),
    onMutate: () => setSettled(payNow),
    onSuccess: (res) => {
      setPaymentId(res.paymentId);
      setInstruction(res.instruction ?? null);
      // CinetPay réel : ouvre la page de paiement hébergée dans un nouvel onglet.
      if (res.redirectUrl) window.open(res.redirectUrl, '_blank', 'noopener');
      if (res.status === 'SUCCESS') setPhase('done');
      else setPhase('pending');
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  // Polling tant que le paiement mobile est en attente.
  useEffect(() => {
    if (phase !== 'pending' || !paymentId) return;
    const iv = setInterval(async () => {
      const s = await paymentStatus(paymentId);
      if (s.status === 'SUCCESS') {
        setPhase('done');
        clearInterval(iv);
      } else if (s.status === 'FAILED') {
        setError(t('pos.paymentFailed'));
        setPhase('choose');
        clearInterval(iv);
      }
    }, 2500);
    return () => clearInterval(iv);
  }, [phase, paymentId]);

  return (
    <Modal
      open
      // Après un encaissement, fermer (croix / clic extérieur) réinitialise aussi
      // la page pour la vente suivante — sinon l'ancien panier resterait affiché.
      onClose={settled > 0 ? onPaid : onClose}
      title={`${t('pos.payment')} — ${sale.number}`}
      size="sm"
    >
      <div className="mb-4 rounded-xl bg-surface-2 p-3 text-center">
        <p className="text-xs text-content-muted">{sale.coveredByInsurance ? t('pos.insuranceCover') : t('pos.due')}</p>
        <p className="font-display text-2xl font-bold text-content">{sale.coveredByInsurance ? '100 %' : formatCurrency(sale.due)}</p>
      </div>

      {phase === 'choose' && (
        <>
          {sale.coveredByInsurance ? (
            <p className="mb-3 rounded-xl border border-primary/20 bg-primary-soft/30 p-3 text-sm text-content-muted">
              {t('pos.fullyCovered')}
            </p>
          ) : <label className="mb-3 block text-sm">
            <span className="text-content-muted">{t('pos.amountNow')}</span>
            <NumberInput
              min={0}
              max={sale.due}
              className="input mt-1 text-right font-semibold"
              value={amount}
              onChange={setAmount}
            />
            {remainingAfter > 0 ? (
              <span className="mt-1 block text-xs text-warning">
                {t('pos.partialPayment', { amount: formatCurrency(remainingAfter) })}
              </span>
            ) : (
              <span className="mt-1 block text-xs text-content-faint">{t('pos.fullPayment')}</span>
            )}
          </label>}
          <p className="mb-2 text-sm text-content-muted">{sale.coveredByInsurance ? t('pos.insurerMethod') : t('pos.chooseMethod')}</p>
          <div className="grid grid-cols-2 gap-2">
            {METHODS.filter((m) => !sale.coveredByInsurance || m.value === 'CHEQUE').map((m) => (
              <button
                key={m.value}
                onClick={() => {
                  // Encaissement DIRECT quel que soit le moyen : le caissier
                  // constate le paiement au comptoir. Afficher le QR n'est
                  // jamais imposé — c'est une aide optionnelle (bouton
                  // ci-dessous) pour les boutiques qui l'ont configuré.
                  setMethod(m.value);
                  payMut.mutate(m.value);
                }}
                disabled={payMut.isPending}
                className="card flex flex-col items-center gap-1.5 p-3 transition hover:border-primary"
              >
                <m.icon className="h-5 w-5 text-primary" />
                <span className="text-xs font-medium text-content">{m.label}</span>
              </button>
            ))}
          </div>
          {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        </>
      )}

      {phase === 'pending' && (
        <div className="py-6 text-center">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
          <p className="mt-3 text-sm text-content-muted">{t('pos.pendingMobile')}</p>
          <p className="mt-1 text-xs text-content-faint">{METHODS.find((m) => m.value === method)?.label}</p>
          {instruction && (
            <p className="mx-auto mt-3 max-w-xs rounded-lg bg-surface-2 p-2 text-xs text-content-muted">
              {instruction}
            </p>
          )}
          {/* Le bouton de simulation n'apparaît qu'en mode simulation (pas en CinetPay réel). */}
          {paymentId && instruction?.toLowerCase().includes('simulation') && (
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => void simulatePayment(paymentId)}
            >
              {t('pos.simulate')}
            </Button>
          )}
        </div>
      )}

      {phase === 'done' && (
        <div className="py-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
          {sale.due - settled > 0 ? (
            <>
              <p className="mt-3 font-display text-lg font-bold text-content">{t('pos.recorded')}</p>
              <p className="mt-1 text-sm text-content-muted">
                {t('pos.receivedRemaining', { received: formatCurrency(settled) })}{' '}
                <span className="font-semibold text-warning">{formatCurrency(sale.due - settled)}</span>
              </p>
            </>
          ) : (
            <p className="mt-3 font-display text-lg font-bold text-content">{t('pos.paid')}</p>
          )}
          <div className="mt-5 flex justify-center gap-2">
            <Button
              variant="outline"
              onClick={() => {
                // Imprimer prend du temps : on stoppe le passage automatique.
                cancelAutoNext();
                void downloadInvoice();
              }}
            >
              {t('sales.print')}
            </Button>
            <Button onClick={onPaid}>{onPaidLabel ?? t('pos.newSale')}</Button>
          </div>
          {autoNext !== null && autoNext > 0 && (
            <p className="mt-3 text-xs text-content-faint">
              {t(onPaidLabel ? 'pos.autoClose' : 'pos.autoNewSale', { seconds: autoNext })}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
