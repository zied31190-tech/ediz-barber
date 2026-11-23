import { db, AppointmentFull } from '@/lib/supabase';
import { SALON } from '@/lib/config';
import { icsEvent, icsWrap } from '@/lib/ics';

// Fichier .ics pour que le client ajoute son RDV à son calendrier
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/.test(token)) return new Response('Introuvable', { status: 404 });
  const { data } = await db().from('appointments').select('*, clients(*), services(*)').eq('cancel_token', token).maybeSingle();
  const a = data as AppointmentFull | null;
  if (!a || a.status !== 'booked') return new Response('Introuvable', { status: 404 });

  const body = icsWrap(`${SALON.name}`, [
    icsEvent({
      uid: `${a.cancel_token}@ediz-barber`,
      start: new Date(a.starts_at), end: new Date(a.ends_at),
      title: `${a.services.name} · ${SALON.name}`,
      location: SALON.city,
      description: `Instagram : @${SALON.instagram}`,
    }),
  ]);
  return new Response(body, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="rdv-ediz-barber.ics"' },
  });
}
