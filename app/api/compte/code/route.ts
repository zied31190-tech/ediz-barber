import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { normalizeEmail } from '@/lib/validate';
import { createLoginCode, CODE_TTL_MIN } from '@/lib/client-auth';
import { sendLoginCode } from '@/lib/mail';

// Étape 1 de la connexion : envoie un code à 6 chiffres par mail.
export async function POST(req: Request) {
  const body = await readJson(req);
  const email = normalizeEmail(String(body.email ?? ''));
  if (!email) return NextResponse.json({ error: 'Adresse mail invalide.' }, { status: 400 });

  const res = await createLoginCode(email);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 429 });
  try {
    await sendLoginCode(email, res.code, CODE_TTL_MIN);
  } catch (e) {
    console.error('Mail du code échoué', e);
    return NextResponse.json({ error: 'Le mail n’a pas pu partir. Réessaie dans une minute.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, email });
}
