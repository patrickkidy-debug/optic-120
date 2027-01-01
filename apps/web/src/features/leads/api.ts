import axios from 'axios';
import { api, API_URL } from '../../lib/api';

/** Prospect venu d'une publicité (formulaire « test de vue gratuit »). */
export interface ShopLead {
  id: string;
  firstName: string;
  lastName: string | null;
  phone: string;
  /** Numéro au format international (+225…), pour WhatsApp et l'appel. */
  phoneNormalized: string | null;
  area: string | null;
  preferredTime: string | null;
  message: string | null;
  source: string;
  campaign: string | null;
  status: LeadStatus;
  callCount: number;
  lastCallAt: string | null;
  nextCallAt: string | null;
  appointmentAt: string | null;
  notes: string | null;
  customerId: string | null;
  submissions: number;
  /** A déjà une ordonnance (vient pour ses lunettes). */
  hasPrescription: boolean;
  /** Une photo d'ordonnance a été envoyée (chargée à part). */
  hasPhoto?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type LeadStatus = 'NEW' | 'NO_ANSWER' | 'CALLBACK' | 'APPOINTMENT' | 'CAME' | 'NOT_INTERESTED' | 'CONVERTED';
export type CallOutcome = 'NO_ANSWER' | 'CALLBACK' | 'APPOINTMENT' | 'NOT_INTERESTED' | 'CAME';

export const LEAD_SOURCES = ['FACEBOOK', 'INSTAGRAM', 'TIKTOK', 'WHATSAPP', 'GOOGLE', 'FLYER', 'MANUEL', 'AUTRE'] as const;

export async function listLeads(params: { status?: string; search?: string }): Promise<{ leads: ShopLead[]; counts: Record<string, number> }> {
  const { data } = await api.get('/leads', { params });
  return data;
}

export type TodayKind = 'LEAD_NO_ANSWER' | 'LEAD_MISSED' | 'GLASSES_READY' | 'RENEWAL';

/** Une relance de la liste « À faire aujourd'hui ». */
export interface TodayItem {
  kind: TodayKind;
  /** Prospect (LEAD_*), commande (GLASSES_READY) ou client (RENEWAL). */
  id: string;
  customerId: string | null;
  firstName: string;
  name: string;
  phone: string | null;
  at: string | null;
  reference: string | null;
  lead?: ShopLead;
}

export async function listLeadsToday(): Promise<TodayItem[]> {
  const { data } = await api.get<{ items: TodayItem[] }>('/leads/today');
  return data.items;
}

/** Pastille du menu ; `enabled` = la boutique a la section (boutiques du fondateur). */
export async function leadsTodoCount(): Promise<{ count: number; enabled: boolean }> {
  const { data } = await api.get<{ count: number; enabled: boolean }>('/leads/todo-count');
  return data;
}

export async function getLeadFormKey(): Promise<string> {
  const { data } = await api.get<{ key: string }>('/leads/form');
  return data.key;
}

/** Adresse du magasin, reprise dans le message WhatsApp envoyé aux prospects. */
export async function getLeadShopAddress(): Promise<string> {
  const { data } = await api.get<{ location?: string }>('/leads/form');
  return data.location ?? '';
}

export async function regenerateLeadFormKey(): Promise<string> {
  const { data } = await api.post<{ key: string }>('/leads/form/regenerate');
  return data.key;
}

export async function addLead(input: Record<string, string>): Promise<ShopLead> {
  const { data } = await api.post<{ lead: ShopLead }>('/leads', input);
  return data.lead;
}

export async function logLeadCall(
  id: string,
  input: { outcome: CallOutcome; nextCallAt?: string; appointmentAt?: string; note?: string },
): Promise<ShopLead> {
  const { data } = await api.post<{ lead: ShopLead }>(`/leads/${id}/call`, input);
  return data.lead;
}

export async function convertLead(id: string, branchId?: string | null): Promise<{ lead: ShopLead; customerId: string }> {
  const { data } = await api.post(`/leads/${id}/convert`, branchId ? { branchId } : {});
  return data;
}

export async function getLeadPhoto(id: string): Promise<string> {
  const { data } = await api.get<{ photo: string }>(`/leads/${id}/photo`);
  return data.photo;
}

export async function deleteLead(id: string): Promise<void> {
  await api.delete(`/leads/${id}`);
}

/* ----------------------------- Formulaire public ----------------------------- */

export interface LeadFormStore {
  name: string;
  logoUrl: string | null;
  location: string | null;
  phone: string | null;
  accentColor: string | null;
  /** Pixel Meta OculoSaaS actif sur ce formulaire (magasins du fondateur). */
  pixel?: boolean;
}

export async function getPublicLeadForm(key: string): Promise<LeadFormStore> {
  // Demande lancée dès le HTML de la page (voir vite.config.ts) : on la reprend.
  const w = window as unknown as { __tdvStore?: { key: string; p: Promise<{ store: LeadFormStore }> } };
  const early = w.__tdvStore;
  if (early && early.key === key) {
    w.__tdvStore = undefined;
    try {
      return (await early.p).store;
    } catch {
      /* on redemande normalement ci-dessous */
    }
  }
  const { data } = await axios.get<{ store: LeadFormStore }>(`${API_URL}/public/leads/${encodeURIComponent(key)}`);
  return data.store;
}

export async function sendPublicLead(key: string, input: Record<string, string | boolean>): Promise<void> {
  await axios.post(`${API_URL}/public/leads/${encodeURIComponent(key)}`, input);
}

/** Lien public du formulaire, avec la source de la pub pour savoir d'où vient chaque prospect. */
export function leadFormUrl(key: string, source?: string): string {
  const base = `${window.location.origin}/test-de-vue/${key}`;
  return source ? `${base}?utm_source=${source.toLowerCase()}` : base;
}
