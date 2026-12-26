// Nocturne : une soirée qui se termine après minuit (ex : 21:00 -> 01:00).
// Les heures de journée s'arrêtent à 21 h. La soirée est enregistrée comme un bloc « Nocturne » :
// ses créneaux ne sont donc jamais proposés au tarif normal.
import { addDays, parisToDate } from './time.ts';

export const NIGHT_LABEL = 'Nocturne';
export const NIGHT_START = '21:00';
const LATEST_END = '06:00'; // au-delà, c'est sûrement une erreur de saisie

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
