import test from 'node:test';
import assert from 'node:assert/strict';
import { splitRows, type WidgetRow } from '../lib/widget.ts';

const row = (h: string, clients: WidgetRow['clients']): WidgetRow => ({
  starts_at: `2027-01-03T${h}:00Z`, ends_at: `2027-01-03T${h}:30Z`, is_first_visit: false,
  services: { name: 'Coupe', price_eur: 15 }, clients,
});

test('widget : les RDV « Pause » ne comptent ni comme clients ni dans la recette', () => {
  const pause = { first_name: 'Pause', phone: null, email: null };
  const { appts, pauses } = splitRows([row('12', { first_name: 'Test', phone: '0600000000', email: null }), row('13', pause), row('15', pause)]);
  assert.equal(appts.length, 1);
  assert.equal(pauses.length, 2);
  assert.equal(appts.reduce((s, a) => s + a.services!.price_eur, 0), 15);
});

test('widget : un client avec un contact reste un client', () => {
  assert.equal(splitRows([row('12', { first_name: 'Pause', phone: '0600000000', email: null })]).appts.length, 1);
});
