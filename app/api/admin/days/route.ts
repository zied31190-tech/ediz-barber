import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin, readJson } from '@/lib/admin-api';
import { isDate, isTime } from '@/lib/validate';
import { addDays, parisToDate, workDayStart } from '@/lib/time';
import { NIGHT_LABEL, splitNight } from '@/lib/night';
import { URGENT } from '@/lib/urgent';

/** Blocs « Nocturne » qui commencent ce jour-là, sauf `keep`. */
async function removeNight(date: string, keep?: number) {
  let q = db().from('blocks').delete().eq('label', NIGHT_LABEL)
    .gte('starts_at', parisToDate(date, '00:00').toISOString())
    .lt('starts_at', parisToDate(addDays(date, 1), '00:00').toISOString());
  if (keep !== undefined) q = q.neq('id', keep);
  return q;
}

// POST : ouvrir (ou modifier) une journée { date, start, end }. Fin après minuit = nocturne (voir lib/night.ts).
export async function POST(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const { date, start, end } = await readJson(req);
  if (!isDate(date) || !isTime(start) || !isTime(end) || start === end) {
    return NextResponse.json({ error: 'Horaires invalides' }, { status: 400 });
  }
  const night = splitNight(date, start, end);
  if (!night && end < start) return NextResponse.json({ error: 'Horaires invalides' }, { status: 400 });

  // Le bloc Nocturne d'abord : à aucun moment la soirée n'est réservable au tarif normal.
  let nightId: number | undefined;
  if (night) {
    const { data, error } = await db().from('blocks').insert({
      starts_at: night.startsAt.toISOString(), ends_at: night.endsAt.toISOString(), label: NIGHT_LABEL,
    }).select('id').single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    nightId = data.id;
  }
  const { error } = await db().from('opening_days').upsert({ day: date, start_time: start, end_time: night ? night.dayEnd : end });
  if (error) {
    if (nightId !== undefined) await db().from('blocks').delete().eq('id', nightId);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const old = await removeNight(date, nightId); // ancienne nocturne remplacée ou retirée
  if (old.error) return NextResponse.json({ error: old.error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

// DELETE ?date=2026-11-26 : fermer une journée (les RDV déjà pris restent)
export async function DELETE(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const date = new URL(req.url).searchParams.get('date');
  if (!isDate(date)) return NextResponse.json({ error: 'Date invalide' }, { status: 400 });
  await db().from('opening_days').delete().eq('day', date);
  await removeNight(date);
  // Journée fermée : les créneaux urgents ne doivent plus être réservables.
  await db().from('blocks').delete().eq('label', URGENT.name)
    .gte('starts_at', workDayStart(date).toISOString()).lt('starts_at', workDayStart(addDays(date, 1)).toISOString());
  return NextResponse.json({ ok: true });
}
