import { db } from '@/lib/supabase';
import { TZ, parisDay, parisHM, parisToDate, addDays } from '@/lib/time';
import { formatInTimeZone } from 'date-fns-tz';

export const dynamic = 'force-dynamic';

// Données du widget iPhone « RDV du jour ».
// Route PUBLIQUE, donc volontairement anonyme : heures, prestation et prix seulement.
// Jamais de nom, téléphone, mail ni jeton client ici.
type Row = { starts_at: string; ends_at: string; is_first_visit: boolean; services: { name: string; price_eur: number } | null };

async function dayAppts(day: string) {
  const from = parisToDate(day, '00:00').toISOString();
  const to = parisToDate(addDays(day, 1), '00:00').toISOString();
  const { data, error } = await db()
    .from('appointments')
    .select('starts_at, ends_at, is_first_visit, services(name, price_eur)')
    .eq('status', 'booked')
    .gte('starts_at', from)
    .lt('starts_at', to)
    .order('starts_at');
  if (error) throw error;
  return ((data || []) as unknown as Row[]).map((a) => ({
    start: parisHM(new Date(a.starts_at)),
    end: parisHM(new Date(a.ends_at)),
    startMs: new Date(a.starts_at).getTime(),
    endMs: new Date(a.ends_at).getTime(),
    service: a.services?.name ?? 'RDV',
    price: a.services?.price_eur ?? 0,
    firstVisit: a.is_first_visit,
  }));
}

export async function GET() {
  try {
    const now = new Date();
    const today = parisDay(now);
    const [appts, { data: open }] = await Promise.all([
      dayAppts(today),
      db().from('opening_days').select('start_time, end_time').eq('day', today).maybeSingle(),
    ]);

    // Prochain jour avec des RDV (dans les 14 jours), pour le soir ou les jours de repos.
    let next: { day: string; count: number; first: string; appointments: Awaited<ReturnType<typeof dayAppts>> } | null = null;
    const { data: upcoming } = await db()
      .from('appointments')
      .select('starts_at')
      .eq('status', 'booked')
      .gte('starts_at', parisToDate(addDays(today, 1), '00:00').toISOString())
      .lt('starts_at', parisToDate(addDays(today, 15), '00:00').toISOString())
      .order('starts_at');
    if (upcoming && upcoming.length) {
      const day = parisDay(new Date(upcoming[0].starts_at));
      const same = upcoming.filter((u) => parisDay(new Date(u.starts_at)) === day);
      // Le détail de cette journée (toujours anonyme) : le widget l'affiche quand la journée en cours est finie.
      next = { day, count: same.length, first: parisHM(new Date(same[0].starts_at)), appointments: await dayAppts(day) };
    }

    return Response.json(
      {
        day: today,
        generatedAt: formatInTimeZone(now, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"),
        open: open ? { start: String(open.start_time).slice(0, 5), end: String(open.end_time).slice(0, 5) } : null,
        appointments: appts,
        next,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json({ error: 'indisponible' }, { status: 500 });
  }
}
