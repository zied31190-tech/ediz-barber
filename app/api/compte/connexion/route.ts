import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { normalizeEmail } from '@/lib/validate';
import { db } from '@/lib/supabase';
import { clientByEmail, startSession } from '@/lib/client-auth';
import { verifyPassword } from '@/lib/password';

const MAX_FAILURES = 5;
const LOCK_MIN = 15;

// Connexion avec mail + mot de passe (nouveau téléphone, après une déconnexion…). Pas de code.
export async function POST(req: Request) {
  const body = await readJson(req);
  const email = normalizeEmail(String(body.email ?? ''));
  const password = String(body.password ?? '');
  const wrong = NextResponse.json({ error: 'Mail ou mot de passe incorrect.' }, { status: 401 });
  if (!email || !password) return wrong;

  // Petite pause : ralentit quelqu'un qui essaierait des mots de passe au hasard.
  await new Promise((r) => setTimeout(r, 400));

  const client = await clientByEmail(email);
  if (!client) return wrong;
  if (!client.password_hash) {
    // Ancien compte (créé avant les mots de passe) : il doit d'abord en choisir un.
    return NextResponse.json(
      { error: 'Ton compte n’a pas encore de mot de passe. Appuie sur « Mot de passe oublié ? » pour en créer un.' },
      { status: 401 },
    );
  }
  if (client.login_locked_until && new Date(client.login_locked_until) > new Date()) {
    return NextResponse.json(
      { error: `Trop d’essais. Réessaie dans ${LOCK_MIN} minutes, ou utilise « Mot de passe oublié ? ».` },
      { status: 429 },
    );
  }

  if (!(await verifyPassword(password, client.password_hash))) {
    const failures = (client.login_failures ?? 0) + 1;
    const lock = failures >= MAX_FAILURES;
    await db().from('clients').update({
      login_failures: lock ? 0 : failures,
      login_locked_until: lock ? new Date(Date.now() + LOCK_MIN * 60_000).toISOString() : null,
    }).eq('id', client.id);
    return wrong;
  }

  if (client.login_failures || client.login_locked_until) {
    await db().from('clients').update({ login_failures: 0, login_locked_until: null }).eq('id', client.id);
  }
  await startSession(client.id);
  return NextResponse.json({ ok: true });
}
