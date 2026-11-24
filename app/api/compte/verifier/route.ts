import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { normalizeEmail } from '@/lib/validate';
import { db } from '@/lib/supabase';
import { checkLoginCode, clientByEmail, setPendingEmail, startSession } from '@/lib/client-auth';

// Étape 2 : vérifie le code. Client connu -> connecté. Nouveau client -> il doit remplir ses infos.
export async function POST(req: Request) {
  const body = await readJson(req);
  const email = normalizeEmail(String(body.email ?? ''));
  const code = String(body.code ?? '').replace(/\D/g, '');
  if (!email || code.length !== 6) return NextResponse.json({ error: 'Tape les 6 chiffres du code.' }, { status: 400 });

  // Petite pause : ralentit quelqu'un qui essaierait des codes au hasard.
  await new Promise((r) => setTimeout(r, 500));
  const res = await checkLoginCode(email, code);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 401 });

  const client = await clientByEmail(email);
  if (client) {
    if (!client.account_at) await db().from('clients').update({ account_at: new Date().toISOString() }).eq('id', client.id);
    await startSession(client.id);
    return NextResponse.json({ status: 'ok' });
  }
  await setPendingEmail(email);
  return NextResponse.json({ status: 'profil' });
}
