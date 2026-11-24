import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { cleanName, normalizeEmail, normalizePhone } from '@/lib/validate';
import { db } from '@/lib/supabase';
import { clientByEmail } from '@/lib/client-auth';
import { hashPassword, passwordError } from '@/lib/password';
import { sendVerification } from '@/lib/account';
import { SALON } from '@/lib/config';

// Création de compte, étape 1 : on vérifie les infos puis on envoie un code au mail indiqué.
// Le compte n'est créé qu'une fois le code validé (/api/compte/verifier).
export async function POST(req: Request) {
  const body = await readJson(req);
  const firstName = cleanName(String(body.firstName ?? ''));
  const lastName = cleanName(String(body.lastName ?? ''));
  const phone = normalizePhone(String(body.phone ?? ''));
  const email = normalizeEmail(String(body.email ?? ''));
  const password = String(body.password ?? '');
  if (!firstName || !lastName) return NextResponse.json({ error: 'Indique ton prénom et ton nom.' }, { status: 400 });
  if (!phone) return NextResponse.json({ error: 'Numéro de téléphone invalide.' }, { status: 400 });
  if (!email) return NextResponse.json({ error: 'Adresse mail invalide.' }, { status: 400 });
  const pwdErr = passwordError(password);
  if (pwdErr) return NextResponse.json({ error: pwdErr }, { status: 400 });

  const byEmail = await clientByEmail(email);
  if (byEmail?.password_hash) {
    return NextResponse.json({ error: 'Ce mail a déjà un compte. Connecte-toi avec ton mot de passe.', status: 'exists' }, { status: 409 });
  }
  const { data: byPhone } = await db().from('clients').select('id, email').eq('phone', phone).maybeSingle();
  if (byPhone && byPhone.email && byPhone.email !== email) {
    return NextResponse.json(
      { error: `Ce numéro est déjà utilisé avec une autre adresse mail. Connecte-toi avec celle-ci, ou écris-moi sur Instagram (@${SALON.instagram}).` },
      { status: 409 },
    );
  }

  const err = await sendVerification({ kind: 'signup', email, firstName, lastName, phone, passwordHash: await hashPassword(password) });
  if (err) return err;
  return NextResponse.json({ ok: true, email });
}
