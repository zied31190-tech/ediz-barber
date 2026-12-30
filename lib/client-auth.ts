import 'server-only';
import { createHmac, createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db, Client } from './supabase';

// Comptes clients avec mot de passe :
// - création : prénom / nom / téléphone / mail / mot de passe -> code à 6 chiffres par mail (vérifie le mail)
//   -> compte créé ; les infos attendent le code dans un cookie signé « en attente » (30 min) ;
// - connexion sur un autre téléphone : mail + mot de passe (pas de code) ;
// - mot de passe oublié : nouveau mot de passe + code par mail ;
// - une fois connecté, cookie signé (HMAC) : il reste connecté 1 an sur ce téléphone.
// Même secret que l'admin (ADMIN_SESSION_SECRET), mais avec un préfixe différent :
// un cookie client ne peut jamais servir de cookie admin, et inversement.

const SESSION_COOKIE = 'eb_client';
const PENDING_COOKIE = 'eb_pending'; // infos saisies, en attente du code
const SESSION_S = 365 * 24 * 60 * 60;
const PENDING_S = 30 * 60;
export const CODE_TTL_MIN = 10;
export const RESEND_DELAY_S = 60;
const MAX_ATTEMPTS = 5;

function secret(): string {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('ADMIN_SESSION_SECRET manquant ou trop court');
  return s;
}

function sign(purpose: string, value: string): string {
  return createHmac('sha256', secret()).update(`${purpose}:${value}`).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

const cookieOpts = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
});

/* ---------- Codes ---------- */

type CodeResult = { ok: true; code: string } | { ok: false; error: string };

/** Crée un nouveau code pour ce mail (remplace l'ancien). Refuse si un code vient d'être envoyé. */
export async function createLoginCode(email: string): Promise<CodeResult> {
  const { data: last } = await db().from('login_codes').select('sent_at').eq('email', email).maybeSingle();
  if (last) {
    const wait = RESEND_DELAY_S - Math.floor((Date.now() - new Date(last.sent_at).getTime()) / 1000);
    if (wait > 0) return { ok: false, error: `Attends ${wait} s avant de redemander un code.` };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const { error } = await db().from('login_codes').upsert({
    email,
    code_hash: sign('code', `${email}:${code}`),
    expires_at: new Date(Date.now() + CODE_TTL_MIN * 60_000).toISOString(),
    attempts: 0,
    sent_at: new Date().toISOString(),
  });
  if (error) {
    console.error(error);
    return { ok: false, error: 'Erreur, réessaie dans un instant.' };
  }
  return { ok: true, code };
}

type CheckResult = { ok: true } | { ok: false; error: string };

/** Vérifie le code tapé. Un code ne sert qu'une fois ; 5 erreurs = il faut en redemander un. */
export async function checkLoginCode(email: string, code: string): Promise<CheckResult> {
  const { data: row } = await db().from('login_codes').select('*').eq('email', email).maybeSingle();
  const expired = { ok: false as const, error: 'Code expiré. Redemande un nouveau code.' };
  if (!row) return expired;
  if (new Date(row.expires_at) < new Date() || row.attempts >= MAX_ATTEMPTS) {
    await db().from('login_codes').delete().eq('email', email);
    return expired;
  }
  if (!safeEqual(row.code_hash, sign('code', `${email}:${code}`))) {
    const attempts = row.attempts + 1;
    await db().from('login_codes').update({ attempts }).eq('email', email);
    const left = MAX_ATTEMPTS - attempts;
    return left > 0
      ? { ok: false, error: `Code incorrect (encore ${left} essai${left > 1 ? 's' : ''}).` }
      : expired;
  }
  await db().from('login_codes').delete().eq('email', email);
  return { ok: true };
}

/* ---------- Cookies ---------- */

export async function startSession(clientId: number): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_S;
  const payload = `${clientId}.${exp}`;
  const jar = await cookies();
  jar.set(SESSION_COOKIE, `${payload}.${sign('session', payload)}`, cookieOpts(SESSION_S));
  jar.delete(PENDING_COOKIE);
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(PENDING_COOKIE);
}

/** Id du client connecté, ou null. */
export async function sessionClientId(): Promise<number | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value) return null;
  const [id, exp, sig] = value.split('.');
  if (!id || !exp || !sig) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  if (!safeEqual(sig, sign('session', `${id}.${exp}`))) return null;
  return Number(id) || null;
}

/** Client connecté (lu en base), ou null. */
export async function currentClient(): Promise<Client | null> {
  const id = await sessionClientId();
  if (!id) return null;
  const { data } = await db().from('clients').select('*').eq('id', id).maybeSingle();
  return (data as Client | null) ?? null;
}

// signup : création de compte (infos + empreinte du mot de passe choisi)
// reset  : mot de passe oublié (empreinte du nouveau mot de passe)
export type PendingSignup =
  | { kind: 'signup'; email: string; firstName: string; lastName: string; phone: string; passwordHash: string }
  | { kind: 'reset'; email: string; passwordHash: string };

/** Garde les infos saisies (signées) le temps que le client tape le code. */
export async function setPending(p: PendingSignup): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + PENDING_S;
  const payload = `${Buffer.from(JSON.stringify(p)).toString('base64url')}.${exp}`;
  (await cookies()).set(PENDING_COOKIE, `${payload}.${sign('pending', payload)}`, cookieOpts(PENDING_S));
}

/** Infos en attente de validation par code, ou null (absentes, expirées ou modifiées). */
export async function getPending(): Promise<PendingSignup | null> {
  const value = (await cookies()).get(PENDING_COOKIE)?.value;
  if (!value) return null;
  const [b64, exp, sig] = value.split('.');
  if (!b64 || !exp || !sig) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  if (!safeEqual(sig, sign('pending', `${b64}.${exp}`))) return null;
  try {
    return JSON.parse(Buffer.from(b64, 'base64url').toString()) as PendingSignup;
  } catch {
    return null;
  }
}

/** Fiche client liée à ce mail (la plus récente s'il y en a plusieurs), ou null. */
export async function clientByEmail(email: string): Promise<Client | null> {
  const { data } = await db().from('clients').select('*').eq('email', email)
    .order('created_at', { ascending: false }).limit(1);
  return (data?.[0] as Client | undefined) ?? null;
}

/* ---------- Lien « choisir mon mot de passe » (compte créé par l'admin) ---------- */

export const ACTIVATION_DAYS = 7;

const activationSig = (id: number, exp: number, email: string) => sign('activation', `${id}.${exp}.${email}`);

/** Lien signé envoyé par mail : lié à la fiche ET à son adresse mail, valable 7 jours. Rien à stocker en base. */
export function activationToken(id: number, email: string): string {
  const exp = Math.floor(Date.now() / 1000) + ACTIVATION_DAYS * 24 * 60 * 60;
  return `${id}.${exp}.${activationSig(id, exp, email)}`;
}

type Activation = { ok: true; client: Client } | { ok: false; reason: 'invalid' | 'used' };

/** Vérifie le lien. Une fois le mot de passe choisi, il ne sert plus à rien (usage unique). */
export async function checkActivation(token: string): Promise<Activation> {
  const m = /^(\d{1,9})\.(\d{1,12})\.([0-9a-f]{64})$/.exec(token);
  if (!m || Number(m[2]) < Date.now() / 1000) return { ok: false, reason: 'invalid' };
  const { data, error } = await db().from('clients').select('*').eq('id', Number(m[1])).maybeSingle();
  if (error) throw error;
  const client = data as Client | null;
  if (!client?.email || !safeEqual(m[3], activationSig(client.id, Number(m[2]), client.email))) return { ok: false, reason: 'invalid' };
  if (client.password_hash) return { ok: false, reason: 'used' };
  return { ok: true, client };
}
