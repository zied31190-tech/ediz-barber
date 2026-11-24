import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { db, Client } from '@/lib/supabase';
import { checkLoginCode, clientByEmail, getPending, startSession } from '@/lib/client-auth';
import { SALON } from '@/lib/config';

// Étape 2 (création de compte ou mot de passe oublié) : vérifie le code reçu par mail,
// puis crée le compte / change le mot de passe et connecte le client.
export async function POST(req: Request) {
  const pending = await getPending();
  if (!pending) return NextResponse.json({ error: 'Session expirée, recommence.', status: 'expired' }, { status: 401 });

  const body = await readJson(req);
  const code = String(body.code ?? '').replace(/\D/g, '');
  if (code.length !== 6) return NextResponse.json({ error: 'Tape les 6 chiffres du code.' }, { status: 400 });

  // Petite pause : ralentit quelqu'un qui essaierait des codes au hasard.
  await new Promise((r) => setTimeout(r, 500));
  const res = await checkLoginCode(pending.email, code);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 401 });

  const now = new Date().toISOString();
  const unlock = { login_failures: 0, login_locked_until: null };
  const existing = await clientByEmail(pending.email);

  if (pending.kind === 'reset') {
    if (!existing) return NextResponse.json({ error: 'Aucun compte avec ce mail.' }, { status: 404 });
    await db().from('clients')
      .update({ password_hash: pending.passwordHash, account_at: existing.account_at ?? now, ...unlock })
      .eq('id', existing.id);
    await startSession(existing.id);
    return NextResponse.json({ ok: true });
  }

  // Création de compte
  let client: Client;
  if (existing) {
    // Client déjà connu avec ce mail (ancien compte sans mot de passe) : on lui donne son mot de passe.
    const patch: Record<string, unknown> = { password_hash: pending.passwordHash, account_at: existing.account_at ?? now, ...unlock };
    if (!existing.phone) patch.phone = pending.phone;
    const { data, error } = await db().from('clients').update(patch).eq('id', existing.id).select().single();
    if (error) {
      console.error(error);
      return NextResponse.json({ error: 'Erreur, réessaie dans un instant.' }, { status: 500 });
    }
    client = data as Client;
  } else {
    const { data: byPhone } = await db().from('clients').select('*').eq('phone', pending.phone).maybeSingle();
    if (byPhone && byPhone.email && byPhone.email !== pending.email) {
      return NextResponse.json(
        { error: `Ce numéro est déjà utilisé avec une autre adresse mail. Écris-moi sur Instagram (@${SALON.instagram}).` },
        { status: 409 },
      );
    }
    const fields = {
      first_name: pending.firstName,
      last_name: pending.lastName,
      email: pending.email,
      password_hash: pending.passwordHash,
      account_at: now,
    };
    // Client déjà venu (RDV ajouté à la main, sans mail) : on rattache le compte à sa fiche.
    const { data, error } = byPhone
      ? await db().from('clients').update(fields).eq('id', byPhone.id).select().single()
      : await db().from('clients').insert({ ...fields, phone: pending.phone }).select().single();
    if (error) {
      console.error(error);
      return NextResponse.json({ error: 'Erreur, réessaie dans un instant.' }, { status: 500 });
    }
    client = data as Client;
  }
  await startSession(client.id);
  return NextResponse.json({ ok: true });
}
