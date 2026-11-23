import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin, readJson } from '@/lib/admin-api';
import { isDate, isTime } from '@/lib/validate';

// POST : ouvrir (ou modifier) une journée { date, start, end }
export async function POST(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const { date, start, end } = await readJson(req);
  if (!isDate(date) || !isTime(start) || !isTime(end) || end <= start) {
    return NextResponse.json({ error: 'Horaires invalides' }, { status: 400 });
  }
  const { error } = await db().from('opening_days').upsert({ day: date, start_time: start, end_time: end });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

// DELETE ?date=2026-11-26 : fermer une journée (les RDV déjà pris restent)
export async function DELETE(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const date = new URL(req.url).searchParams.get('date');
  if (!isDate(date)) return NextResponse.json({ error: 'Date invalide' }, { status: 400 });
  await db().from('opening_days').delete().eq('day', date);
  return NextResponse.json({ ok: true });
}
