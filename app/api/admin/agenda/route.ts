import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin } from '@/lib/admin-api';
import { addDays, workDayStart } from '@/lib/time';
import { nightServices } from '@/lib/night-booking';
import { urgentService } from '@/lib/urgent-booking';
import { isDate } from '@/lib/validate';

export const dynamic = 'force-dynamic';

// GET /api/admin/agenda?from=2026-11-23&to=2026-11-29 (to inclus)
export async function GET(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const sp = new URL(req.url).searchParams;
  const from = sp.get('from');
  const to = sp.get('to');
  if (!isDate(from) || !isDate(to)) return NextResponse.json({ error: 'Dates invalides' }, { status: 400 });

  const start = workDayStart(from).toISOString();
  const end = workDayStart(addDays(to, 1)).toISOString();
  // Journées de 6 h à 6 h : un RDV à 00:30 reste dans la soirée de la veille.
  const [appts, blocks, days, services, night, urgent] = await Promise.all([
    db().from('appointments').select('*, clients(*), services(*)').neq('status', 'cancelled')
      .gte('starts_at', start).lt('starts_at', end).order('starts_at'),
    db().from('blocks').select('*').gte('starts_at', start).lt('starts_at', end).order('starts_at'),
    db().from('opening_days').select('*').gte('day', from).lte('day', to).order('day'),
    db().from('services').select('*').eq('active', true).order('position'),
    nightServices().catch(() => []),
    urgentService().then((s) => [s]).catch(() => []),
  ]);
  return NextResponse.json({
    appointments: appts.data || [],
    blocks: blocks.data || [],
    days: days.data || [],
    services: [...(services.data || []), ...night, ...urgent],
  });
}
