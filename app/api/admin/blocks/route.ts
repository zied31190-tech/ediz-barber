import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin, readJson } from '@/lib/admin-api';
import { isDate, isTime } from '@/lib/validate';
import { addDays, parisToDate } from '@/lib/time';
import { isOvernight } from '@/lib/night';

// Pause qui passe minuit : acceptée seulement le soir (ex : 23:30 -> 00:15).
const overnight = (start: string, end: string) => start >= '18:00' && isOvernight(start, end);

// POST : ajouter une pause { date, start, end, label }
export async function POST(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const { date, start, end, label } = await readJson(req);
  if (!isDate(date) || !isTime(start) || !isTime(end) || (end <= start && !overnight(start, end))) {
    return NextResponse.json({ error: 'Horaires invalides' }, { status: 400 });
  }
  const { error } = await db().from('blocks').insert({
    starts_at: parisToDate(date, start).toISOString(),
    ends_at: parisToDate(end < start ? addDays(date, 1) : date, end).toISOString(),
    label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 40) : 'Pause',
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

// DELETE ?id=3 : supprimer une pause
export async function DELETE(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'id invalide' }, { status: 400 });
  await db().from('blocks').delete().eq('id', id);
  return NextResponse.json({ ok: true });
}
