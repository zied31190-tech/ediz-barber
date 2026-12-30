import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin, readJson } from '@/lib/admin-api';
import { isDate, isTime } from '@/lib/validate';
import { parisToDate } from '@/lib/time';
import { NIGHT_LABEL } from '@/lib/night';
import { URGENT } from '@/lib/urgent';

// POST : ouvrir un créneau « Coupe urgente » { date, time }. Pour le retirer : DELETE /api/admin/blocks?id=
export async function POST(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const { date, time } = await readJson(req);
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
  if (!isDate(date) || !isTime(time)) return fail('Date ou heure invalide.');

  const start = parisToDate(date, time);
  if (start <= new Date()) return fail('Cette heure est déjà passée.');
  const from = start.toISOString();
  const to = new Date(start.getTime() + URGENT.durationMin * 60_000).toISOString();

  const [appts, blocks] = await Promise.all([
    db().from('appointments').select('id').eq('status', 'booked').lt('starts_at', to).gt('ends_at', from).limit(1),
    db().from('blocks').select('label').neq('label', NIGHT_LABEL).lt('starts_at', to).gt('ends_at', from).limit(1),
  ]);
  if (appts.error || blocks.error) return fail('Erreur, réessaie dans un instant.', 500);
  if (appts.data.length) return fail('Tu as déjà un RDV à cette heure-là.', 409);
  if (blocks.data.length) {
    return fail(blocks.data[0].label === URGENT.name
      ? 'Il y a déjà un créneau urgent à cette heure-là.'
      : 'Il y a une pause à cette heure-là. Supprime-la d’abord.', 409);
  }

  const { error } = await db().from('blocks').insert({ starts_at: from, ends_at: to, label: URGENT.name });
  if (error) return fail(error.message, 500);
  return NextResponse.json({ ok: true });
}
