
import { trFr } from '../../lib/sharedLabels';import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, X, UserPlus, Glasses, Plus, Percent, Star, ShieldCheck } from 'lucide-react';
import {
  customerCreateSchema,
  type CustomerCreateInput,
  lensBaseOptions,
  LENS_TREATMENTS,
  computeLensPrice,
  VAT_RATE_PRESETS,
  WARRANTY_PRESETS,
  type LensTreatmentKey,
  type LensPricing,
} from '@oculo/shared-types';
import { listCustomers, getCustomer, createCustomer, ensureLensProduct, type Customer } from './api';
import { useUIStore } from '../../store/ui';
import { Button, Modal, Field } from '../../components/ui';
import { NumberInput } from '../../components/NumberInput';
import { apiErrorMessage } from '../../lib/api';
import { formatCurrency } from '../../lib/format';

/**
 * Choix du taux de TVA appliqué à la vente en cours : taux de l'établissement
 * (défaut), exonération (0 %), taux courant ou taux libre. `value` est le taux
 * en % ; `null` signifie « garder celui des réglages ».
 */
export function VatSelect({
  value,
  defaultRate,
  onChange,
}: {
  value: number | null;
  defaultRate: number;
  onChange: (rate: number | null) => void;
}) {
  const { t } = useTranslation();
  // « Autre » reste sélectionné tant qu'on saisit un taux hors liste.
  const isPreset = value === null || (VAT_RATE_PRESETS as readonly number[]).includes(value);
  const [custom, setCustom] = useState(!isPreset);

  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-xs text-content-muted">
        <Percent className="h-3.5 w-3.5 text-primary" /> {t('saleTools.vatApplied')}
      </label>
      <select
        className="input"
        value={custom ? 'custom' : value === null ? 'default' : String(value)}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'custom') {
            setCustom(true);
            onChange(value ?? defaultRate);
          } else if (v === 'default') {
            setCustom(false);
            onChange(null);
          } else {
            setCustom(false);
            onChange(Number(v));
          }
        }}
      >
        <option value="default">{t('saleTools.vatDefault', { rate: defaultRate })}</option>
        <option value="0">{t('saleTools.vatExemptOption')}</option>
        {VAT_RATE_PRESETS.filter((r) => r > 0).map((r) => (
          <option key={r} value={r}>
            {r} %
          </option>
        ))}
        <option value="custom">{t('saleTools.vatOther')}</option>
      </select>
      {custom && (
        <div className="flex items-center gap-1.5">
          <NumberInput
            min={0}
            max={100}
            className="input h-9 w-24 text-right"
            value={value ?? 0}
            onChange={onChange}
            decimals={1}
          />
          <span className="text-xs text-content-faint">{t('saleTools.vatAppliedToSale')}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Utilisation des points de fidélité du client sur la vente en cours. Les
 * points sont convertis en remise ; le serveur revérifie le solde. Masqué tant
 * qu'aucun client n'est choisi ou que son solde est vide.
 */
export function LoyaltyRedeem({
  customerId,
  subtotal,
  pointValue,
  value,
  onChange,
}: {
  customerId: string | null;
  subtotal: number;
  pointValue: number;
  value: number;
  onChange: (points: number) => void;
}) {
  const { t } = useTranslation();
  const branchId = useUIStore((st) => st.activeBranchId);
  const { data: customers } = useQuery({
    queryKey: ['customers', branchId],
    queryFn: () => listCustomers(undefined, branchId ?? undefined),
    enabled: Boolean(customerId),
  });
  const customer = customers?.find((c) => c.id === customerId);
  const available = customer?.loyaltyPoints ?? 0;

  // On ne peut pas escompter plus que le panier ne vaut.
  const maxByCart = pointValue > 0 ? Math.floor(subtotal / pointValue) : 0;
  const max = Math.min(available, maxByCart);

  // Le client change (ou son solde) : on borne la remise déjà saisie.
  useEffect(() => {
    if (value > max) onChange(max);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max]);

  if (!customerId || available <= 0 || pointValue <= 0) return null;

  return (
    <div className="rounded-xl border border-accent/25 bg-accent/5 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs font-medium text-content">
          <Star className="h-3.5 w-3.5 text-accent" />
          {t('saleTools.loyaltyPoints', { count: available })}
        </label>
        {value > 0 && (
          <button onClick={() => onChange(0)} className="text-xs text-content-faint hover:text-danger">
            {t('saleTools.remove')}
          </button>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <NumberInput
          min={0}
          max={max}
          className="input h-8 w-24 text-right"
          value={value}
          placeholder="0"
          onChange={onChange}
        />
        <button
          type="button"
          onClick={() => onChange(max)}
          disabled={max <= 0}
          className="btn-outline h-8 rounded-lg px-2.5 text-xs disabled:opacity-50"
        >
          {t('saleTools.useAll')}
        </button>
        <span className="text-xs text-content-muted">
          {t('saleTools.discountValue', { amount: formatCurrency(Math.round(value * pointValue)) })}
        </span>
      </div>
    </div>
  );
}

/** Durée de garantie accordée sur la vente (0 = aucune). */
export function WarrantySelect({
  value,
  onChange,
}: {
  value: number;
  onChange: (months: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="block text-xs text-content-muted">
      <span className="flex items-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 text-primary" /> {t('saleTools.warranty')}
      </span>
      <select
        className="input mt-1"
        value={String(value)}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {WARRANTY_PRESETS.map((m) => (
          <option key={m} value={m}>
            {m === 0 ? t('saleTools.noWarranty') : t('saleTools.months', { count: m })}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Sélecteur de client par recherche (nom ou téléphone), avec création à la volée.
 * Remplace le menu déroulant : on tape, on choisit, on peut créer sans quitter la vente.
 */
export function CustomerSearch({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (id: string | null, c?: Customer) => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const branchId = useUIStore((st) => st.activeBranchId);
  // Recherche faite par le serveur dans TOUT le fichier clients (la liste sans
  // recherche ne contient que les 100 derniers clients créés).
  const [term, setTerm] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(h);
  }, [q]);
  // La clé porte le magasin : sans lui, changer de magasin resservirait le
  // fichier clients du précédent depuis le cache.
  const { data: customers, isFetching } = useQuery({
    queryKey: ['customers', branchId, term],
    queryFn: () => listCustomers(term || undefined, branchId ?? undefined),
    placeholderData: (prev) => prev,
  });
  // Client choisi gardé en mémoire : il peut ne pas figurer dans la liste.
  const [picked, setPicked] = useState<Customer | null>(null);
  const inList = customers?.find((c) => c.id === value) ?? null;
  const { data: loaded } = useQuery({
    queryKey: ['customer', value],
    queryFn: () => getCustomer(value!),
    enabled: Boolean(value) && picked?.id !== value && !inList,
    staleTime: 60_000,
  });
  const selected: Pick<Customer, 'id' | 'firstName' | 'lastName' | 'phone'> | null = !value
    ? null
    : picked?.id === value
      ? picked
      : inList ?? (loaded && loaded.id === value ? loaded : null);

  const filtered = (customers ?? []).slice(0, 12);

  if (selected) {
    return (
      <div className="flex items-center justify-between rounded-xl border bg-surface-2 px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-content">
            {selected.firstName} {selected.lastName}
          </p>
          {selected.phone && <p className="text-xs text-content-faint">{selected.phone}</p>}
        </div>
        <button type="button" className="btn-ghost h-7 w-7 rounded-lg p-0" onClick={() => onChange(null)}>
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      {open && <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-faint" />
        <input
          className="input pl-9"
          placeholder={t('saleTools.searchCustomer')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
      </div>
      {open && (
        <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border bg-surface shadow-card-lg">
          {filtered.length === 0 ? (
            <p className="px-3 py-2 text-xs text-content-faint">
              {isFetching ? t('saleTools.searching') : t('saleTools.noCustomer')}
            </p>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setPicked(c);
                  onChange(c.id, c);
                  setOpen(false);
                  setQ('');
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface-2"
              >
                <span className="text-content">
                  {c.firstName} {c.lastName}
                </span>
                {c.phone && <span className="text-xs text-content-faint">{c.phone}</span>}
              </button>
            ))
          )}
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setOpen(false);
            }}
            className="flex w-full items-center gap-2 border-t px-3 py-2 text-left text-sm font-medium text-primary hover:bg-surface-2"
          >
            <UserPlus className="h-4 w-4" /> {t('saleTools.newCustomer')}
          </button>
        </div>
      )}
      {creating && (
        <NewCustomerModal
          onClose={() => setCreating(false)}
          onCreated={(c) => {
            qc.invalidateQueries({ queryKey: ['customers'] });
            setPicked(c);
            onChange(c.id, c);
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}

function NewCustomerModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (c: Customer) => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const branchId = useUIStore((st) => st.activeBranchId);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerCreateInput>({ resolver: zodResolver(customerCreateSchema) });

  const mut = useMutation({
    mutationFn: (v: CustomerCreateInput) => {
      if (!branchId) throw new Error(t('saleTools.selectStoreFirst'));
      return createCustomer(v, branchId);
    },
    onSuccess: (c) => onCreated(c),
    onError: (e) => setError(apiErrorMessage(e)),
  });

  return (
    <Modal open onClose={onClose} title={t('saleTools.newCustomer')} size="sm">
      <form onSubmit={handleSubmit((v) => mut.mutate(v))} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('common.firstName')}>
            <input className="input" {...register('firstName')} />
            {errors.firstName && <p className="mt-1 text-xs text-danger">{trFr(errors.firstName.message)}</p>}
          </Field>
          <Field label={t('common.lastName')}>
            <input className="input" {...register('lastName')} />
            {errors.lastName && <p className="mt-1 text-xs text-danger">{trFr(errors.lastName.message)}</p>}
          </Field>
        </div>
        <Field label={t('saleTools.phoneOptional')}>
          <input className="input" {...register('phone')} />
        </Field>
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={mut.isPending}>
            {t('common.create')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Composeur de verre à la carte : type de base + traitements, prix exact tiré
 * des Réglages. « Ajouter » crée/réutilise le produit verre et l'ajoute au panier.
 */
export function LensComposer({
  pricing,
  onAdd,
}: {
  pricing: LensPricing;
  onAdd: (line: { productId: string; name: string; sku: string; unitPrice: number; category: string; label?: string }) => void;
}) {
  const { t, i18n } = useTranslation();
  const [base, setBase] = useState<string>('');
  const [treatments, setTreatments] = useState<LensTreatmentKey[]>([]);
  const [error, setError] = useState('');
  const price = base ? computeLensPrice(pricing, base, treatments) : 0;

  const mut = useMutation({
    mutationFn: () => ensureLensProduct({ base, treatments }),
    onSuccess: (p) => {
      // Fiche unique « Verre sur mesure » : la désignation et le prix suivent la ligne.
      onAdd({ productId: p.id, name: p.name, sku: p.sku, unitPrice: Number(p.sellPrice), category: 'VERRE', label: p.name });
      setBase('');
      setTreatments([]);
      setError('');
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  return (
    <div className="space-y-2 rounded-xl border border-primary/25 bg-primary-soft/20 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-content">
        <Glasses className="h-4 w-4 text-primary" /> {t('saleTools.customLens')}
      </div>
      <select className="input" value={base} onChange={(e) => setBase(e.target.value)}>
        <option value="">{t('saleTools.lensType')}</option>
        {lensBaseOptions(pricing).map((b) => (
          <option key={b.key} value={b.key}>
            {i18n.exists(`lensBases.${b.key}`) ? t(`lensBases.${b.key}`) : b.label} — {formatCurrency(b.price)}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap gap-1.5">
        {LENS_TREATMENTS.map((tr) => {
          const on = treatments.includes(tr.key);
          return (
            <button
              key={tr.key}
              type="button"
              onClick={() =>
                setTreatments((s) => (s.includes(tr.key) ? s.filter((x) => x !== tr.key) : [...s, tr.key]))
              }
              className={`badge px-2.5 py-1 text-xs ${on ? 'bg-primary text-white' : 'bg-surface-2 text-content-muted'}`}
            >
              {t(`lensTreatments.${tr.key}`)} +{formatCurrency(pricing[tr.key])}
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between">
        <span className="text-sm text-content-muted">
          {t('saleTools.price')} <b className="text-content">{formatCurrency(price)}</b>
        </span>
        <Button type="button" onClick={() => mut.mutate()} disabled={!base} loading={mut.isPending}>
          <Plus className="h-4 w-4" /> {t('common.add')}
        </Button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/**
 * Œil d'une ligne de verre : OD, OG ou les deux (quantité). « OD + OG »
 * remplace une ligne à quantité 2 par une ligne OD et une ligne OG sur le devis
 * et la facture.
 */
export function EyeSelector({
  eye,
  quantity,
  onEye,
  onSplit,
}: {
  eye: 'OD' | 'OG' | null;
  quantity: number;
  onEye: (eye: 'OD' | 'OG' | null) => void;
  onSplit: () => void;
}) {
  const { t } = useTranslation();
  const chip = (active: boolean) =>
    `h-6 rounded-md border px-2 text-[11px] font-semibold transition ${
      active ? 'border-primary bg-primary text-white' : 'bg-surface text-content-muted hover:border-primary'
    }`;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1" role="group" aria-label={t('saleTools.eye')}>
      <button type="button" className={chip(eye === 'OD')} onClick={() => onEye('OD')} title={t('saleTools.eyeOdTitle')}>
        OD
      </button>
      <button type="button" className={chip(eye === 'OG')} onClick={() => onEye('OG')} title={t('saleTools.eyeOgTitle')}>
        OG
      </button>
      {eye ? (
        <button type="button" className={chip(false)} onClick={() => onEye(null)}>
          {t('saleTools.eyeNone')}
        </button>
      ) : (
        quantity >= 2 && (
          <button type="button" className={chip(false)} onClick={onSplit} title={t('saleTools.eyeSplitTitle')}>
            {t('saleTools.eyeSplit')}
          </button>
        )
      )}
    </div>
  );
}
