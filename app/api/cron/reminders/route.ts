import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { db, AppointmentFull } from '@/lib/supabase';
import { shouldSendEve, shouldSend3h } from '@/lib/reminders';
import { sendMail } from '@/lib/mail';
import { notifyClient } from '@/lib/push';
import { dayLabel, isAfterMidnight, parisHM } from '@/lib/time';
import { SALON } from '@/lib/config';

export const dynamic = 'force-dynamic';

// Appelé toutes les 10 minutes par Supabase (voir supabase/cron.sql).
// Envoie les rappels qui sont dus et les marque comme envoyés pour ne jamais les envoyer deux fois.
export async function GET(req: Request) {
  const auth = req.headers.get('authorization') || '';
  const expected = `Bearer ${process.env.CRON_SECRET || ''}`;
  const h = (s: string) => createHash('sha256').update(s).digest();
  if (!process.env.CRON_SECRET || !timingSafeEqual(h(auth), h(expected))) {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 401 });
  }

  const now = new Date();
  // On ne regarde que les RDV des 2 prochains jours pas encore rappelés.
  const { data } = await db()
    .from('appointments')
    .select('*, clients(*), services(*)')
    .eq('status', 'booked')
    .gt('starts_at', now.toISOString())
    .lt('starts_at', new Date(now.getTime() + 48 * 3600_000).toISOString())
    .or('reminder_eve_sent.eq.false,reminder_3h_sent.eq.false');

  let sent = 0;
  for (const a of (data || []) as AppointmentFull[]) {
    const r = { starts_at: new Date(a.starts_at), created_at: new Date(a.created_at) };
    const mail = a.clients.email
      ? {
          firstName: a.clients.first_name, email: a.clients.email, serviceName: a.services.name,
          price: a.services.price_eur, startsAt: r.starts_at, endsAt: new Date(a.ends_at), cancelToken: a.cancel_token,
        }
      : null;

    for (const kind of ['eve', '3h'] as const) {
      const col = kind === 'eve' ? 'reminder_eve_sent' : 'reminder_3h_sent';
      if (a[col]) continue;
      const due = kind === 'eve' ? shouldSendEve(r, now) : shouldSend3h(r, now);
      if (!due) continue;
      // On marque d'abord comme envoyé (évite un double envoi si deux appels se croisent).
      const { data: claimed } = await db().from('appointments').update({ [col]: true }).eq('id', a.id).eq(col, false).select('id');
      if (!claimed || claimed.length === 0) continue;

      // Notification sur le téléphone du client (s'il l'a activée). Un échec n'empêche pas le mail.
      const hour = parisHM(r.starts_at);
      const late = isAfterMidnight(r.starts_at);
      try {
        await notifyClient(
          a.clients.id,
          kind === 'eve'
            ? `Rappel : ${late ? dayLabel(r.starts_at) : 'demain'} à ${hour}`
            : `Rappel : ${late ? 'cette nuit' : "aujourd'hui"} à ${hour}`,
          `${a.services.name} chez ${SALON.name}. Merci d'arriver à l'heure !`,
          `/rdv/${a.cancel_token}`,
        );
      } catch (e) { console.error('Notif client échouée', a.id, e); }

      if (!mail) continue;
      try {
        await sendMail(kind, mail);
        sent++;
      } catch (e) {
        console.error('Rappel échoué', a.id, e);
        await db().from('appointments').update({ [col]: false }).eq('id', a.id); // on réessaiera au prochain passage
      }
    }
  }
  return NextResponse.json({ ok: true, sent });
}
