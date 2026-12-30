import { db, AppointmentFull } from '@/lib/supabase';
import { icsEvent, icsWrap } from '@/lib/ics';
import { URGENT } from '@/lib/urgent';
import { createHash, timingSafeEqual } from 'node:crypto';

export const dynamic = 'force-dynamic';

// Flux calendrier pour ton iPhone (abonnement en lecture seule).
// Adresse : https://TON-SITE/api/calendar?key=CALENDAR_KEY
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get('key') || '';
  const expected = process.env.CALENDAR_KEY || '';
  const h = (s: string) => createHash('sha256').update(s).digest();
  if (!expected || !timingSafeEqual(h(key), h(expected))) return new Response('Accès refusé', { status: 401 });

  const since = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
  const [{ data: appts }, { data: blocks }] = await Promise.all([
    db().from('appointments').select('*, clients(*), services(*)').eq('status', 'booked').gte('starts_at', since),
    db().from('blocks').select('*').neq('label', URGENT.name).gte('starts_at', since),
  ]);

  const events = [
    ...((appts || []) as AppointmentFull[]).map((a) =>
      icsEvent({
        uid: `rdv-${a.id}@ediz-barber`,
        start: new Date(a.starts_at), end: new Date(a.ends_at),
        title: `${a.is_first_visit ? '🆕 ' : ''}${a.clients.first_name} ${a.clients.last_name} · ${a.services.name}`,
        description: [a.clients.phone, a.clients.email].filter(Boolean).join(' · '),
      }),
    ),
    ...(blocks || []).map((b) =>
      icsEvent({ uid: `pause-${b.id}@ediz-barber`, start: new Date(b.starts_at), end: new Date(b.ends_at), title: b.label }),
    ),
  ];
  return new Response(icsWrap('Ediz Barber – RDV', events), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
