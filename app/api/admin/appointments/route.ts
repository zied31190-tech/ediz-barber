import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin, readJson } from '@/lib/admin-api';
import { bookByAdmin } from '@/lib/booking';

// POST : ajouter un RDV à la main
export async function POST(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const res = await bookByAdmin(await readJson(req));
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ ok: true });
}

// PATCH { id, action: 'cancel' | 'no_show' | 'restore' }
//  - cancel : annule le RDV (libère le créneau)
//  - no_show : "lapin" -> le RDV est marqué absent ET le client est bloqué
//  - restore : annule un "lapin" marqué par erreur
export async function PATCH(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const { id, action } = await readJson(req);
  const apptId = Number(id);
  if (!Number.isInteger(apptId)) return NextResponse.json({ error: 'id invalide' }, { status: 400 });

  const { data: appt } = await db().from('appointments').select('id, client_id').eq('id', apptId).maybeSingle();
  if (!appt) return NextResponse.json({ error: 'RDV introuvable' }, { status: 404 });

  if (action === 'cancel') {
    await db().from('appointments').update({ status: 'cancelled' }).eq('id', apptId);
  } else if (action === 'no_show') {
    await db().from('appointments').update({ status: 'no_show' }).eq('id', apptId);
    await db().from('clients').update({ banned: true }).eq('id', appt.client_id);
  } else if (action === 'restore') {
    const { error } = await db().from('appointments').update({ status: 'booked' }).eq('id', apptId);
    if (error) return NextResponse.json({ error: 'Impossible : le créneau est déjà repris.' }, { status: 409 });
    await db().from('clients').update({ banned: false }).eq('id', appt.client_id);
  } else {
    return NextResponse.json({ error: 'Action inconnue' }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
