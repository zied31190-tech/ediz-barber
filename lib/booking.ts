import 'server-only';
import { db, Service, Client } from './supabase';
import { computeSlots, Interval } from './slots.ts';
import { addDays, dayLabel, isAfterMidnight, parisDay, parisHM, parisToDate, shortDay } from './time.ts';
import { cleanName, normalizeEmail, normalizePhone, isDate, isTime } from './validate';
import { sendMail } from './mail';
import { notifyAdmin } from './push';
import { nightInstant, nightService } from './night.ts';
import { nightOpenings } from './night-booking';
import { URGENT } from './urgent.ts';
import { urgentOpenings } from './urgent-booking';
import { HIDDEN_SERVICES } from './config';

export type DayAvailability = { date: string; slots: string[] };

/** Créneaux libres pour une prestation, sur toutes les journées que tu as ouvertes. */
export async function availability(service: Service, now = new Date()): Promise<DayAvailability[]> {
  const today = parisDay(now);
  const { data: days } = await db()
    .from('opening_days')
    .select('*')
    .gte('day', today)
    .lte('day', addDays(today, 60))
    .order('day');
  if (!days || days.length === 0) return [];

  const rangeStart = parisToDate(days[0].day, '00:00');
  const rangeEnd = parisToDate(addDays(days[days.length - 1].day, 1), '00:00');
  const [{ data: appts }, { data: blocks }] = await Promise.all([
    db().from('appointments').select('starts_at, ends_at').eq('status', 'booked')
      .lt('starts_at', rangeEnd.toISOString()).gt('ends_at', rangeStart.toISOString()),
    db().from('blocks').select('starts_at, ends_at')
      .lt('starts_at', rangeEnd.toISOString()).gt('ends_at', rangeStart.toISOString()),
  ]);
  const busy: Interval[] = [...(appts || []), ...(blocks || [])].map((b) => ({
    start: new Date(b.starts_at),
    end: new Date(b.ends_at),
  }));

  return days.map((d) => {
    const slots = computeSlots({
      dayStart: parisToDate(d.day, d.start_time),
      dayEnd: parisToDate(d.day, d.end_time),
      durationMin: service.duration_min,
      busy,
      now,
    });
    return { date: d.day, slots: slots.map(parisHM) };
  });
}

type Result = { ok: true; token: string } | { ok: false; status: number; error: string; banned?: boolean };

type ClientInput = { firstName: string; lastName: string; phone: string | null; email: string | null; anonymous?: boolean };

/** Nom affiché pour un RDV ajouté à la main sans nom. */
export const NO_NAME = 'Pause';
const OLD_NO_NAME = 'Sans nom'; // ancien libellé, renommé automatiquement

/** Retrouve le client (par téléphone) ou le crée. Met à jour son nom / mail s'ils ont changé. */
async function upsertClient(c: ClientInput): Promise<Client> {
  if (c.phone) {
    const { data: existing } = await db().from('clients').select('*').eq('phone', c.phone).maybeSingle();
    if (existing) {
      // RDV ajouté sans nom : on garde le nom déjà connu pour ce numéro.
      const names = c.anonymous ? {} : { first_name: c.firstName, last_name: c.lastName };
      const { data } = await db().from('clients')
        .update({ ...names, email: c.email ?? existing.email })
        .eq('id', existing.id).select().single();
      return data as Client;
    }
  }
  if (c.anonymous && !c.phone && !c.email) {
    // RDV sans nom ni contact : une seule fiche « Pause » partagée, pour ne pas remplir la liste des clients.
    const { data: shared } = await db().from('clients').select('*')
      .in('first_name', [NO_NAME, OLD_NO_NAME]).is('phone', null).is('email', null).limit(1);
    if (shared?.[0]) {
      if (shared[0].first_name !== NO_NAME) await db().from('clients').update({ first_name: NO_NAME }).eq('id', shared[0].id);
      return { ...shared[0], first_name: NO_NAME } as Client;
    }
  }
  const { data, error } = await db().from('clients')
    .insert({ first_name: c.firstName, last_name: c.lastName, phone: c.phone, email: c.email })
    .select().single();
  if (error) throw error;
  return data as Client;
}

async function isBanned(phone: string | null, email: string | null): Promise<boolean> {
  // Un client banni est reconnu par son téléphone OU son mail (deux requêtes simples, sans filtre texte bricolé).
  for (const [col, val] of [['phone', phone], ['email', email]] as const) {
    if (!val) continue;
    const { data } = await db().from('clients').select('id').eq('banned', true).eq(col, val).limit(1);
    if (data && data.length > 0) return true;
  }
  return false;
}

async function insertAppointment(opts: {
  client: Client; service: Service; start: Date; byAdmin: boolean;
}): Promise<Result> {
  const { count } = await db().from('appointments').select('id', { count: 'exact', head: true })
    .eq('client_id', opts.client.id).neq('status', 'cancelled');
  const end = new Date(opts.start.getTime() + opts.service.duration_min * 60_000);

  const { data: appt, error } = await db().from('appointments').insert({
    client_id: opts.client.id,
    service_id: opts.service.id,
    starts_at: opts.start.toISOString(),
    ends_at: end.toISOString(),
    is_first_visit: (count ?? 0) === 0,
    created_by_admin: opts.byAdmin,
  }).select().single();

  if (error) {
    // 23P01 = la contrainte "pas de chevauchement" a bloqué : quelqu'un a pris le créneau juste avant.
    if (error.code === '23P01') return { ok: false, status: 409, error: 'Ce créneau vient d’être pris. Choisis-en un autre.' };
    console.error(error);
    return { ok: false, status: 500, error: 'Erreur, réessaie dans un instant.' };
  }

  if (opts.client.email) {
    try {
      await sendMail('confirmation', {
        firstName: opts.client.first_name, email: opts.client.email,
        serviceName: opts.service.name, price: opts.service.price_eur,
        startsAt: opts.start, endsAt: end, cancelToken: appt.cancel_token,
      });
    } catch (e) { console.error('Mail de confirmation échoué', e); }
  }

  if (!opts.byAdmin) {
    const d = shortDay(parisDay(opts.start));
    try {
      await notifyAdmin(
        appt.is_first_visit ? 'Nouveau RDV · nouveau client' : 'Nouveau RDV',
        `${opts.client.first_name} ${opts.client.last_name} · ${opts.service.name} · ${isAfterMidnight(opts.start) ? dayLabel(opts.start) : `${d.dow} ${d.num}`} à ${parisHM(opts.start)}`,
      );
    } catch (e) { console.error('Notification échouée', e); }
  }
  return { ok: true, token: appt.cancel_token };
}

async function getService(id: unknown): Promise<Service | null> {
  const { data } = await db().from('services').select('*').eq('id', Number(id)).maybeSingle();
  const s = data as Service | null;
  return s && (s.active || nightService(s.name) || s.name === URGENT.name) ? s : null;
}

/** Réservation faite par un client connecté sur le site (ses infos viennent de son compte). */
export async function bookOnline(client: Client, body: Record<string, unknown>): Promise<Result> {
  if (!client.phone || !client.email) {
    return { ok: false, status: 400, error: 'Ton compte est incomplet. Écris-moi sur Instagram.' };
  }
  if (body.accepted !== true) return { ok: false, status: 400, error: 'Tu dois accepter les règles du salon.' };
  if (!isDate(body.date) || !isTime(body.time)) return { ok: false, status: 400, error: 'Créneau invalide.' };

  const service = await getService(body.serviceId);
  const night = body.night === true;
  const urgent = body.urgent === true;
  // Une prestation nocturne ne se réserve que pendant une nocturne, et inversement. Pareil pour la coupe urgente.
  if (!service || !!nightService(service.name) !== night || (service.name === URGENT.name) !== urgent || HIDDEN_SERVICES.includes(service.name)) {
    return { ok: false, status: 400, error: 'Prestation introuvable.' };
  }

  if (client.banned || await isBanned(client.phone, client.email)) {
    return { ok: false, status: 403, banned: true, error: 'La réservation en ligne n’est pas possible pour toi. Contacte-moi sur Instagram.' };
  }

  // On recalcule les créneaux côté serveur : on ne fait jamais confiance à ce que le navigateur envoie.
  const days: DayAvailability[] = urgent ? await urgentOpenings() : night ? await nightOpenings() : await availability(service);
  const day = days.find((d) => d.date === body.date);
  if (!day || !day.slots.includes(body.time as string)) {
    return { ok: false, status: 409, error: 'Ce créneau n’est plus disponible. Choisis-en un autre.' };
  }

  const start = night || urgent ? nightInstant(body.date, body.time) : parisToDate(body.date, body.time);
  return insertAppointment({ client, service, start, byAdmin: false });
}

/** RDV ajouté à la main par toi dans l'admin (client au téléphone, etc.). */
export async function bookByAdmin(body: Record<string, unknown>): Promise<Result> {
  // Le nom est facultatif : sans nom, le RDV s'affiche « Pause ».
  const givenFirst = cleanName(String(body.firstName ?? ''));
  const anonymous = !givenFirst;
  const firstName = givenFirst ?? NO_NAME;
  const lastName = cleanName(String(body.lastName ?? '')) ?? '';
  const phone = body.phone ? normalizePhone(String(body.phone)) : null;
  const email = body.email ? normalizeEmail(String(body.email)) : null;
  if (body.phone && !phone) return { ok: false, status: 400, error: 'Numéro invalide.' };
  if (body.email && !email) return { ok: false, status: 400, error: 'Mail invalide.' };
  if (!isDate(body.date) || !isTime(body.time)) return { ok: false, status: 400, error: 'Date ou heure invalide.' };
  const service = await getService(body.serviceId);
  if (!service) return { ok: false, status: 400, error: 'Prestation introuvable.' };

  const client = await upsertClient({ firstName, lastName, phone, email, anonymous });
  const res = await insertAppointment({ client, service, start: parisToDate(body.date, body.time), byAdmin: true });
  if (!res.ok && res.status === 409) return { ...res, error: 'Ce créneau chevauche un autre RDV.' };
  return res;
}
