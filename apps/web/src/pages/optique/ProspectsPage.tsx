import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CalendarX, Glasses, Sun, Copy, Download, FileText, Megaphone, MessageCircle, Phone, PhoneCall, Plus, RefreshCw, Search, Trash2, UserCheck } from 'lucide-react';
import {
  addLead,
  convertLead,
  deleteLead,
  getLeadFormKey,
  getLeadShopAddress,
  getLeadPhoto,
  leadFormUrl,
  listLeads,
  listLeadsToday,
  logLeadCall,
  regenerateLeadFormKey,
  LEAD_SOURCES,
  type CallOutcome,
  type ShopLead,
  type TodayItem,
  type TodayKind,
} from '../../features/leads/api';
import { notifyLensOrderClient } from '../../features/optique/api';
import { QrImage, qrDataUrl } from '../../features/oculotrack/ui';
import { Badge, Button, EmptyState, Field, Modal, PageHeader, Spinner } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useAuthStore, usePermission } from '../../store/auth';
import { useUIStore } from '../../store/ui';
import { apiErrorMessage } from '../../lib/api';
import { openWhatsappText, waStageText } from '../../lib/whatsapp';
import { formatDateTime } from '../../lib/format';
import { tr } from '../../lib/tr';

const TABS = [
  { value: 'TODAY', key: 'ongletAujourdhui' },
  { value: 'TODO', key: 'ongletAAppeler' },
  { value: 'CALLBACK', key: 'ongletARappeler' },
  { value: 'APPOINTMENT', key: 'ongletRdv' },
  { value: 'CAME', key: 'ongletVenus' },
  { value: 'CONVERTED', key: 'ongletClients' },
  { value: 'NOT_INTERESTED', key: 'ongletPasInteresses' },
  { value: '', key: 'ongletTous' },
] as const;

const STATUS_TONE: Record<string, 'info' | 'warning' | 'success' | 'danger' | 'neutral' | 'accent'> = {
  NEW: 'info',
  NO_ANSWER: 'warning',
  CALLBACK: 'warning',
  APPOINTMENT: 'accent',
  CAME: 'success',
  CONVERTED: 'success',
  NOT_INTERESTED: 'neutral',
};

const statusLabel = (s: string) => tr(`ui.Prospects.statut_${s}`);
const sourceLabel = (s: string) => tr(`ui.Prospects.source_${s}`);
const timeLabel = (s: string | null) => (s ? tr(`ui.Prospects.moment_${s}`) : null);

/**
 * Prospects des publicités : la liste d'appels de la commerciale. Chaque
 * personne qui remplit le formulaire « test de vue gratuit » arrive ici.
 */
export function ProspectsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const activeBranchId = useUIStore((s) => s.activeBranchId);
  const canCreate = usePermission('optique.customers.create');
  const canDelete = usePermission('optique.customers.update');
  const canRegenerate = usePermission('settings.branches.update');
  const [params] = useSearchParams();
  const [tab, setTab] = useState<string>(params.get('tab') === 'TODAY' ? 'TODAY' : 'TODO');
  const [search, setSearch] = useState('');
  const [calling, setCalling] = useState<ShopLead | null>(null);
  const [adding, setAdding] = useState(false);
  const [showLinks, setShowLinks] = useState(false);
  const [photoOf, setPhotoOf] = useState<ShopLead | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['leads', tab === 'TODAY' ? 'TODO' : tab, search],
    queryFn: () => listLeads({ status: (tab === 'TODAY' ? 'TODO' : tab) || undefined, search: search || undefined }),
  });
  const { data: today = [], isLoading: todayLoading } = useQuery({ queryKey: ['leadsToday'], queryFn: listLeadsToday });
  const counts = data?.counts ?? {};
  const todoCount = (counts.NEW ?? 0) + (counts.NO_ANSWER ?? 0);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['leads'] });
    void qc.invalidateQueries({ queryKey: ['leadsTodo'] });
    void qc.invalidateQueries({ queryKey: ['leadsToday'] });
  };

  const convertMut = useMutation({
    mutationFn: (l: ShopLead) => convertLead(l.id, activeBranchId),
    onSuccess: (r) => {
      refresh();
      toast.success(tr('ui.Prospects.devenuClient'));
      navigate(`/optique/clients?client=${r.customerId}`);
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });

  const deleteMut = useMutation({
    mutationFn: (l: ShopLead) => deleteLead(l.id),
    onSuccess: refresh,
    onError: (e) => toast.error(apiErrorMessage(e)),
  });

  const { data: shopAddress } = useQuery({ queryKey: ['leadShopAddress'], queryFn: getLeadShopAddress, staleTime: 3_600_000 });

  function whatsapp(l: ShopLead) {
    const address = shopAddress?.trim();
    openWhatsappText(
      leadPhoneOf(l),
      tr(
        l.appointmentAt && l.status !== 'CAME' && l.status !== 'CONVERTED'
          ? l.hasPrescription ? 'ui.Prospects.messageWhatsappCreneauOrdonnance' : 'ui.Prospects.messageWhatsappCreneau'
          : l.hasPrescription ? 'ui.Prospects.messageWhatsappOrdonnance' : 'ui.Prospects.messageWhatsapp',
        {
          name: l.firstName,
          store: user?.tenantName ?? '',
          address: address ? tr('ui.Prospects.messageAdresse', { address }) : '',
          date: l.appointmentAt ? formatDateTime(l.appointmentAt) : '',
        },
      ),
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={tr('ui.Prospects.titre')}
        subtitle={tr('ui.Prospects.sousTitre')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowLinks(true)}>
              <Megaphone className="h-4 w-4" /> {tr('ui.Prospects.lienDeLaPub')}
            </Button>
            {canCreate && (
              <Button onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" /> {tr('ui.Prospects.ajouter')}
              </Button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => {
          const n =
            t.value === 'TODAY' ? today.length : t.value === 'TODO' ? todoCount : t.value === '' ? Object.values(counts).reduce((a, b) => a + b, 0) : counts[t.value] ?? 0;
          return (
            <button
              key={t.value}
              onClick={() => setTab(t.value)}
              className={
                tab === t.value
                  ? 'rounded-full bg-content px-3 py-1.5 text-sm font-semibold text-surface'
                  : 'rounded-full border border-line px-3 py-1.5 text-sm font-medium text-content-muted hover:text-content'
              }
            >
              {tr(`ui.Prospects.${t.key}`)} {n > 0 && <span className="ml-1 opacity-70">{n}</span>}
            </button>
          );
        })}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-faint" />
          <input
            className="input pl-9"
            placeholder={tr('ui.Prospects.rechercher')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {tab === 'TODAY' ? (
        <TodayPanel
          items={today}
          loading={todayLoading}
          storeName={user?.tenantName ?? ''}
          onCall={(l) => setCalling(l)}
          onOpenCustomer={(id) => navigate(`/optique/clients?client=${id}`)}
          onDone={refresh}
        />
      ) : isLoading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : !data?.leads.length ? (
        <EmptyState
          icon={Megaphone}
          title={tab === 'TODO' ? tr('ui.Prospects.aucunAAppeler') : tr('ui.Prospects.aucunProspect')}
          hint={tr('ui.Prospects.aideVide')}
          action={
            <Button variant="outline" onClick={() => setShowLinks(true)}>
              <Megaphone className="h-4 w-4" /> {tr('ui.Prospects.lienDeLaPub')}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.leads.map((l) => {
            const lastNote = l.notes?.split('\n').at(-1);
            return (
              <div key={l.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-content">
                      {l.firstName} {l.lastName}
                    </p>
                    <a href={`tel:${leadPhoneOf(l).replace(/[^\d+]/g, '')}`} className="text-sm font-medium text-primary">
                      {l.phone}
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {l.hasPrescription ? (
                      <Badge tone="accent">{tr('ui.Prospects.aUneOrdonnance')}</Badge>
                    ) : (
                      <Badge tone="info">{tr('ui.Prospects.testDeVue')}</Badge>
                    )}
                    <Badge tone={STATUS_TONE[l.status] ?? 'neutral'}>{statusLabel(l.status)}</Badge>
                    <Badge tone="neutral">{sourceLabel(l.source)}</Badge>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-content-muted">
                  <span>{tr('ui.Prospects.recuLe', { date: formatDateTime(l.createdAt) })}</span>
                  {l.area && <span>{l.area}</span>}
                  {timeLabel(l.preferredTime) && <span>{tr('ui.Prospects.appelerLe', { moment: timeLabel(l.preferredTime) })}</span>}
                  {l.callCount > 0 && <span>{tr('ui.Prospects.nbAppels', { n: l.callCount })}</span>}
                  {l.submissions > 1 && <span>{tr('ui.Prospects.aRedemande', { n: l.submissions })}</span>}
                  {l.campaign && <span>{l.campaign}</span>}
                </div>
                {l.status === 'CALLBACK' && l.nextCallAt && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-warning">
                    <CalendarClock className="h-3.5 w-3.5" /> {tr('ui.Prospects.rappelerLe', { date: formatDateTime(l.nextCallAt) })}
                  </p>
                )}
                {l.status !== 'APPOINTMENT' && l.status !== 'CAME' && l.status !== 'CONVERTED' && l.appointmentAt && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-accent">
                    <CalendarClock className="h-3.5 w-3.5" /> {tr('ui.Prospects.souhaitePasser', { date: formatDateTime(l.appointmentAt) })}
                  </p>
                )}
                {l.status === 'APPOINTMENT' && l.appointmentAt && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-accent">
                    <CalendarClock className="h-3.5 w-3.5" /> {tr('ui.Prospects.rdvLe', { date: formatDateTime(l.appointmentAt) })}
                  </p>
                )}
                {lastNote && <p className="mt-1.5 line-clamp-2 text-xs text-content-faint">{lastNote}</p>}

                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`tel:${leadPhoneOf(l).replace(/[^\d+]/g, '')}`} className="btn-primary h-9 px-3 text-sm">
                    <Phone className="h-4 w-4" /> {tr('ui.Prospects.appeler')}
                  </a>
                  <Button variant="outline" className="h-9 px-3 text-sm" onClick={() => whatsapp(l)}>
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </Button>
                  {l.hasPhoto && (
                    <Button variant="outline" className="h-9 px-3 text-sm" onClick={() => setPhotoOf(l)}>
                      <FileText className="h-4 w-4" /> {tr('ui.Prospects.voirOrdonnance')}
                    </Button>
                  )}
                  <Button variant="outline" className="h-9 px-3 text-sm" onClick={() => setCalling(l)}>
                    <PhoneCall className="h-4 w-4" /> {tr('ui.Prospects.resultatAppel')}
                  </Button>
                  {canCreate && l.status !== 'CONVERTED' && (
                    <Button
                      variant="outline"
                      className="h-9 px-3 text-sm"
                      loading={convertMut.isPending && convertMut.variables?.id === l.id}
                      onClick={() => convertMut.mutate(l)}
                    >
                      <UserCheck className="h-4 w-4" /> {tr('ui.Prospects.creerClient')}
                    </Button>
                  )}
                  {l.status === 'CONVERTED' && l.customerId && (
                    <Button variant="ghost" className="h-9 px-3 text-sm" onClick={() => navigate(`/optique/clients?client=${l.customerId}`)}>
                      <UserCheck className="h-4 w-4" /> {tr('ui.Prospects.voirClient')}
                    </Button>
                  )}
                  {canDelete && (
                    <button
                      className="btn-ghost ml-auto h-9 w-9 rounded-lg p-0 text-content-faint hover:text-danger"
                      title={tr('ui.Prospects.supprimer')}
                      onClick={() => {
                        if (confirm(tr('ui.Prospects.confirmerSuppression', { name: l.firstName }))) deleteMut.mutate(l);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {calling && <CallModal lead={calling} onClose={() => setCalling(null)} onSaved={() => { setCalling(null); refresh(); }} />}
      {adding && <AddLeadModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); refresh(); }} />}
      {showLinks && <LinksModal canRegenerate={canRegenerate} onClose={() => setShowLinks(false)} />}
      {photoOf && <PhotoModal lead={photoOf} onClose={() => setPhotoOf(null)} />}
    </div>
  );
}

const TODAY_ORDER: TodayKind[] = ['LEAD_MISSED', 'LEAD_NO_ANSWER', 'GLASSES_READY', 'RENEWAL'];
const TODAY_ICON = { LEAD_MISSED: CalendarX, LEAD_NO_ANSWER: PhoneCall, GLASSES_READY: Glasses, RENEWAL: RefreshCw } as const;

/**
 * « À faire aujourd'hui » : ce que l'équipe doit relancer ce matin. Une ligne
 * disparaît toute seule quand la situation change (appel noté, lunettes
 * remises, rappel WhatsApp envoyé…).
 */
function TodayPanel({
  items,
  loading,
  storeName,
  onCall,
  onOpenCustomer,
  onDone,
}: {
  items: TodayItem[];
  loading: boolean;
  storeName: string;
  onCall: (l: ShopLead) => void;
  onOpenCustomer: (id: string) => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const markReady = useMutation({
    mutationFn: (id: string) => notifyLensOrderClient(id),
    onSuccess: onDone,
    onError: (e) => toast.error(apiErrorMessage(e)),
  });

  if (loading) return <div className="flex justify-center py-10"><Spinner /></div>;
  if (items.length === 0) {
    return <EmptyState icon={Sun} title={tr('ui.Prospects.rienAujourdhui')} hint={tr('ui.Prospects.rienAujourdhuiAide')} />;
  }

  function whatsapp(it: TodayItem) {
    const base = { client: it.firstName, etablissement: storeName };
    let text = '';
    if (it.kind === 'LEAD_MISSED') text = tr('ui.Prospects.messageRdvManque', { name: it.firstName, store: storeName });
    else if (it.kind === 'LEAD_NO_ANSWER') text = tr('ui.Prospects.messageSansReponse', { name: it.firstName, store: storeName });
    else if (it.kind === 'GLASSES_READY') text = waStageText('pickup_reminder', { ...base, numero: it.reference ?? '' });
    else text = waStageText('renewal', base);
    if (openWhatsappText(it.phone, text) && it.kind === 'GLASSES_READY') markReady.mutate(it.id);
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-content-muted">{tr('ui.Prospects.aujourdhuiAide')}</p>
      {TODAY_ORDER.map((kind) => {
        const rows = items.filter((i) => i.kind === kind);
        if (rows.length === 0) return null;
        const Icon = TODAY_ICON[kind];
        return (
          <section key={kind}>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-content">
              <Icon className="h-4 w-4 text-primary" /> {tr(`ui.Prospects.today_${kind}`)}
              <span className="rounded-full bg-surface-2 px-2 text-xs text-content-muted">{rows.length}</span>
            </h3>
            <div className="grid gap-2 lg:grid-cols-2">
              {rows.map((it) => (
                <div key={`${kind}-${it.id}`} className="rounded-xl border border-line bg-surface p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-content">{it.name || '—'}</p>
                      {it.phone && (
                        <a href={`tel:${it.phone.replace(/[^\d+]/g, '')}`} className="text-sm font-medium text-primary">
                          {it.phone}
                        </a>
                      )}
                    </div>
                    {it.at && (
                      <span className="text-xs text-content-muted">
                        {tr(`ui.Prospects.todayDate_${kind}`, { date: formatDateTime(it.at) })}
                        {it.reference ? ` · ${it.reference}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {it.phone && (
                      <a href={`tel:${it.phone.replace(/[^\d+]/g, '')}`} className="btn-primary h-9 px-3 text-sm">
                        <Phone className="h-4 w-4" /> {tr('ui.Prospects.appeler')}
                      </a>
                    )}
                    <Button variant="outline" className="h-9 px-3 text-sm" onClick={() => whatsapp(it)}>
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </Button>
                    {it.lead && (
                      <Button variant="outline" className="h-9 px-3 text-sm" onClick={() => onCall(it.lead!)}>
                        <PhoneCall className="h-4 w-4" /> {tr('ui.Prospects.resultatAppel')}
                      </Button>
                    )}
                    {it.customerId && (
                      <Button variant="ghost" className="h-9 px-3 text-sm" onClick={() => onOpenCustomer(it.customerId!)}>
                        <UserCheck className="h-4 w-4" /> {tr('ui.Prospects.voirClient')}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Résultat de l'appel : la commerciale note ce qui s'est passé. */
function CallModal({ lead, onClose, onSaved }: { lead: ShopLead; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [when, setWhen] = useState('');
  const [note, setNote] = useState('');
  const mut = useMutation({
    mutationFn: () =>
      logLeadCall(lead.id, {
        outcome: outcome!,
        note,
        ...(outcome === 'CALLBACK' && when ? { nextCallAt: new Date(when).toISOString() } : {}),
        ...(outcome === 'APPOINTMENT' && when ? { appointmentAt: new Date(when).toISOString() } : {}),
      }),
    onSuccess: onSaved,
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const needsDate = outcome === 'CALLBACK' || outcome === 'APPOINTMENT';
  const OUTCOMES: CallOutcome[] = ['NO_ANSWER', 'CALLBACK', 'APPOINTMENT', 'NOT_INTERESTED', 'CAME'];

  return (
    <Modal open onClose={onClose} title={tr('ui.Prospects.resultatAppelDe', { name: `${lead.firstName} ${lead.lastName ?? ''}`.trim() })}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {OUTCOMES.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => {
                setOutcome(o);
                // Rendez-vous : on reprend le créneau choisi par le client sur la page.
                if (o === 'APPOINTMENT' && !when && lead.appointmentAt) setWhen(toLocalInput(lead.appointmentAt));
              }}
              className={
                outcome === o
                  ? 'rounded-xl border-2 border-primary bg-primary-soft px-3 py-2.5 text-left text-sm font-semibold text-primary'
                  : 'rounded-xl border border-line px-3 py-2.5 text-left text-sm font-medium text-content hover:border-primary'
              }
            >
              {tr(`ui.Prospects.resultat_${o}`)}
            </button>
          ))}
        </div>
        {needsDate && (
          <Field label={outcome === 'CALLBACK' ? tr('ui.Prospects.quandRappeler') : tr('ui.Prospects.dateRdv')}>
            <input type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
        )}
        <Field label={tr('ui.Prospects.note')}>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr('ui.Prospects.notePlaceholder')} />
        </Field>
        {lead.notes && (
          <div className="rounded-lg bg-surface-2 p-3 text-xs text-content-muted">
            <p className="mb-1 font-semibold text-content">{tr('ui.Prospects.historique')}</p>
            <p className="whitespace-pre-line">{lead.notes}</p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('ui.Prospects.annuler')}</Button>
          <Button disabled={!outcome || (needsDate && !when)} loading={mut.isPending} onClick={() => mut.mutate()}>
            {tr('ui.Prospects.enregistrer')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Ajout à la main : prospect reçu par message Facebook, au téléphone… */
function AddLeadModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', area: '', source: 'FACEBOOK' });
  const mut = useMutation({
    mutationFn: () => addLead(f),
    onSuccess: onSaved,
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }));
  return (
    <Modal open onClose={onClose} title={tr('ui.Prospects.ajouterUnProspect')}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={tr('ui.Prospects.prenom')}><input className="input" value={f.firstName} onChange={set('firstName')} /></Field>
          <Field label={tr('ui.Prospects.nom')}><input className="input" value={f.lastName} onChange={set('lastName')} /></Field>
          <Field label={tr('ui.Prospects.telephone')}><input className="input" type="tel" value={f.phone} onChange={set('phone')} /></Field>
          <Field label={tr('ui.Prospects.quartier')}><input className="input" value={f.area} onChange={set('area')} /></Field>
        </div>
        <Field label={tr('ui.Prospects.source')}>
          <select className="input" value={f.source} onChange={set('source')}>
            {LEAD_SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
          </select>
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{tr('ui.Prospects.annuler')}</Button>
          <Button disabled={!f.firstName.trim() || !f.phone.trim()} loading={mut.isPending} onClick={() => mut.mutate()}>
            {tr('ui.Prospects.enregistrer')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Photo de l'ordonnance envoyée par le prospect. */
function PhotoModal({ lead, onClose }: { lead: ShopLead; onClose: () => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['leadPhoto', lead.id], queryFn: () => getLeadPhoto(lead.id) });
  return (
    <Modal open onClose={onClose} title={tr('ui.Prospects.ordonnanceDe', { name: lead.firstName })} size="lg">
      {isLoading || !data ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <img src={data} alt={tr('ui.Prospects.voirOrdonnance')} className="max-h-[75vh] w-full object-contain" />
      )}
    </Modal>
  );
}

/** Le lien à mettre dans les pubs : un seul pour Facebook, Instagram et WhatsApp. */
function LinksModal({ canRegenerate, onClose }: { canRegenerate: boolean; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const { data: key } = useQuery({ queryKey: ['leadFormKey'], queryFn: getLeadFormKey });
  const regen = useMutation({
    mutationFn: regenerateLeadFormKey,
    onSuccess: (k) => {
      qc.setQueryData(['leadFormKey'], k);
      toast.success(tr('ui.Prospects.nouveauLienCree'));
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  });
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(tr('ui.Prospects.lienCopie'));
    } catch {
      prompt(tr('ui.Prospects.copiezCeLien'), url);
    }
  };
  async function downloadQr(url: string) {
    const png = await qrDataUrl(url, 800);
    const a = document.createElement('a');
    a.href = png;
    a.download = 'qr-test-de-vue.png';
    a.click();
  }

  return (
    <Modal open onClose={onClose} title={tr('ui.Prospects.lienDeLaPub')} size="lg">
      {!key ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-content-muted">{tr('ui.Prospects.aideLienUnique')}</p>
          <div className="flex flex-col gap-2 rounded-xl border-2 border-primary/40 bg-primary-soft/30 p-3 sm:flex-row sm:items-center">
            <input readOnly className="input min-w-0 flex-1 font-semibold" value={leadFormUrl(key)} onFocus={(e) => e.target.select()} />
            <Button className="shrink-0" onClick={() => copy(leadFormUrl(key))}>
              <Copy className="h-4 w-4" /> {tr('ui.Prospects.copierLeLien')}
            </Button>
          </div>
          <p className="text-xs text-content-faint">{tr('ui.Prospects.aideSourceAuto')}</p>
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line p-3">
            <QrImage value={leadFormUrl(key, 'FLYER')} size={140} />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm font-semibold text-content">{tr('ui.Prospects.qrFlyer')}</p>
              <p className="text-xs text-content-muted">{tr('ui.Prospects.aideQr')}</p>
              <Button variant="outline" className="h-8 px-2.5 text-xs" onClick={() => void downloadQr(leadFormUrl(key, 'FLYER'))}>
                <Download className="h-3.5 w-3.5" /> {tr('ui.Prospects.telechargerQr')}
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <a href={leadFormUrl(key)} target="_blank" rel="noreferrer" className="text-sm font-semibold text-primary underline">
              {tr('ui.Prospects.voirLaPage')}
            </a>
            {canRegenerate && (
              <Button
                variant="ghost"
                className="h-8 px-2.5 text-xs"
                loading={regen.isPending}
                onClick={() => confirm(tr('ui.Prospects.confirmerNouveauLien')) && regen.mutate()}
              >
                <RefreshCw className="h-3.5 w-3.5" /> {tr('ui.Prospects.nouveauLien')}
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Numéro à composer : le format international (+225…) si connu, sinon tel que saisi. */
function leadPhoneOf(l: ShopLead): string {
  return l.phoneNormalized || l.phone;
}

/** Date ISO → valeur d'un champ « datetime-local » (heure de l'appareil). */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
