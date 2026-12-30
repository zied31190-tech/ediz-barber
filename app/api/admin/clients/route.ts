import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin, readJson } from '@/lib/admin-api';
import { NO_NAME } from '@/lib/booking';
import { ACTIVATION_DAYS, activationToken } from '@/lib/client-auth';
import { sendAccountCreated } from '@/lib/mail';
import { cleanName, normalizeEmail, normalizePhone } from '@/lib/validate';

export const dynamic = 'force-dynamic';

// GET ?q=yanis&banned=1 : liste des clients (avec nombre de RDV et de lapins)
export async function GET(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get('q') || '').trim().replace(/[%,()]/g, '').slice(0, 40);

  let query = db().from('clients').select('*, appointments(status)').order('created_at', { ascending: false }).limit(200);
  if (sp.get('banned') === '1') query = query.eq('banned', true);
  if (q) query = query.or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%`);
  // Total de tous les clients (indépendant de la recherche), sans la fiche partagée « Pause » (ni téléphone ni mail).
  const totalQuery = db().from('clients').select('id', { count: 'exact', head: true })
    .or(`phone.not.is.null,email.not.is.null,first_name.neq.${NO_NAME}`);
  const [{ data, error }, { count, error: countError }] = await Promise.all([query, totalQuery]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const clients = (data || []).map((c) => {
    const appts = (c.appointments || []) as { status: string }[];
    return {
      id: c.id, first_name: c.first_name, last_name: c.last_name, phone: c.phone, email: c.email, banned: c.banned,
      visits: appts.filter((a) => a.status === 'booked').length,
      noShows: appts.filter((a) => a.status === 'no_show').length,
    };
  });
  return NextResponse.json({ clients, total: countError ? null : count });
}

// POST { firstName, lastName?, phone?, email? } : créer un client à la main 
// Avec un mail : le client reçoit « Ton compte est créé » avec un lien pour choisir son mot de passe.
// S'il crée son compte plus tard avec le même téléphone ou mail, le compte est rattaché à cette fiche.
export async function POST(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const body = await readJson(req);
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

  const firstName = cleanName(String(body.firstName ?? ''));
  const rawLast = String(body.lastName ?? '').trim();
  const lastName = rawLast ? cleanName(rawLast) : '';
  const rawPhone = String(body.phone ?? '').trim();
  const rawEmail = String(body.email ?? '').trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  const email = rawEmail ? normalizeEmail(rawEmail) : null;
  if (!firstName) return bad('Indique au moins le prénom.');
  if (lastName === null) return bad('Nom trop long.');
  if (rawPhone && !phone) return bad('Numéro invalide.');
  if (rawEmail && !email) return bad('Mail invalide.');
  // « Pause » sans contact = la fiche partagée des RDV sans nom.
  if (firstName === NO_NAME && !phone && !email) return bad('Ce prénom est réservé aux pauses.');

  // Pas de doublon : on indique la fiche qui existe déjà au lieu de la modifier.
  for (const [col, val, what] of [['phone', phone, 'Ce numéro'], ['email', email, 'Ce mail']] as const) {
    if (!val) continue;
    const { data, error } = await db().from('clients').select('first_name, last_name').eq(col, val).limit(1);
    if (error) return bad('Erreur, réessaie dans un instant.', 500);
    if (data[0]) return bad(`${what} est déjà dans tes clients : ${`${data[0].first_name} ${data[0].last_name}`.trim()}.`, 409);
  }

  const { data: created, error } = await db().from('clients')
    .insert({ first_name: firstName, last_name: lastName, phone, email }).select('id').single();
  if (error) {
    if (error.code === '23505') return bad('Ce numéro est déjà dans tes clients.', 409);
    console.error(error);
    return bad('Erreur, réessaie dans un instant.', 500);
  }
  if (!email) return NextResponse.json({ ok: true, mail: 'none' });
  try {
    await sendAccountCreated(firstName, email, activationToken(created.id, email), ACTIVATION_DAYS);
    return NextResponse.json({ ok: true, mail: 'sent' });
  } catch (e) {
    // La fiche est créée quand même : le client pourra passer par « Mot de passe oublié ? ».
    console.error('Mail de création de compte échoué', e);
    return NextResponse.json({ ok: true, mail: 'failed' });
  }
}

// PATCH { id, banned } : bloquer / débloquer un client
export async function PATCH(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const { id, banned } = await readJson(req);
  if (!Number.isInteger(Number(id)) || typeof banned !== 'boolean') {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  }
  await db().from('clients').update({ banned }).eq('id', Number(id));
  return NextResponse.json({ ok: true });
}
