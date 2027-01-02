import { db } from '@/lib/supabase';
import { TZ, parisHM, workDay, workDayStart, addDays } from '@/lib/time';
import { NIGHT_LABEL } from '@/lib/night';
import { URGENT } from '@/lib/urgent';
import { splitRows, type WidgetRow } from '@/lib/widget';
import { formatInTimeZone } from 'date-fns-tz';

export const dynamic = 'force-dynamic';

// Données du widget iPhone « RDV du jour ».
// Route PUBLIQUE, donc volontairement anonyme : heures, prestation et prix seulement.
// Jamais de nom, téléphone, mail ni jeton client ici.
const span = (x: { starts_at: string; ends_at: string }) => ({
  start: parisHM(new Date(x.starts_at)),
  end: parisHM(new Date(x.ends_at)),
  startMs: new Date(x.starts_at).getTime(),
  endMs: new Date(x.ends_at).getTime(),
});

// Une journée : les vrais RDV d'un côté, les pauses de l'autre (sans prix, jamais comptées).
// Le nom et le contact sont lus seulement pour reconnaître les pauses, ils ne sortent pas d'ici.
async function dayPlan(day: string) {
  const from = workDayStart(day).toISOString();
  const to = workDayStart(addDays(day, 1)).toISOString();
  const [rows, blocks] = await Promise.all([
    db().from('appointments')
      .select('starts_at, ends_at, is_first_visit, services(name, price_eur), clients(first_name, phone, email)')
      .eq('status', 'booked').gte('starts_at', from).lt('starts_at', to).order('starts_at'),
    db().from('blocks').select('starts_at, ends_at')
      .neq('label', NIGHT_LABEL).neq('label', URGENT.name).gte('starts_at', from).lt('starts_at', to),
  ]);
  if (rows.error) throw rows.error;
  if (blocks.error) throw blocks.error;
  const { appts, pauses } = splitRows((rows.data || []) as unknown as WidgetRow[]);
  return {
    appointments: appts.map((a) => ({
      ...span(a),
      service: a.services?.name ?? 'RDV',
      price: a.services?.price_eur ?? 0,
      firstVisit: a.is_first_visit,
    })),
    breaks: [...pauses, ...(blocks.data || [])].map(span).sort((x, y) => x.startMs - y.startMs),
  };
}

export async function GET() {
  try {
    const now = new Date();
    const today = workDay(now);
    const [plan, { data: open }] = await Promise.all([
      dayPlan(today),
      db().from('opening_days').select('start_time, end_time').eq('day', today).maybeSingle(),
    ]);

    // Prochain jour avec des RDV (dans les 14 jours), pour le soir ou les jours de repos.
    let next: ({ day: string; count: number; first: string } & Awaited<ReturnType<typeof dayPlan>>) | null = null;
    const { data: upcoming } = await db()
      .from('appointments')
      .select('starts_at, ends_at, is_first_visit, services(name, price_eur), clients(first_name, phone, email)')
      .eq('status', 'booked')
      .gte('starts_at', workDayStart(addDays(today, 1)).toISOString())
      .lt('starts_at', workDayStart(addDays(today, 15)).toISOString())
      .order('starts_at');
    // Une journée qui n'a que des pauses n'est pas une journée avec des clients.
    const real = splitRows((upcoming || []) as unknown as WidgetRow[]).appts;
    if (real.length) {
      const day = workDay(new Date(real[0].starts_at));
      const same = real.filter((u) => workDay(new Date(u.starts_at)) === day);
      // Le détail de cette journée (toujours anonyme) : le widget l'affiche quand la journée en cours est finie.
      next = { day, count: same.length, first: parisHM(new Date(same[0].starts_at)), ...(await dayPlan(day)) };
    }

    return Response.json(
      {
        day: today,
        generatedAt: formatInTimeZone(now, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"),
        open: open ? { start: String(open.start_time).slice(0, 5), end: String(open.end_time).slice(0, 5) } : null,
        ...plan,
        next,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json({ error: 'indisponible' }, { status: 500 });
  }
}
