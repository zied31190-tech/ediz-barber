// Coupe urgente : un créneau ajouté à la main dans l'admin, au tarif urgent.
// Il est enregistré comme un bloc « Coupe urgente » : il n'est donc jamais proposé au tarif normal.
import { parisHM, workDay } from './time.ts';
import { overlaps, type Interval } from './slots.ts';

export const URGENT = { name: 'Coupe urgente', price: 25, durationMin: 30 };
export const URGENT_LEAD_MIN = 15; // réservable jusqu'à 15 min avant

/** Créneaux urgents encore libres, regroupés par journée. `busy` = RDV et pauses (sans les blocs urgents). */
export function urgentSlots(blocks: Interval[], busy: Interval[], now: Date): { date: string; slots: string[] }[] {
  const earliest = now.getTime() + URGENT_LEAD_MIN * 60_000;
  const days = new Map<string, string[]>();
  for (const b of [...blocks].sort((x, y) => x.start.getTime() - y.start.getTime())) {
    if (b.start.getTime() < earliest || busy.some((x) => overlaps(b, x))) continue;
    const day = workDay(b.start);
    days.set(day, [...(days.get(day) ?? []), parisHM(b.start)]);
  }
  return [...days].map(([date, slots]) => ({ date, slots }));
}
