import 'server-only';
import { NextResponse } from 'next/server';
import { createLoginCode, setPending, CODE_TTL_MIN, PendingSignup } from './client-auth';
import { sendLoginCode } from './mail';

/** Envoie le code de vérification et met la demande en attente. Renvoie une réponse d'erreur, ou null si tout va bien. */
export async function sendVerification(pending: PendingSignup): Promise<NextResponse | null> {
  const res = await createLoginCode(pending.email);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 429 });
  try {
    await sendLoginCode(pending.email, res.code, CODE_TTL_MIN);
  } catch (e) {
    console.error('Mail du code échoué', e);
    return NextResponse.json({ error: 'Le mail n’a pas pu partir. Réessaie dans une minute.' }, { status: 500 });
  }
  await setPending(pending);
  return null;
}
