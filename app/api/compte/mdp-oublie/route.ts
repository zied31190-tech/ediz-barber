import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { normalizeEmail } from '@/lib/validate';
import { clientByEmail } from '@/lib/client-auth';
import { hashPassword, passwordError } from '@/lib/password';
import { sendVerification } from '@/lib/account';

// Mot de passe oublié (ou ancien compte sans mot de passe) : le client choisit un nouveau mot de passe,
// on envoie un code à son mail ; le mot de passe n'est changé qu'une fois le code validé.
export async function POST(req: Request) {
  const body = await readJson(req);
  const email = normalizeEmail(String(body.email ?? ''));
  const password = String(body.password ?? '');
  if (!email) return NextResponse.json({ error: 'Adresse mail invalide.' }, { status: 400 });
  const pwdErr = passwordError(password);
  if (pwdErr) return NextResponse.json({ error: pwdErr }, { status: 400 });

  const client = await clientByEmail(email);
  if (!client) {
    return NextResponse.json({ error: 'Aucun compte avec ce mail. Crée ton compte.', status: 'unknown' }, { status: 404 });
  }
  const err = await sendVerification({ kind: 'reset', email, passwordHash: await hashPassword(password) });
  if (err) return err;
  return NextResponse.json({ ok: true, email });
}
