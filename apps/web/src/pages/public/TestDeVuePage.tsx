import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Camera, CheckCircle2, Eye, FileText, Loader2, MapPin, Phone, Trash2 } from 'lucide-react';
import { getPublicLeadForm, sendPublicLead, type LeadFormStore } from '../../features/leads/api';
import { apiErrorMessage } from '../../lib/api';
import { isRealName, isValidCiPhone } from '../../lib/real-name';
import { fileToResizedDataUrl } from '../../lib/image';
import { slotsFor, visitDays } from '../../lib/visit-slots';
import { tr } from '../../lib/tr';
import { trackPixelEvent } from '../../lib/pixel';
import { Mascot } from '../../components/brand/Mascot';
import { EyeChartScene } from '../auth/AuthScenes';

function cookie(name: string): string {
  return document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? '';
}

/**
 * Un seul lien pour toute la pub (Facebook, Instagram, WhatsApp…) : la source
 * se déduit du lien (?utm_source=…), sinon du navigateur intégré à
 * l'application ou de la page d'où vient la personne.
 */
function detectSource(sp: URLSearchParams): string {
  const utm = sp.get('utm_source') ?? sp.get('source');
  if (utm) return utm;
  const ua = navigator.userAgent;
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(ua)) return 'facebook';
  if (/WhatsApp/i.test(ua)) return 'whatsapp';
  const ref = document.referrer;
  if (/instagram\./i.test(ref)) return 'instagram';
  if (/facebook\.|fb\.me|messenger\./i.test(ref)) return 'facebook';
  if (/whatsapp|wa\.me/i.test(ref)) return 'whatsapp';
  if (/tiktok\./i.test(ref)) return 'tiktok';
  if (/google\./i.test(ref)) return 'google';
  if (sp.get('fbclid')) return 'facebook';
  return '';
}

type Mode = 'TEST' | 'ORDONNANCE';

/**
 * Page publique des publicités du magasin. Deux parcours sur la même page :
 * « Test de vue gratuit » ou « J'ai déjà une ordonnance » (photo obligatoire).
 * La personne arrive aussitôt dans OculoSaaS › Prospects RDV.
 */
export function TestDeVuePage() {
  const { key = '' } = useParams();
  const [sp] = useSearchParams();
  const [store, setStore] = useState<LeadFormStore | null>(null);
  const [loadError, setLoadError] = useState('');
  const [mode, setMode] = useState<Mode>(() => (sp.get('ordonnance') ? 'ORDONNANCE' : 'TEST'));
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', area: '', preferredTime: '', website: '' });
  const days = useMemo(() => visitDays(), []);
  const [visitDay, setVisitDay] = useState('');
  const [visitTime, setVisitTime] = useState('');
  const times = useMemo(() => (visitDay ? slotsFor(visitDay) : []), [visitDay]);

  useEffect(() => {
    getPublicLeadForm(key)
      .then((s) => {
        setStore(s);
        document.title = `${tr('ui.TestDeVue.titre')} · ${s.name}`;
        if (s.pixel) {
          // Pixel autorisé (magasins du fondateur) : chargé directement, sans bandeau
          // cookies (choix du fondateur). La mention sous le bouton prévient le visiteur.
          window.__allowLeadPixel = true;
          window.__loadMetaPixel?.();
        }
      })
      .catch(() => setLoadError(tr('ui.TestDeVue.lienInvalide')));
  }, [key]);

  const accent = useMemo(
    () => (/^#[0-9a-fA-F]{6}$/.test(store?.accentColor ?? '') ? (store!.accentColor as string) : '#E30613'),
    [store],
  );
  const lines = useMemo(
    () => [tr('ui.TestDeVue.ours1'), tr('ui.TestDeVue.ours2'), tr('ui.TestDeVue.ours3'), tr('ui.TestDeVue.ours4')],
    [],
  );

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function pickPhoto(file: File) {
    setPhotoBusy(true);
    setError('');
    try {
      setPhoto(await fileToResizedDataUrl(file, 1280, 900 * 1024, { anyImage: true, maxInputBytes: 20 * 1024 * 1024 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('ui.TestDeVue.photoImpossible'));
    } finally {
      setPhotoBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.firstName.trim() || form.phone.replace(/\D/g, '').length < 8) {
      setError(tr('ui.TestDeVue.remplissezPrenomNumero'));
      return;
    }
    if (!isRealName(form.firstName) || (form.lastName.trim() && !isRealName(form.lastName))) {
      setError(tr('ui.TestDeVue.vraiNom'));
      return;
    }
    if (!isValidCiPhone(form.phone)) {
      setError(tr('ui.TestDeVue.numeroIvoirien'));
      return;
    }
    if (mode === 'ORDONNANCE' && !photo) {
      setError(tr('ui.TestDeVue.photoObligatoire'));
      return;
    }
    if (!visitDay || !visitTime) {
      setError(tr('ui.TestDeVue.choisissezCreneau'));
      return;
    }
    setSending(true);
    const consent = Boolean(store?.pixel);
    const eventId = `lead_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const withRx = mode === 'ORDONNANCE';
    try {
      await sendPublicLead(key, {
        ...form,
        visitDay,
        visitTime,
        source: detectSource(sp),
        campaign: sp.get('utm_campaign') ?? '',
        hasPrescription: withRx,
        prescriptionPhoto: withRx ? photo : '',
        eventId,
        consent,
        fbp: consent ? cookie('_fbp') : '',
        fbc: consent ? cookie('_fbc') : '',
      });
      // Même identifiant que l'envoi serveur : Meta ne compte le prospect qu'une fois.
      if (consent) {
        trackPixelEvent(
          'Lead',
          { content_name: withRx ? 'Ordonnance' : 'Test de vue gratuit', content_category: store?.name },
          eventId,
        );
      }
      setDone(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3E6D2] p-6 text-center text-slate-700">
        <p>{loadError}</p>
      </div>
    );
  }
  if (!store) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3E6D2]">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </div>
    );
  }

  const isRx = mode === 'ORDONNANCE';
  const input =
    'w-full rounded-xl border-2 border-black/10 bg-white px-4 py-3 text-base text-[#0A0A0A] outline-none transition placeholder:text-slate-400 focus:border-[#0A0A0A]';

  return (
    <div className="min-h-screen bg-[#F3E6D2] text-[#0A0A0A]">
      {/* Bandeau : logo, promesse, le nounours qui fait lire le tableau */}
      <header className="relative overflow-hidden bg-[#0A0A0A] px-4 pb-16 pt-6 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-30 blur-3xl" style={{ background: accent }} />
        <div className="relative mx-auto max-w-5xl">
          <div className="flex items-center justify-between gap-3">
            {store.logoUrl ? (
              <img src={store.logoUrl} alt={store.name} className="h-12 max-w-[170px] rounded-lg bg-white object-contain p-1.5" />
            ) : (
              <p className="text-xl font-black tracking-wide">{store.name}</p>
            )}
            {store.phone && (
              <a
                href={`tel:${store.phone.replace(/[^\d+]/g, '')}`}
                className="flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1.5 text-sm font-semibold"
              >
                <Phone className="h-4 w-4" /> <span className="hidden sm:inline">{store.phone}</span>
              </a>
            )}
          </div>

          <div className="mt-6 grid items-center gap-6 md:grid-cols-2">
            <div>
              <span
                className="inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-widest text-white"
                style={{ background: accent }}
              >
                {isRx ? tr('ui.TestDeVue.badgeOrdonnance') : tr('ui.TestDeVue.badgeGratuit')}
              </span>
              <h1 className="mt-3 text-4xl font-black leading-[1.05] sm:text-5xl">
                {isRx ? tr('ui.TestDeVue.titreOrdonnance') : tr('ui.TestDeVue.titre')}
              </h1>
              <p className="mt-3 max-w-md text-base text-white/80 sm:text-lg">
                {isRx ? tr('ui.TestDeVue.sousTitreOrdonnance') : tr('ui.TestDeVue.sousTitre')}
              </p>
            </div>
            <div className="flex justify-center md:justify-end">
              <EyeChartScene compact lines={lines} accent={accent} />
            </div>
          </div>
        </div>
      </header>

      <main className="relative mx-auto -mt-10 max-w-xl px-4 pb-12">
        <div className="rounded-3xl bg-white p-5 shadow-[8px_8px_0_#0A0A0A] sm:p-7">
          {done ? (
            <div className="py-4 text-center">
              <Mascot pose="wave" frame={{ shape: 'round', color: accent }} className="mx-auto w-[130px]" />
              <CheckCircle2 className="mx-auto mt-2 h-10 w-10" style={{ color: accent }} />
              <p className="mt-2 text-2xl font-black">{tr('ui.TestDeVue.merci', { name: form.firstName.trim() })}</p>
              <p className="mx-auto mt-2 max-w-sm text-slate-600">
                {isRx ? tr('ui.TestDeVue.onVousRappelleOrdonnance', { store: store.name }) : tr('ui.TestDeVue.onVousRappelle', { store: store.name })}
              </p>
              {visitDay && visitTime && (
                <p className="mx-auto mt-3 inline-block rounded-xl px-4 py-2 text-base font-black text-white" style={{ background: accent }}>
                  {tr('ui.TestDeVue.creneauReserve', { date: dayLabel(visitDay, true), time: visitTime.replace(':', 'h') })}
                </p>
              )}
              {store.location && (
                <p className="mx-auto mt-4 flex max-w-sm items-start justify-center gap-1.5 text-sm text-slate-500">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {store.location}
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3.5">
              {/* Deux parcours sur la même page */}
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F3E6D2] p-1.5">
                {(['TEST', 'ORDONNANCE'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={clsx(
                      'flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-sm font-bold transition',
                      mode === m ? 'bg-[#0A0A0A] text-white shadow' : 'text-[#0A0A0A]/70 hover:text-[#0A0A0A]',
                    )}
                  >
                    {m === 'TEST' ? <Eye className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                    {m === 'TEST' ? tr('ui.TestDeVue.choixTest') : tr('ui.TestDeVue.choixOrdonnance')}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input className={input} placeholder={tr('ui.TestDeVue.prenom')} autoComplete="given-name" value={form.firstName} onChange={set('firstName')} />
                <input className={input} placeholder={tr('ui.TestDeVue.nom')} autoComplete="family-name" value={form.lastName} onChange={set('lastName')} />
              </div>
              <p className="-mt-1 text-xs text-neutral-500">{tr('ui.TestDeVue.astuceNom')}</p>
              <input className={input} placeholder={tr('ui.TestDeVue.telephone')} type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} />
              <input className={input} placeholder={tr('ui.TestDeVue.quartier')} value={form.area} onChange={set('area')} />
              {/* Jour et heure de passage au magasin */}
              <div>
                <p className="mb-2 text-sm font-bold">{tr('ui.TestDeVue.choisissezJour')}</p>
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {days.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => { setVisitDay(d); setVisitTime(''); }}
                      className={clsx(
                        'shrink-0 rounded-xl border-2 px-3 py-2 text-center text-sm font-bold leading-tight transition',
                        visitDay === d ? 'border-transparent text-white' : 'border-neutral-200 bg-white text-neutral-800',
                      )}
                      style={visitDay === d ? { background: accent } : undefined}
                    >
                      {dayLabel(d)}
                    </button>
                  ))}
                </div>
                {visitDay && (
                  <>
                    <p className="mb-2 mt-3 text-sm font-bold">{tr('ui.TestDeVue.choisissezHeure')}</p>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {times.map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setVisitTime(h)}
                          className={clsx(
                            'rounded-lg border-2 py-2 text-sm font-bold transition',
                            visitTime === h ? 'border-transparent text-white' : 'border-neutral-200 bg-white text-neutral-800',
                          )}
                          style={visitTime === h ? { background: accent } : undefined}
                        >
                          {h.replace(':', 'h')}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <select className={input} value={form.preferredTime} onChange={set('preferredTime')}>
                <option value="">{tr('ui.TestDeVue.quandVousAppeler')}</option>
                <option value="MATIN">{tr('ui.TestDeVue.matin')}</option>
                <option value="APRES_MIDI">{tr('ui.TestDeVue.apresMidi')}</option>
                <option value="SOIR">{tr('ui.TestDeVue.soir')}</option>
              </select>

              {/* Ordonnance : photo obligatoire */}
              {isRx && (
                <div className="rounded-2xl border-2 border-dashed border-black/15 p-3">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void pickPhoto(f);
                      e.target.value = '';
                    }}
                  />
                  {photo ? (
                    <div className="flex items-center gap-3">
                      <img src={photo} alt={tr('ui.TestDeVue.votreOrdonnance')} className="h-20 w-16 rounded-lg border object-cover" />
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-semibold">{tr('ui.TestDeVue.photoAjoutee')}</p>
                        <button type="button" onClick={() => fileRef.current?.click()} className="text-slate-600 underline">
                          {tr('ui.TestDeVue.changer')}
                        </button>
                      </div>
                      <button type="button" onClick={() => setPhoto('')} className="rounded-lg p-2 text-slate-500 hover:text-red-600" aria-label={tr('ui.TestDeVue.retirer')}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={photoBusy}
                      className="flex w-full items-center justify-center gap-2 py-2 text-sm font-semibold text-[#0A0A0A]"
                    >
                      {photoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" style={{ color: accent }} />}
                      {tr('ui.TestDeVue.photographierOrdonnance')}
                    </button>
                  )}
                </div>
              )}

              {/* Piège à robots : invisible pour un humain. */}
              <input
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
                value={form.website}
                onChange={set('website')}
              />
              {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
              <button
                type="submit"
                disabled={sending || photoBusy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-4 text-lg font-black text-white shadow-[4px_4px_0_#0A0A0A] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60"
                style={{ background: accent }}
              >
                {sending && <Loader2 className="h-5 w-5 animate-spin" />}
                {isRx ? tr('ui.TestDeVue.boutonOrdonnance') : tr('ui.TestDeVue.jeVeuxMonTest')}
              </button>
              <p className="text-center text-xs text-slate-500">{tr('ui.TestDeVue.mention', { store: store.name })}</p>
            </form>
          )}
        </div>

        {/* Comment ça se passe */}
        {!done && (
          <ol className="mt-8 grid gap-3 sm:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <li key={n} className="rounded-2xl bg-white/70 p-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-black text-white" style={{ background: accent }}>
                  {n}
                </span>
                <p className="mt-2 text-sm font-semibold">
                  {tr(`ui.TestDeVue.etape${n}${isRx && n === 3 ? 'Ordonnance' : ''}`)}
                </p>
              </li>
            ))}
          </ol>
        )}

        {/* La façade : on sait tout de suite où venir. */}
        <figure className="mt-8 overflow-hidden rounded-2xl bg-white shadow-sm">
          <img
            src="/images/luneo-facade.jpg"
            alt={tr('ui.TestDeVue.facadeAlt')}
            width={960}
            height={842}
            loading="lazy"
            className="h-auto w-full object-cover"
          />
          <figcaption className="p-4">
            <p className="font-black">{tr('ui.TestDeVue.notreBoutique')}</p>
            <p className="text-sm text-slate-600">{tr('ui.TestDeVue.facadeTexte')}</p>
          </figcaption>
        </figure>

        {(store.location || store.phone) && (
          <div className="mt-6 space-y-2 text-sm text-slate-700">
            {store.location && (
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: accent }} /> {store.location}
              </p>
            )}
            {store.phone && (
              <a href={`tel:${store.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-2 font-semibold">
                <Phone className="h-4 w-4" style={{ color: accent }} /> {store.phone}
              </a>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

/** « Auj. », « Demain », sinon « mer. 7 janv. » (long : « mercredi 7 janvier »). Jours en heure de Daloa (GMT). */
function dayLabel(day: string, long = false): string {
  const d = new Date(`${day}T12:00:00Z`);
  const today = new Date();
  const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const diff = Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - t0) / 86_400_000);
  const lang = document.documentElement.lang || 'fr';
  const full = new Intl.DateTimeFormat(lang, long ? { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' } : { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d);
  if (diff === 0) return long ? `${tr('ui.TestDeVue.aujourdhui')} (${full})` : tr('ui.TestDeVue.aujourdhui');
  if (diff === 1) return long ? `${tr('ui.TestDeVue.demain')} (${full})` : tr('ui.TestDeVue.demain');
  return full;
}
