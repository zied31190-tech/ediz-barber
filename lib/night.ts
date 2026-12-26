// Nocturne : une soirée qui se termine après minuit (ex : 21:00 -> 01:00).
// Les heures de journée s'arrêtent à 21 h. La soirée est enregistrée comme un bloc « Nocturne » :
// ses créneaux ne sont donc jamais proposés au tarif normal.
import { addDays, parisHM, parisToDate, workDay } from './time.ts';
import { computeSlots, type Interval } from './slots.ts';

export const NIGHT_LABEL = 'Nocturne';
export const NIGHT_START = '21:00';
export const NIGHT_EXTRA = 5; // supplément en euros

// Prestations de la nocturne. Elles sont créées dans la base au premier besoin, « inactives » pour ne pas
// apparaître dans la liste normale (voir lib/night-booking.ts).
export const NIGHT_SERVICES = [
  { name: 'Coupe nocturne', label: 'Coupe', price: 20, durationMin: 30 },
  { name: 'Coupe + barbe nocturne', label: 'Coupe + barbe', price: 25, durationMin: 30 },
];
export const nightService = (name: string) => NIGHT_SERVICES.find((s) => s.name === name) ?? null;

/** Créneaux libres d'une nocturne. `busy` = RDV et pauses (sans le bloc Nocturne lui-même). */
export function nightSlots(start: Date, end: Date, busy: Interval[], now: Date): { date: string; slots: string[] } {
  const slots = computeSlots({ dayStart: start, dayEnd: end, durationMin: 30, busy, now });
  return { date: workDay(start), slots: slots.map(parisHM) };
}

/** Soirée du 30 + "00:30" -> le 31 à 00:30. */
export function nightInstant(date: string, time: string): Date {
  return parisToDate(time < '06:00' ? addDays(date, 1) : date, time);
}
const LATEST_END = '05:00'; // au-delà, c'est sûrement une erreur de saisie

/** Vrai si l'heure de fin tombe après minuit (13:00 -> 01:00, 21:00 -> 00:00). */
export function isOvernight(start: string, end: string): boolean {
  return end < start && end <= LATEST_END;
}

/** Sépare des horaires qui passent minuit : journée normale + nocturne. Renvoie null si on ne passe pas minuit. */
export function splitNight(date: string, start: string, end: string) {
  if (!isOvernight(start, end)) return null;
  const nightStart = start > NIGHT_START ? start : NIGHT_START;
  return {
    // Si on n'ouvre que le soir, la journée est entièrement couverte par le bloc Nocturne.
    dayEnd: start < NIGHT_START ? NIGHT_START : '23:59',
    nightStart,
    startsAt: parisToDate(date, nightStart),
    endsAt: parisToDate(addDays(date, 1), end),
  };
}
