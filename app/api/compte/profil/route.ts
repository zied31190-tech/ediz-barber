import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { cleanName, normalizePhone } from '@/lib/validate';
import { db, Client } from '@/lib/supabase';
import { clientByEmail, pendingEmail, startSession } from '@/lib/client-auth';
import { SALON } from '@/lib/config';

// Étape 3 (nouveau client seulement) : prénom, nom, téléphone. Le mail a déjà été vérifié par le code.
export async function POST(req: Request) {
  const email = await pendingEmail();
  if (!email) return NextResponse.json({ error: 'Session expirée, reconnecte-toi.' }, { status: 401 });

  const body = await readJson(req);
  const firstName = cleanName(String(body.firstName ?? ''));
  const lastName = cleanName(String(body.lastName ?? ''));
  const phone = normalizePhone(String(body.phone ?? ''));
  if (!firstName || !lastName) return NextResponse.json({ error: 'Indique ton prénom et ton nom.' }, { status: 400 });
  if (!phone) return NextResponse.json({ error: 'Numéro de téléphone invalide.' }, { status: 400 });

  const now = new Date().toISOString();
  let client: Client | null = await clientByEmail(email); // déjà créé entre-temps (double clic) ?

  if (!client) {
    const { data: byPhone } = await db().from('clients').select('*').eq('phone', phone).maybeSingle();
    if (byPhone && byPhone.email && byPhone.email !== email) {
      // Ce numéro appartient déjà à un compte avec un autre mail : on ne laisse pas quelqu'un s'en emparer.
      return NextResponse.json(
        { error: `Ce numéro est déjà utilisé avec une autre adresse mail. Connecte-toi avec celle-ci, ou écris-moi sur Instagram (@${SALON.instagram}).` },
        { status: 409 },
      );
    }
    if (byPhone) {
      // Client déjà venu (RDV ajouté à la main, sans mail) : on lui rattache son compte.
      const { data } = await db().from('clients')
        .update({ first_name: firstName, last_name: lastName, email, account_at: now })
        .eq('id', byPhone.id).select().single();
      client = data as Client;
    } else {
      const { data, error } = await db().from('clients')
        .insert({ first_name: firstName, last_name: lastName, phone, email, account_at: now })
        .select().single();
      if (error) {
        console.error(error);
        return NextResponse.json({ error: 'Erreur, réessaie dans un instant.' }, { status: 500 });
      }
      client = data as Client;
    }
  }
  await startSession(client!.id);
  return NextResponse.json({ ok: true });
}
