// Tout le salon fonctionne à l'heure de Paris.
// En base, les dates sont stockées en UTC (timestamptz) : ces fonctions font la conversion
// et gèrent automatiquement l'heure d'été / l'heure d'hiver.
import { fromZonedTime, formatInTimeZone } from 'date-fns-tz';

export const TZ = 'Europe/Paris';

/** "2026-11-26" + "14:30" (heure de Paris) -> Date (instant précis) */
export function parisToDate(date: string, time: string): Date {
  const t = time.length === 5 ? `${time}:00` : time;
  return fromZonedTime(`${date}T${t}`, TZ);
}

/** Date -> "2026-11-26" (jour à Paris) */
export function parisDay(d: Date): string {
  return formatInTimeZone(d, TZ, 'yyyy-MM-dd');
}

/** Date -> "14:30" (heure à Paris) */
export function parisHM(d: Date): string {
  return formatInTimeZone(d, TZ, 'HH:mm');
}

/** "2026-11-26" -> "2026-11-25" (jour précédent, sans souci de fuseau) */
export function previousDay(date: string): string {
  return addDays(date, -1);
}

/** "2026-11-26" + n jours */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const u = new Date(Date.UTC(y, m - 1, d + n));
  return u.toISOString().slice(0, 10);
}

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** "2026-11-26" -> "jeudi 26 novembre" */
export function frenchDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${JOURS[dow]} ${d} ${MOIS[m - 1]}`;
}

/** "2026-11-26" -> { dow: "jeu", num: 26 } */
export function shortDay(date: string): { dow: string; num: number } {
  const [y, m, d] = date.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { dow: JOURS[dow].slice(0, 3), num: d };
}

/** Une soirée peut finir après minuit : jusqu'à 6 h du matin, on est encore dans la journée de travail de la veille. */
const DAY_CUT = '06:00';
export function isAfterMidnight(d: Date): boolean {
  return parisHM(d) < DAY_CUT;
}

/** Journée de travail : le 31 à 00:30 fait partie de la soirée du 30. */
export function workDay(d: Date): string {
  return isAfterMidnight(d) ? previousDay(parisDay(d)) : parisDay(d);
}

/** Limites d'une journée de travail (6 h -> 6 h le lendemain). */
export function workDayStart(date: string): Date {
  return parisToDate(date, DAY_CUT);
}

/** "mercredi 30 décembre", ou "nuit du 30 au 31 décembre" après minuit (sinon on se tromperait de soir). */
export function dayLabel(d: Date): string {
  const label = frenchDate(parisDay(d));
  if (!isAfterMidnight(d)) return label;
  const [, evening, month] = frenchDate(workDay(d)).split(' ');
  const [, num, nextMonth] = label.split(' ');
  return `nuit du ${evening}${month === nextMonth ? '' : ` ${month}`} au ${num} ${nextMonth}`;
}

/** "21:00" -> "21 h", "01:30" -> "1 h 30" */
export function shortHour(t: string): string {
  const [h, m] = t.split(':');
  return `${Number(h)} h${m === '00' ? '' : ` ${m}`}`;
}
