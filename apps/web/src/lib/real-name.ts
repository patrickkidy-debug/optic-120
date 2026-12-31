/** Mots que les gens tapent à la place d'un vrai nom (même liste que le serveur). */
const FAKE_NAMES = new Set(['test', 'nom', 'prenom', 'name', 'xxx', 'xx', 'azerty', 'qwerty', 'moi', 'toi', 'jsp', 'rien', 'personne', 'anonyme', 'anonymous', 'inconnu', 'client', 'aucun', 'non', 'oui', 'ok', 'lol', 'mdr', 'hello', 'bonjour', 'salut', 'abc', 'asdf', 'null', 'undefined', 'nan', 'na']);

/**
 * Vrai prénom ou nom : des lettres (accents, tiret, apostrophe et espace permis),
 * au moins 2 lettres et une voyelle, pas trois fois la même lettre d'affilée,
 * pas un mot bidon. Copie de la règle du serveur (leads.routes.ts).
 */
export function isRealName(raw: string | null | undefined): boolean {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (s.length < 2 || s.length > 40) return false;
  if (!/^\p{L}[\p{L}\p{M}' .’-]*$/u.test(s)) return false;
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (letters.length < 2) return false;
  const plain = letters.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (!/[aeiouy]/.test(plain)) return false;
  if (/(.)\1\1/.test(plain)) return false;
  return !s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[ '’.-]+/).every((w) => !w || FAKE_NAMES.has(w));
}

/** Numéro ivoirien saisi sans « + » : 10 chiffres (ou 225 + 10 chiffres). */
export function isValidCiPhone(raw: string): boolean {
  const t = raw.trim();
  const d = t.replace(/\D/g, '');
  if (/^(\+|00)/.test(t)) return d.length >= 8;
  return d.length === 10 || (d.length === 13 && d.startsWith('225'));
}
