import 'server-only';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db, Client } from './supabase';

// Comptes clients, sans mot de passe ni code :
// - la première fois, le client remplit prénom / nom / téléphone / mail -> son compte est créé ;
// - on pose un cookie signé (HMAC) : il reste connecté 1 an sur ce téléphone ;
// - sur un autre téléphone, il remplit le même formulaire : si le mail ET le téléphone
//   correspondent à son compte, il est reconnecté.
// Même secret que l'admin (ADMIN_SESSION_SECRET), mais avec un préfixe différent :
// un cookie client ne peut jamais servir de cookie admin, et inversement.

const SESSION_COOKIE = 'eb_client';
const SESSION_S = 365 * 24 * 60 * 60;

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

/* ---------- Cookies ---------- */

export async function startSession(clientId: number): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_S;
  const payload = `${clientId}.${exp}`;
  const jar = await cookies();
  jar.set(SESSION_COOKIE, `${payload}.${sign('session', payload)}`, cookieOpts(SESSION_S));
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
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

/** Fiche client liée à ce mail (la plus récente s'il y en a plusieurs), ou null. */
export async function clientByEmail(email: string): Promise<Client | null> {
  const { data } = await db().from('clients').select('*').eq('email', email)
    .order('created_at', { ascending: false }).limit(1);
  return (data?.[0] as Client | undefined) ?? null;
}
