import 'server-only';
import { db, Service } from './supabase';
import { NIGHT_LABEL } from './night.ts';
import { URGENT, urgentSlots } from './urgent.ts';

const interval = (b: { starts_at: string; ends_at: string }) => ({ start: new Date(b.starts_at), end: new Date(b.ends_at) });

/** Créneaux urgents à venir encore libres. Si le RDV est annulé, le créneau redevient libre tout seul. */
export async function urgentOpenings(now = new Date()): Promise<{ date: string; slots: string[] }[]> {
  const { data: blocks, error } = await db().from('blocks').select('starts_at, ends_at')
    .eq('label', URGENT.name).gt('starts_at', now.toISOString()).order('starts_at');
  if (error) throw error;
  if (!blocks || blocks.length === 0) return [];

  const from = blocks[0].starts_at;
  const to = blocks[blocks.length - 1].ends_at;
  const [appts, pauses] = await Promise.all([
    db().from('appointments').select('starts_at, ends_at').eq('status', 'booked').lt('starts_at', to).gt('ends_at', from),
    db().from('blocks').select('starts_at, ends_at').neq('label', URGENT.name).neq('label', NIGHT_LABEL)
      .lt('starts_at', to).gt('ends_at', from),
  ]);
  if (appts.error) throw appts.error;
  if (pauses.error) throw pauses.error;
  return urgentSlots(blocks.map(interval), [...appts.data, ...pauses.data].map(interval), now);
}

/** Prestation « Coupe urgente » en base (créée la première fois, « inactive » pour rester hors de la liste normale). */
export async function urgentService(): Promise<Service> {
  const load = async () => {
    const { data, error } = await db().from('services').select('*').eq('name', URGENT.name).order('id').limit(1);
    if (error) throw error;
    return data[0] as Service | undefined;
  };
  const found = await load();
  if (found) return found;
  const { error } = await db().from('services').insert({
    name: URGENT.name, duration_min: URGENT.durationMin, price_eur: URGENT.price, position: 110, active: false,
  });
  if (error) throw error;
  return (await load())!;
}
