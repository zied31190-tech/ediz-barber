import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin } from '@/lib/admin-api';
import { addDays, parisToDate } from '@/lib/time';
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

  const start = parisToDate(from, '00:00').toISOString();
  const end = parisToDate(addDays(to, 1), '00:00').toISOString();
  const [appts, blocks, days, services] = await Promise.all([
    db().from('appointments').select('*, clients(*), services(*)').neq('status', 'cancelled')
      .gte('starts_at', start).lt('starts_at', end).order('starts_at'),
    db().from('blocks').select('*').gte('starts_at', start).lt('starts_at', end).order('starts_at'),
    db().from('opening_days').select('*').gte('day', from).lte('day', to).order('day'),
    db().from('services').select('*').eq('active', true).order('position'),
  ]);
  return NextResponse.json({
    appointments: appts.data || [],
    blocks: blocks.data || [],
    days: days.data || [],
    services: services.data || [],
  });
}
