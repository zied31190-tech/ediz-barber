import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { db } from '@/lib/supabase';
import { checkActivation, startSession } from '@/lib/client-auth';
import { hashPassword, passwordError } from '@/lib/password';
import { normalizePhone } from '@/lib/validate';
import { SALON } from '@/lib/config';

// Compte créé par l'admin : le client choisit son mot de passe depuis le lien reçu par mail, puis il est connecté.
// Pas de code à taper : ouvrir le lien prouve déjà que l'adresse mail est la sienne.
export async function POST(req: Request) {
  const body = await readJson(req);
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

  const res = await checkActivation(String(body.token ?? ''));
  if (!res.ok) return bad('Ce lien n’est plus valable. Recharge la page.', 410);
  const password = String(body.password ?? '');
  const pwdErr = passwordError(password);
  if (pwdErr) return bad(pwdErr);

  const patch: Record<string, unknown> = {
    password_hash: await hashPassword(password), account_at: new Date().toISOString(), login_failures: 0, login_locked_until: null,
  };
  // Téléphone obligatoire pour réserver en ligne : demandé seulement s'il manque sur la fiche.
  if (!res.client.phone) {
    const phone = normalizePhone(String(body.phone ?? ''));
    if (!phone) return bad('Numéro de téléphone invalide.');
    patch.phone = phone;
  }

  // La condition « pas encore de mot de passe » évite qu'un double envoi écrase le premier.
  const { data, error } = await db().from('clients').update(patch).eq('id', res.client.id).is('password_hash', null).select('id');
  if (error) {
    if (error.code === '23505') return bad(`Ce numéro est déjà utilisé par un autre compte. Écris-moi sur Instagram (@${SALON.instagram}).`, 409);
    console.error(error);
    return bad('Erreur, réessaie dans un instant.', 500);
  }
  if (!data?.length) return bad('Ce lien a déjà servi. Connecte-toi avec ton mot de passe.', 410);
  await startSession(res.client.id);
  return NextResponse.json({ ok: true });
}
