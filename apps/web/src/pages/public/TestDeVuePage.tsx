import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Eye, Loader2, MapPin, Phone } from 'lucide-react';
import { getPublicLeadForm, sendPublicLead, type LeadFormStore } from '../../features/leads/api';
import { apiErrorMessage } from '../../lib/api';
import { tr } from '../../lib/tr';
import { hasMarketingConsent } from '../../lib/consent';
import { trackPixelEvent } from '../../lib/pixel';
import { LEAD_PIXEL_EVENT } from '../../components/CookieBanner';

function cookie(name: string): string {
  return document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? '';
}

/**
 * Page publique des publicités : « Test de vue gratuit ». La personne laisse
 * son prénom et son numéro ; elle arrive aussitôt dans la liste d'appels du
 * magasin (OculoSaaS › Prospects). La source de la pub vient du lien
 * (?utm_source=facebook…).
 */
export function TestDeVuePage() {
  const { key = '' } = useParams();
  const [sp] = useSearchParams();
  const [store, setStore] = useState<LeadFormStore | null>(null);
  const [loadError, setLoadError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', area: '', preferredTime: '', website: '' });

  useEffect(() => {
    getPublicLeadForm(key)
      .then((s) => {
        setStore(s);
        document.title = `${tr('ui.TestDeVue.titre')} · ${s.name}`;
        if (s.pixel) {
          // Pixel OculoSaaS autorisé : bandeau cookies, puis chargement si déjà accepté.
          window.__allowLeadPixel = true;
          window.dispatchEvent(new Event(LEAD_PIXEL_EVENT));
          if (hasMarketingConsent()) window.__loadMetaPixel?.();
        }
      })
      .catch(() => setLoadError(tr('ui.TestDeVue.lienInvalide')));
  }, [key]);

  const accent = useMemo(
    () => (/^#[0-9a-fA-F]{6}$/.test(store?.accentColor ?? '') ? (store!.accentColor as string) : '#E30613'),
    [store],
  );

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.firstName.trim() || form.phone.replace(/\D/g, '').length < 8) {
      setError(tr('ui.TestDeVue.remplissezPrenomNumero'));
      return;
    }
    setSending(true);
    const consent = Boolean(store?.pixel) && hasMarketingConsent();
    const eventId = `lead_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    try {
      await sendPublicLead(key, {
        ...form,
        source: sp.get('utm_source') ?? sp.get('source') ?? '',
        campaign: sp.get('utm_campaign') ?? '',
        eventId,
        consent,
        fbp: consent ? cookie('_fbp') : '',
        fbc: consent ? cookie('_fbc') : '',
      });
      // Même identifiant que l'envoi serveur : Meta ne compte le prospect qu'une fois.
      if (consent) trackPixelEvent('Lead', { content_name: 'Test de vue gratuit', content_category: store?.name }, eventId);
      setDone(true);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-6 text-center text-slate-700">
        <p>{loadError}</p>
      </div>
    );
  }
  if (!store) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  const input = 'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none focus:border-slate-900';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="px-4 pb-8 pt-8 text-white" style={{ background: accent }}>
        <div className="mx-auto max-w-md">
          {store.logoUrl ? (
            <img src={store.logoUrl} alt={store.name} className="mb-4 h-14 max-w-[180px] rounded-lg bg-white object-contain p-1.5" />
          ) : (
            <p className="mb-4 text-xl font-extrabold tracking-wide">{store.name}</p>
          )}
          <h1 className="text-3xl font-black leading-tight">{tr('ui.TestDeVue.titre')}</h1>
          <p className="mt-2 text-base text-white/90">{tr('ui.TestDeVue.sousTitre')}</p>
        </div>
      </div>

      <div className="mx-auto -mt-4 max-w-md px-4 pb-10">
        <div className="rounded-2xl bg-white p-5 shadow-lg">
          {done ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="mx-auto h-14 w-14" style={{ color: accent }} />
              <p className="mt-3 text-xl font-bold">{tr('ui.TestDeVue.merci', { name: form.firstName.trim() })}</p>
              <p className="mt-2 text-slate-600">{tr('ui.TestDeVue.onVousRappelle', { store: store.name })}</p>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <Eye className="h-4 w-4" style={{ color: accent }} /> {tr('ui.TestDeVue.laissezVotreNumero')}
              </div>
              <input className={input} placeholder={tr('ui.TestDeVue.prenom')} autoComplete="given-name" value={form.firstName} onChange={set('firstName')} />
              <input className={input} placeholder={tr('ui.TestDeVue.nom')} autoComplete="family-name" value={form.lastName} onChange={set('lastName')} />
              <input className={input} placeholder={tr('ui.TestDeVue.telephone')} type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} />
              <input className={input} placeholder={tr('ui.TestDeVue.quartier')} value={form.area} onChange={set('area')} />
              <select className={input} value={form.preferredTime} onChange={set('preferredTime')}>
                <option value="">{tr('ui.TestDeVue.quandVousAppeler')}</option>
                <option value="MATIN">{tr('ui.TestDeVue.matin')}</option>
                <option value="APRES_MIDI">{tr('ui.TestDeVue.apresMidi')}</option>
                <option value="SOIR">{tr('ui.TestDeVue.soir')}</option>
              </select>
              {/* Piège à robots : invisible pour un humain. */}
              <input
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
                value={form.website}
                onChange={set('website')}
              />
              {error && <p className="text-sm font-medium text-red-600">{error}</p>}
              <button
                type="submit"
                disabled={sending}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-lg font-bold text-white disabled:opacity-60"
                style={{ background: accent }}
              >
                {sending && <Loader2 className="h-5 w-5 animate-spin" />}
                {tr('ui.TestDeVue.jeVeuxMonTest')}
              </button>
              <p className="text-center text-xs text-slate-500">{tr('ui.TestDeVue.mention', { store: store.name })}</p>
            </form>
          )}
        </div>

        <div className="mt-5 space-y-2 text-sm text-slate-600">
          {store.location && (
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {store.location}
            </p>
          )}
          {store.phone && (
            <a href={`tel:${store.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-2 font-semibold text-slate-800">
              <Phone className="h-4 w-4" /> {store.phone}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
