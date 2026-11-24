import { NextResponse } from 'next/server';
import { readJson } from '@/lib/admin-api';
import { cleanName, normalizeEmail, normalizePhone } from '@/lib/validate';
import { db, Client } from '@/lib/supabase';
import { clientByEmail, startSession } from '@/lib/client-auth';
import { SALON } from '@/lib/config';

// Création de compte / reconnexion, sans code :
// - mail inconnu                       -> on crée le compte (ou on rattache un client déjà venu, retrouvé par son numéro)
// - mail connu + même téléphone        -> on reconnecte (nouveau téléphone, cookies effacés…)
// - mail connu + autre téléphone       -> refusé : on ne laisse pas quelqu'un entrer dans le compte d'un autre
// - téléphone déjà lié à un autre mail -> refusé, pour la même raison
export async function POST(req: Request) {
  const body = await readJson(req);
  const firstName = cleanName(String(body.firstName ?? ''));
  const lastName = cleanName(String(body.lastName ?? ''));
  const phone = normalizePhone(String(body.phone ?? ''));
  const email = normalizeEmail(String(body.email ?? ''));
  if (!firstName || !lastName) return NextResponse.json({ error: 'Indique ton prénom et ton nom.' }, { status: 400 });
  if (!phone) return NextResponse.json({ error: 'Numéro de téléphone invalide.' }, { status: 400 });
  if (!email) return NextResponse.json({ error: 'Adresse mail invalide.' }, { status: 400 });

  // Petite pause : ralentit quelqu'un qui essaierait des numéros au hasard sur le mail d'un autre.
  await new Promise((r) => setTimeout(r, 400));

  const now = new Date().toISOString();
  const contact = `écris-moi sur Instagram (@${SALON.instagram})`;

  // 1) Ce mail a déjà un compte
  const byEmail = await clientByEmail(email);
  if (byEmail) {
    if (!byEmail.phone) {
      // Client ajouté à la main avec un mail mais sans numéro : on complète sa fiche si le numéro est libre.
      const { data: taken } = await db().from('clients').select('id').eq('phone', phone).maybeSingle();
      if (!taken) {
        await db().from('clients').update({ phone }).eq('id', byEmail.id);
        byEmail.phone = phone;
      }
    }
    if (byEmail.phone !== phone) {
      return NextResponse.json(
        { error: `Ce mail est déjà utilisé avec un autre numéro. Mets le numéro que tu avais donné la première fois, ou ${contact}.` },
        { status: 409 },
      );
    }
    if (!byEmail.account_at) await db().from('clients').update({ account_at: now }).eq('id', byEmail.id);
    await startSession(byEmail.id);
    return NextResponse.json({ ok: true, status: 'reconnecte' });
  }

  // 2) Mail inconnu : ce numéro est-il déjà connu ?
  const { data: byPhone } = await db().from('clients').select('*').eq('phone', phone).maybeSingle();
  let client: Client;
  if (byPhone && byPhone.email && byPhone.email !== email) {
    return NextResponse.json(
      { error: `Ce numéro est déjà utilisé avec une autre adresse mail. Mets celle-ci, ou ${contact}.` },
      { status: 409 },
    );
  }
  if (byPhone) {
    // Client déjà venu (RDV ajouté à la main, sans mail) : on lui rattache son compte.
    const { data, error } = await db().from('clients')
      .update({ first_name: firstName, last_name: lastName, email, account_at: now })
      .eq('id', byPhone.id).select().single();
    if (error) {
      console.error(error);
      return NextResponse.json({ error: 'Erreur, réessaie dans un instant.' }, { status: 500 });
    }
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
  await startSession(client.id);
  return NextResponse.json({ ok: true, status: 'cree' });
}
