import 'server-only';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

// Connexion admin : un seul mot de passe (ADMIN_PASSWORD).
// Une fois connecté, on pose un cookie signé (HMAC) valable 400 jours (le maximum des navigateurs),
// renouvelé à chaque utilisation de l'admin : tant que tu t'en sers, tu ne retapes jamais le mot de passe.
// Sans le secret ADMIN_SESSION_SECRET, impossible de fabriquer un faux cookie.
const COOKIE = 'eb_admin';
const DURATION_S = 400 * 24 * 60 * 60;
const RENEW_AFTER_S = 24 * 60 * 60; // on renouvelle au plus une fois par jour

function secret(): string {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('ADMIN_SESSION_SECRET manquant ou trop court');
  return s;
}

function sign(value: string): string {
  return createHmac('sha256', secret()).update(value).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  // On compare des empreintes de même taille, en temps constant (évite les attaques par mesure du temps).
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function checkPassword(password: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return safeEqual(password, expected);
}

export async function createSession(): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + DURATION_S;
  const value = `${exp}.${sign(String(exp))}`;
  (await cookies()).set(COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: DURATION_S,
  });
}

export async function destroySession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** Repousse l'expiration du cookie admin (appelé par les routes admin, où l'on peut écrire un cookie). */
export async function renewSessionIfOld(): Promise<void> {
  const value = (await cookies()).get(COOKIE)?.value;
  const exp = Number(value?.split('.')[0]);
  if (!exp) return;
  const issuedAt = exp - DURATION_S;
  if (Date.now() / 1000 - issuedAt > RENEW_AFTER_S) await createSession();
}

export async function isAdmin(): Promise<boolean> {
  const value = (await cookies()).get(COOKIE)?.value;
  if (!value) return false;
  const [exp, sig] = value.split('.');
  if (!exp || !sig) return false;
  if (Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, sign(exp));
}
