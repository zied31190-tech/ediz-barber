import 'server-only';
import { db, Service } from './supabase';
import { NIGHT_LABEL, NIGHT_SERVICES, nightSlots } from './night.ts';
import { parisHM } from './time.ts';

export type NightOpening = { date: string; start: string; end: string; slots: string[] };

/** Nocturnes à venir avec leurs créneaux libres (les pauses et les RDV sont retirés). */
export async function nightOpenings(now = new Date()): Promise<NightOpening[]> {
  const { data: nights, error } = await db().from('blocks').select('starts_at, ends_at')
    .eq('label', NIGHT_LABEL).gt('ends_at', now.toISOString()).order('starts_at');
  if (error) throw error;
  if (!nights || nights.length === 0) return [];

  const from = nights[0].starts_at;
  const to = nights[nights.length - 1].ends_at;
  const [appts, blocks] = await Promise.all([
    db().from('appointments').select('starts_at, ends_at').eq('status', 'booked').lt('starts_at', to).gt('ends_at', from),
    db().from('blocks').select('starts_at, ends_at').neq('label', NIGHT_LABEL).lt('starts_at', to).gt('ends_at', from),
  ]);
  if (appts.error) throw appts.error;
  if (blocks.error) throw blocks.error;
  const busy = [...appts.data, ...blocks.data].map((b) => ({ start: new Date(b.starts_at), end: new Date(b.ends_at) }));

  return nights.map((n) => {
    const start = new Date(n.starts_at), end = new Date(n.ends_at);
    return { ...nightSlots(start, end, busy, now), start: parisHM(start), end: parisHM(end) };
  });
}

/** Prestations nocturnes en base (créées la première fois). */
export async function nightServices(): Promise<Service[]> {
  const names = NIGHT_SERVICES.map((s) => s.name);
  const load = async () => {
    const { data, error } = await db().from('services').select('*').in('name', names).order('id');
    if (error) throw error;
    // Le plus ancien pour chaque nom, dans l'ordre d'affichage.
    return names.map((n) => (data as Service[]).find((s) => s.name === n));
  };
  let found = await load();
  const missing = NIGHT_SERVICES.filter((_, i) => !found[i]);
  if (missing.length) {
    const { error } = await db().from('services').insert(missing.map((s) => ({
      name: s.name, duration_min: s.durationMin, price_eur: s.price, position: 100, active: false,
    })));
    if (error) throw error;
    found = await load();
  }
  return found.filter((s): s is Service => !!s);
}
