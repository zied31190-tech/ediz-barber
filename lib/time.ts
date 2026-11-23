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
