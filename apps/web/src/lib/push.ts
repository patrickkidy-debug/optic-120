import { api } from './api';

/**
 * Notifications de vente sur le téléphone de l'administrateur (Web Push).
 * Côté serveur : api/modules/push. Côté appareil : public/sw.js (push).
 */

export interface PushConfig {
  /** Le serveur a ses clés : l'envoi est possible. */
  enabled: boolean;
  publicKey: string;
  /** L'utilisateur connecté est administrateur. */
  allowed: boolean;
  /** Appareils déjà abonnés pour cet utilisateur. */
  devices: number;
}

export async function getPushConfig(): Promise<PushConfig> {
  const { data } = await api.get<PushConfig>('/push/config');
  return data;
}

/** Le navigateur sait recevoir des notifications. */
export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

/** Application ouverte depuis l'écran d'accueil (obligatoire sur iPhone). */
export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return pushSupported() ? Notification.permission : 'unsupported';
}

function base64UrlToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  // Le service worker est enregistré au démarrage (main.tsx) ; on l'attend au
  // plus quelques secondes plutôt que de rester bloqué s'il est absent.
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((r) => setTimeout(() => r(null), 8000)),
  ]);
}

/** Abonnement de CET appareil, s'il existe. */
export async function deviceSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/**
 * Active les notifications sur cet appareil : demande l'autorisation si
 * besoin (doit suivre un appui de l'utilisateur), s'abonne, puis enregistre
 * l'appareil sur le serveur. Renvoie false si l'autorisation est refusée.
 */
export async function enablePush(publicKey: string): Promise<boolean> {
  if (!pushSupported() || !publicKey) return false;
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return false;
  const reg = await registration();
  if (!reg) return false;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) });
  }
  await api.post('/push/subscribe', sub.toJSON());
  return true;
}

/** Coupe les notifications sur cet appareil. */
export async function disablePush(): Promise<void> {
  const sub = await deviceSubscription();
  if (!sub) return;
  await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

export async function sendPushTest(): Promise<number> {
  const { data } = await api.post<{ sent: number }>('/push/test');
  return data.sent;
}
