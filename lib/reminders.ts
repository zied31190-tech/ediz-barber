// Règles d'envoi des rappels (fonctions pures, testées dans tests/).
//  - Rappel de la veille : à partir de 21 h la veille du RDV.
//    Nocturne après minuit : la veille de la soirée (soirée du 30 -> rappel le 29 à 21 h).
//    Pas envoyé si le client a réservé après 21 h la veille (ou le jour même).
//  - Rappel 3 h avant : à partir de 3 h avant le RDV.
//    Pas envoyé si le client a réservé moins de 3 h avant.
import { parisToDate, previousDay, workDay } from './time.ts';

export const EVE_HOUR = '21:00';
const H3 = 3 * 60 * 60_000;

export type ReminderAppt = { starts_at: Date; created_at: Date };

export function eveReminderTime(startsAt: Date): Date {
  return parisToDate(previousDay(workDay(startsAt)), EVE_HOUR);
}

export function shouldSendEve(a: ReminderAppt, now: Date): boolean {
  const eve = eveReminderTime(a.starts_at);
  const threeHoursBefore = a.starts_at.getTime() - H3;
  return (
    now >= eve &&
    now.getTime() < threeHoursBefore && // trop tard : le rappel 3 h prend le relais
    a.created_at < eve
  );
}

export function shouldSend3h(a: ReminderAppt, now: Date): boolean {
  const threeHoursBefore = a.starts_at.getTime() - H3;
  return (
    now.getTime() >= threeHoursBefore &&
    now < a.starts_at &&
    a.created_at.getTime() < threeHoursBefore
  );
}
