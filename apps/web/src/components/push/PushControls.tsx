import { apiErrorMessage } from '../../lib/api';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, BellOff, Send, Smartphone, X } from 'lucide-react';
import { useAuthStore } from '../../store/auth';
import { Button } from '../ui';
import { useToast } from '../Toast';
import { tr } from '../../lib/tr';
import {
  deviceSubscription,
  disablePush,
  enablePush,
  getPushConfig,
  isIos,
  isStandalone,
  notificationPermission,
  pushSupported,
  sendPushTest,
} from '../../lib/push';

/** « Plus tard » : la proposition revient après 3 jours. */
const LATER_KEY = 'oculo_push_later';
const LATER_MS = 3 * 24 * 3600 * 1000;

function laterActive(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(LATER_KEY) || 0) < LATER_MS;
  } catch {
    return false;
  }
}

function usePushConfig() {
  // Le serveur décide qui reçoit : administrateurs, et dans la boutique LUNEO
  // les comptes qui voient les clients (prospects, programme du matin).
  const loggedIn = useAuthStore((s) => Boolean(s.user));
  return useQuery({
    queryKey: ['push-config'],
    queryFn: getPushConfig,
    enabled: loggedIn,
    staleTime: 5 * 60_000,
  });
}

/**
 * Proposition automatique à l'administrateur : « Recevez vos ventes sur ce
 * téléphone ». Le téléphone exige un appui pour autoriser les notifications,
 * d'où cette carte ; une fois autorisé, l'appareil se réabonne tout seul.
 */
export function PushPrompt() {
  const toast = useToast();
  const qc = useQueryClient();
  const { data: cfg } = usePushConfig();
  const [hidden, setHidden] = useState(laterActive);
  const [busy, setBusy] = useState(false);
  const permission = notificationPermission();

  // Autorisation déjà donnée : on (ré)abonne cet appareil sans rien demander.
  useEffect(() => {
    if (!cfg?.enabled || !cfg.allowed || permission !== 'granted') return;
    void enablePush(cfg.publicKey).then(() => qc.invalidateQueries({ queryKey: ['push-config'] })).catch(() => undefined);
  }, [cfg?.enabled, cfg?.allowed, cfg?.publicKey, permission, qc]);

  if (!cfg?.enabled || !cfg.allowed || hidden || permission !== 'default') return null;
  // Sur iPhone, seule l'application ajoutée à l'écran d'accueil peut recevoir
  // des notifications : la marche à suivre est dans Réglages.
  if (isIos() && !isStandalone()) return null;

  const later = () => {
    try {
      localStorage.setItem(LATER_KEY, String(Date.now()));
    } catch {
      /* stockage indisponible : masqué pour cette visite */
    }
    setHidden(true);
  };

  const activate = async () => {
    setBusy(true);
    try {
      const ok = await enablePush(cfg.publicKey);
      if (ok) {
        toast.success(tr('push.enabledToast'));
        qc.invalidateQueries({ queryKey: ['push-config'] });
      } else {
        toast.info(tr('push.deniedToast'));
      }
    } catch (e) {
      toast.error(`${tr('push.errorToast')} (${pushErrorReason(e)})`);
    } finally {
      setBusy(false);
      setHidden(true);
    }
  };

  return (
    <div className="fixed inset-x-4 top-20 z-[55] mx-auto max-w-sm animate-fade-in sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto">
      <div className="card card-sticker p-4" style={{ ['--sticker' as string]: '#7c3aed' }} role="dialog" aria-labelledby="push-prompt-title">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand text-white">
            <BellRing className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p id="push-prompt-title" className="font-display font-bold text-content">
              {tr('push.promptTitle')}
            </p>
            <p className="mt-0.5 text-sm text-content-muted">{tr('push.promptText')}</p>
          </div>
          <button type="button" onClick={later} className="text-content-faint hover:text-content" aria-label={tr('push.later')}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="outline" className="h-9 px-3 text-sm" onClick={later}>
            {tr('push.later')}
          </Button>
          <Button className="h-9 px-4 text-sm" loading={busy} onClick={() => void activate()}>
            {tr('push.activate')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Réglages → Mon profil : état et commandes des notifications de vente (administrateur). */
export function PushSettingsCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const { data: cfg } = usePushConfig();
  const [onDevice, setOnDevice] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const permission = notificationPermission();

  useEffect(() => {
    void deviceSubscription().then((s) => setOnDevice(Boolean(s))).catch(() => setOnDevice(false));
  }, [cfg?.devices]);

  if (!cfg?.allowed) return null;

  const refresh = () => qc.invalidateQueries({ queryKey: ['push-config'] });
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(`${tr('push.errorToast')} (${pushErrorReason(e)})`);
    } finally {
      setBusy(false);
      refresh();
      setOnDevice(Boolean(await deviceSubscription().catch(() => null)));
    }
  };

  let notice: string | null = null;
  if (!cfg.enabled) notice = tr('push.notConfigured');
  else if (!pushSupported()) notice = isIos() && !isStandalone() ? tr('push.iosHome') : tr('push.unsupported');
  else if (permission === 'denied') notice = tr('push.denied');

  return (
    <div className="card p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
          <Smartphone className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display font-bold text-content">{tr('push.cardTitle')}</h3>
          <p className="mt-0.5 text-sm text-content-muted">{tr('push.cardDesc')}</p>
        </div>
      </div>

      {notice ? (
        <p className="mt-4 rounded-xl bg-warning/10 px-3 py-2 text-sm text-warning">{notice}</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
                onDevice ? 'bg-success/15 text-success' : 'bg-surface-2 text-content-muted'
              }`}
            >
              {onDevice ? <BellRing className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              {onDevice ? tr('push.statusOn') : tr('push.statusOff')}
            </span>
            {cfg.devices > 0 && <span className="text-content-muted">{tr('push.devices', { count: cfg.devices })}</span>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {onDevice ? (
              <Button variant="outline" loading={busy} onClick={() => void run(disablePush)}>
                <BellOff className="h-4 w-4" /> {tr('push.disable')}
              </Button>
            ) : (
              <Button
                loading={busy}
                onClick={() =>
                  void run(async () => {
                    const ok = await enablePush(cfg.publicKey);
                    if (ok) toast.success(tr('push.enabledToast'));
                    else toast.info(tr('push.deniedToast'));
                  })
                }
              >
                <BellRing className="h-4 w-4" /> {tr('push.activateHere')}
              </Button>
            )}
            {cfg.devices > 0 && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void sendPushTest()
                    .then((n) => (n > 0 ? toast.success(tr('push.testSent')) : toast.info(tr('push.testNone'))))
                    .catch(() => toast.error(tr('push.errorToast')))
                }
              >
                <Send className="h-4 w-4" /> {tr('push.test')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Raison lisible d'un échec d'activation (serveur ou navigateur), pour pouvoir la corriger. */
function pushErrorReason(e: unknown): string {
  if (e instanceof Error && !('isAxiosError' in e)) return e.message || e.name;
  return apiErrorMessage(e);
}
