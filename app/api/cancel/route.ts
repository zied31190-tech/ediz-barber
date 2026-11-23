import { NextResponse } from 'next/server';
import { db, AppointmentFull } from '@/lib/supabase';
import { canClientCancel } from '@/lib/reminders';
import { sendMail } from '@/lib/mail';
import { notifyAdmin } from '@/lib/push';
import { parisDay, parisHM, shortDay } from '@/lib/time';

// POST /api/cancel { token } : annulation par le client (jusqu'à 24 h avant)
export async function POST(req: Request) {
  const { token } = await req.json().catch(() => ({}));
  if (typeof token !== 'string' || !/^[0-9a-f-]{36}$/.test(token)) {
    return NextResponse.json({ error: 'Lien invalide.' }, { status: 400 });
  }
  const { data } = await db().from('appointments').select('*, clients(*), services(*)').eq('cancel_token', token).maybeSingle();
  const appt = data as AppointmentFull | null;
  if (!appt || appt.status !== 'booked') return NextResponse.json({ error: 'Ce RDV n’existe pas ou est déjà annulé.' }, { status: 404 });

  const start = new Date(appt.starts_at);
  if (!canClientCancel(start, new Date())) {
    return NextResponse.json({ error: 'Moins de 24 h avant le RDV : contacte-moi directement sur Instagram.' }, { status: 403 });
  }

  await db().from('appointments').update({ status: 'cancelled' }).eq('id', appt.id);

  if (appt.clients.email) {
    try {
      await sendMail('cancelled', {
        firstName: appt.clients.first_name, email: appt.clients.email, serviceName: appt.services.name,
        price: appt.services.price_eur, startsAt: start, endsAt: new Date(appt.ends_at), cancelToken: appt.cancel_token,
      });
    } catch (e) { console.error(e); }
  }
  const d = shortDay(parisDay(start));
  try {
    await notifyAdmin('RDV annulé', `${appt.clients.first_name} ${appt.clients.last_name} · ${d.dow} ${d.num} à ${parisHM(start)}`);
  } catch (e) { console.error(e); }

  return NextResponse.json({ ok: true });
}
