import { urgentSlots } from '../lib/urgent.ts';
// Tests de la logique "sensible" : créneaux, rappels, annulation, fuseau horaire.
// Lancer avec : npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeSlots } from '../lib/slots.ts';
import { shouldSendEve, shouldSend3h, eveReminderTime } from '../lib/reminders.ts';
import { nightInstant, nightSlots, splitNight } from '../lib/night.ts';
import { parisToDate, parisHM, parisDay, workDay, dayLabel } from '../lib/time.ts';

const P = parisToDate;

test('heure de Paris : hiver UTC+1 et été UTC+2', () => {
  assert.equal(P('2026-11-26', '14:00').toISOString(), '2026-11-26T13:00:00.000Z');
  assert.equal(P('2026-07-10', '14:00').toISOString(), '2026-07-10T12:00:00.000Z');
});

test('créneaux : journée 14h-16h, coupe 30 min, RDV à 14h30 et pause 15h30', () => {
  const slots = computeSlots({
    dayStart: P('2026-11-26', '14:00'), dayEnd: P('2026-11-26', '16:00'), durationMin: 30,
    busy: [
      { start: P('2026-11-26', '14:30'), end: P('2026-11-26', '15:00') },
      { start: P('2026-11-26', '15:30'), end: P('2026-11-26', '16:00') },
    ],
    now: P('2026-11-25', '10:00'),
  });
  assert.deepEqual(slots.map(parisHM), ['14:00', '15:00']);
});

test('créneaux : teinture 2 h ne déborde pas sur un RDV ni après la fermeture', () => {
  const slots = computeSlots({
    dayStart: P('2026-11-26', '14:00'), dayEnd: P('2026-11-26', '19:00'), durationMin: 120,
    busy: [{ start: P('2026-11-26', '16:30'), end: P('2026-11-26', '17:00') }],
    now: P('2026-11-25', '10:00'),
  });
  assert.deepEqual(slots.map(parisHM), ['14:00', '14:30', '17:00']);
});

test("créneaux : pas de réservation moins d'1 h à l'avance", () => {
  const slots = computeSlots({
    dayStart: P('2026-11-26', '14:00'), dayEnd: P('2026-11-26', '16:00'), durationMin: 30, busy: [],
    now: P('2026-11-26', '14:10'),
  });
  assert.deepEqual(slots.map(parisHM), ['15:30']);
});

test('rappel de la veille : 21 h la veille (y compris au changement d’heure)', () => {
  assert.equal(parisHM(eveReminderTime(P('2026-11-26', '10:00'))), '21:00');
  assert.equal(parisDay(eveReminderTime(P('2026-11-26', '10:00'))), '2026-11-25');
  // Passage à l'heure d'hiver le 25/10/2026 : RDV le 26, rappel le 25 à 21 h (heure d'hiver)
  assert.equal(eveReminderTime(P('2026-10-26', '15:00')).toISOString(), '2026-10-25T20:00:00.000Z');
});

test('rappel de la veille : envoyé à 21 h, pas avant, pas si réservé après 21 h', () => {
  const a = { starts_at: P('2026-11-26', '15:00'), created_at: P('2026-11-20', '12:00') };
  assert.equal(shouldSendEve(a, P('2026-11-25', '20:50')), false);
  assert.equal(shouldSendEve(a, P('2026-11-25', '21:00')), true);
  const late = { starts_at: P('2026-11-26', '15:00'), created_at: P('2026-11-25', '22:00') };
  assert.equal(shouldSendEve(late, P('2026-11-25', '22:10')), false);
});

test('rappel de la veille : pas envoyé si on est déjà à moins de 3 h', () => {
  // RDV à 23 h le 25 : "veille" = 24 à 21 h ; si le cron ne passe qu'à 20 h 30 le 25, trop tard
  const a = { starts_at: P('2026-11-25', '23:00'), created_at: P('2026-11-20', '12:00') };
  assert.equal(shouldSendEve(a, P('2026-11-25', '20:30')), false);
});

test('rappel 3 h avant', () => {
  const a = { starts_at: P('2026-11-26', '15:00'), created_at: P('2026-11-20', '12:00') };
  assert.equal(shouldSend3h(a, P('2026-11-26', '11:50')), false);
  assert.equal(shouldSend3h(a, P('2026-11-26', '12:00')), true);
  assert.equal(shouldSend3h(a, P('2026-11-26', '15:00')), false);
  const lastMinute = { starts_at: P('2026-11-26', '15:00'), created_at: P('2026-11-26', '13:00') };
  assert.equal(shouldSend3h(lastMinute, P('2026-11-26', '13:10')), false);
});

test('nocturne : 13:00 -> 01:00 = journée jusqu’à 21 h + nocturne jusqu’au lendemain 1 h', () => {
  const n = splitNight('2026-12-30', '13:00', '01:00')!;
  assert.equal(n.dayEnd, '21:00');
  assert.equal(n.startsAt.toISOString(), P('2026-12-30', '21:00').toISOString());
  assert.equal(n.endsAt.toISOString(), P('2026-12-31', '01:00').toISOString());
  assert.equal(splitNight('2026-12-30', '10:00', '20:00'), null);
  assert.equal(splitNight('2026-12-30', '18:00', '10:00'), null); // erreur de saisie, pas une nocturne
});

test('nocturne : aucun créneau de la soirée au tarif normal, le lendemain n’est pas touché', () => {
  for (const start of ['13:00', '21:00', '22:00']) {
    const n = splitNight('2026-12-30', start, '01:00')!;
    const busy = [{ start: n.startsAt, end: n.endsAt }];
    const now = P('2026-12-26', '22:00');
    const slots = computeSlots({ dayStart: P('2026-12-30', start), dayEnd: P('2026-12-30', n.dayEnd), durationMin: 30, busy, now }).map(parisHM);
    assert.ok(slots.every((t) => t < '21:00'), start);
    assert.equal(slots.length, start === '13:00' ? 16 : 0);
    const next = computeSlots({ dayStart: P('2026-12-31', '10:00'), dayEnd: P('2026-12-31', '12:00'), durationMin: 30, busy, now });
    assert.equal(next.length, 4);
  }
});

test('nocturne : créneaux de 21 h à 00:30, moins les RDV et les pauses', () => {
  const n = splitNight('2026-12-30', '13:00', '01:00')!;
  const now = P('2026-12-26', '22:00');
  assert.deepEqual(nightSlots(n.startsAt, n.endsAt, [], now), { date: '2026-12-30', slots: ['21:00', '21:30', '22:00', '22:30', '23:00', '23:30', '00:00', '00:30'] });
  const busy = [{ start: P('2026-12-30', '22:00'), end: P('2026-12-30', '22:30') }, { start: P('2026-12-31', '00:00'), end: P('2026-12-31', '00:30') }];
  assert.deepEqual(nightSlots(n.startsAt, n.endsAt, busy, now).slots, ['21:00', '21:30', '22:30', '23:00', '23:30', '00:30']);
});

test('après minuit : bon jour, bon libellé, rappel la veille de la soirée', () => {
  const d = nightInstant('2026-12-30', '00:30');
  assert.equal(d.toISOString(), P('2026-12-31', '00:30').toISOString());
  assert.equal(nightInstant('2026-12-30', '21:00').toISOString(), P('2026-12-30', '21:00').toISOString());
  assert.equal(workDay(d), '2026-12-30');
  assert.equal(dayLabel(d), 'nuit du 30 au 31 décembre');
  assert.equal(dayLabel(P('2027-01-01', '00:30')), 'nuit du 31 décembre au 1 janvier');
  assert.equal(eveReminderTime(d).toISOString(), P('2026-12-29', '21:00').toISOString());
});

test('coupe urgente : créneaux libres seulement, jusqu’à 15 min avant', () => {
  const at = (d: string, t: string) => ({ start: P(d, t), end: new Date(P(d, t).getTime() + 30 * 60_000) });
  const blocks = [at('2027-01-05', '18:00'), at('2027-01-04', '20:30'), at('2027-01-04', '12:00'), at('2027-01-05', '00:30')];
  assert.deepEqual(urgentSlots(blocks, [], P('2027-01-04', '11:45')), [
    { date: '2027-01-04', slots: ['12:00', '20:30', '00:30'] }, { date: '2027-01-05', slots: ['18:00'] },
  ]);
  // 12:00 trop proche, 20:30 déjà pris
  assert.deepEqual(urgentSlots(blocks, [at('2027-01-04', '20:30')], P('2027-01-04', '11:46')), [
    { date: '2027-01-04', slots: ['00:30'] }, { date: '2027-01-05', slots: ['18:00'] },
  ]);
});
