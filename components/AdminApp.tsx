'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppointmentFull, Service } from '@/lib/supabase';
import { addDays, dayLabel, frenchDate, isAfterMidnight, parisDay, parisHM, parisToDate, shortDay, workDay } from '@/lib/time';
import { NIGHT_LABEL, NIGHT_SERVICES, NIGHT_START, isOvernight, nightInstant, nightService } from '@/lib/night';
import { URGENT } from '@/lib/urgent';
import { overlaps } from '@/lib/slots';

// ---------- Types et petits utilitaires ----------
type Block = { id: number; starts_at: string; ends_at: string; label: string };
type OpenDay = { day: string; start_time: string; end_time: string };
type Agenda = { appointments: AppointmentFull[]; blocks: Block[]; days: OpenDay[]; services: Service[] };
type ClientRow = { id: number; first_name: string; last_name: string; phone: string | null; email: string | null; banned: boolean; visits: number; noShows: number };

type Tab = 'planning' | 'horaires' | 'clients' | 'reglages';
type View = 'jour' | '3jours' | 'travail' | 'semaine' | 'mois' | 'liste';
const VIEW_LABEL: Record<View, string> = { jour: 'Jour', '3jours': '3 jours', travail: 'Travail', semaine: 'Semaine', mois: 'Mois', liste: 'Liste' };
/** Vues en colonnes : 3 jours qui se suivent, ou les 3 prochains jours travaillés (jours fermés sautés). */
const isCols = (v: View) => v === '3jours' || v === 'travail';

const today = () => workDay(new Date());
const hm = (t: string) => t.slice(0, 5);
const dowIndex = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // lundi = 0
};
const mondayOf = (date: string) => addDays(date, -dowIndex(date));
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** RDV ajouté à la main sans nom ni contact (affiché « Pause ») : il bloque le créneau mais ne compte ni comme RDV ni dans l'argent. */
const isPause = (a: AppointmentFull) =>
  ['Pause', 'Sans nom'].includes(a.clients.first_name) && !a.clients.phone && !a.clients.email;
/** Créneau « Coupe urgente » ouvert à la main (réservable en ligne). */
const isUrgent = (b: Block) => b.label === URGENT.name;
const isUrgentAppt = (a: AppointmentFull) => a.services.name === URGENT.name;
/** Couleur d'un RDV dans le planning : blanc = RDV, vert = coupe urgente, bleu clair = « Pause », rouge = lapin. */
const apptClass = (a: AppointmentFull) => (a.status === 'no_show' ? 'tl-noshow' : isPause(a) ? 'tl-pauserdv' : isUrgentAppt(a) ? 'tl-urgentrdv' : 'tl-rdv');
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Minute dans la journée de travail : 00:30 après une soirée = 24 h 30. */
const workMin = (d: Date) => toMin(parisHM(d)) + (isAfterMidnight(d) ? 24 * 60 : 0);
/** Écart en jours entre deux dates "AAAA-MM-JJ". */
const dayDiff = (from: string, to: string) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000);
/** "Aujourd'hui", "Demain", "Après-demain", "Hier"… selon le jour affiché. */
function relativeDay(date: string): string {
  const n = dayDiff(today(), date);
  if (n === 0) return 'Aujourd’hui';
  if (n === 1) return 'Demain';
  if (n === 2) return 'Après-demain';
  if (n === -1) return 'Hier';
  if (n === -2) return 'Avant-hier';
  return n > 0 ? `Dans ${n} jours` : `Il y a ${-n} jours`;
}

async function api(url: string, method = 'GET', body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (res.status === 401) {
    window.location.href = '/admin/login';
    throw new Error('Non connecté');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Erreur');
  return json;
}

function rangeFor(view: View, cursor: string): [string, string] {
  if (view === 'jour') return [cursor, cursor];
  if (view === '3jours') return [cursor, addDays(cursor, 2)];
  // Travail : tous les jours à venir où il y a des clients (sur 3 mois), les jours passés ne sont pas affichés.
  if (view === 'travail') return [today(), addDays(today(), 92)];
  if (view === 'semaine') { const m = mondayOf(cursor); return [m, addDays(m, 6)]; }
  if (view === 'mois') {
    const first = cursor.slice(0, 8) + '01';
    const start = mondayOf(first);
    return [start, addDays(start, 41)];
  }
  return [today(), addDays(today(), 30)];
}

// ---------- Composant principal ----------
export default function AdminApp({ version, siteUrl, calendarUrl, vapidKey }: { version: string; siteUrl: string; calendarUrl: string | null; vapidKey: string | null }) {
  const [tab, setTab] = useState<Tab>('planning');
  const [view, setView] = useState<View>('travail'); // à l'ouverture : les 3 prochains jours travaillés
  const [cursor, setCursor] = useState(today());
  const [agenda, setAgenda] = useState<Agenda | null>(null);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<AppointmentFull | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<Block | null>(null);
  const [adding, setAdding] = useState(false);
  const [addAt, setAddAt] = useState<{ date: string; time: string } | null>(null); // jour + heure pré-remplis quand on touche une case libre
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(() => setReload((r) => r + 1), []);
  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

  useEffect(() => {
    const [from, to] = rangeFor(view, cursor);
    api(`/api/admin/agenda?from=${from}&to=${to}`).then(setAgenda).catch(() => {});
  }, [view, cursor, reload]);

  // Rafraîchit quand on revient sur l'appli (après une notif par exemple)
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refresh]);

  // L'appli de l'écran d'accueil reste en mémoire : au retour dessus, on la recharge si le site a été mis à jour.
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const online = (await (await fetch('/api/version', { cache: 'no-store' })).json()).version;
        // Jamais pendant une saisie (fenêtre ouverte).
        if (online && online !== version && !document.querySelector('.sheet')) window.location.reload();
      } catch { /* hors ligne : on réessaiera */ }
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [version]);

  // Travail = chaque jour à venir (aujourd'hui compris) où il y a au moins un RDV.
  const clientDays = useMemo(() => {
    if (!agenda) return [];
    const t = today();
    const set = new Set<string>();
    for (const a of agenda.appointments) { const d = workDay(new Date(a.starts_at)); if (d >= t) set.add(d); }
    return [...set].sort();
  }, [agenda]);
  const shownDays = view === 'travail' ? clientDays : [cursor, addDays(cursor, 1), addDays(cursor, 2)];

  const move = (dir: number) => {
    if (view === 'jour') setCursor(addDays(cursor, dir));
    else if (view === '3jours') setCursor(addDays(cursor, 3 * dir));
    else if (view === 'semaine') setCursor(addDays(cursor, 7 * dir));
    else if (view === 'mois') {
      const [y, m] = cursor.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      setCursor(d.toISOString().slice(0, 10));
    }
  };

  const title = (() => {
    if (view === 'jour') return cap(frenchDate(cursor));
    if (view === 'travail') return 'Mes prochains clients';
    if (isCols(view)) {
      if (!shownDays.length) return 'Prochains jours';
      const first = shownDays[0], last = shownDays[shownDays.length - 1];
      const a = shortDay(first), b = shortDay(last);
      const month = frenchDate(last).split(' ')[2];
      return first === last ? `${cap(a.dow)} ${a.num} ${month}` : `${cap(a.dow)} ${a.num} – ${b.dow} ${b.num} ${month}`;
    }
    if (view === 'semaine') { const m = mondayOf(cursor); return `Semaine du ${shortDay(m).num} ${frenchDate(m).split(' ')[2]}`; }
    if (view === 'mois') return cap(frenchDate(cursor.slice(0, 8) + '01').split(' ').slice(2).join(' ')) + ' ' + cursor.slice(0, 4);
    return 'Prochains RDV';
  })();

  // Sélection de plusieurs RDV (pour les annuler d'un coup)
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const stopSelecting = () => { setSelecting(false); setSel(new Set()); };
  const onAppt = (a: AppointmentFull) => {
    if (!selecting) { setSelected(a); return; }
    setSel((prev) => { const next = new Set(prev); if (next.has(a.id)) next.delete(a.id); else next.add(a.id); return next; });
  };
  async function cancelSelected() {
    if (!confirm(`Annuler ${sel.size} RDV ? Les créneaux seront libérés.`)) return;
    setBulkBusy(true);
    let ok = 0;
    for (const id of sel) {
      try { await api('/api/admin/appointments', 'PATCH', { id, action: 'cancel' }); ok++; } catch { /* on continue avec les autres */ }
    }
    setBulkBusy(false);
    stopSelecting();
    flash(ok === 1 ? '1 RDV annulé' : `${ok} RDV annulés`);
    refresh();
  }
  const canSelect = view === 'jour' || isCols(view) || view === 'liste';

  const booked = (agenda?.appointments || []).filter((a) => a.status === 'booked' && !isPause(a)
    && (!isCols(view) || shownDays.includes(workDay(new Date(a.starts_at)))));
  const total = booked.reduce((s, a) => s + a.services.price_eur, 0);

  return (
    <div className="admin">
      {tab === 'planning' && (
        <>
          <div className="row between">
            <h1 style={{ margin: 0, fontSize: 22 }}>{title}</h1>
            <span className="muted small" style={{ whiteSpace: 'nowrap' }}>{booked.length} RDV · {total} €</span>
          </div>
          <div className="tabs" role="tablist" style={{ gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' }}>
            {(['jour', '3jours', 'travail', 'semaine', 'mois', 'liste'] as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={view === v} className={`tab ${view === v ? 'active' : ''}`} onClick={() => setView(v)} style={{ fontSize: 12, padding: '0 1px' }}>
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>
          {view !== 'liste' && view !== 'travail' && (
            <div className="row between">
              <button className="btn btn-ghost btn-sm" onClick={() => move(-1)} aria-label="Précédent">‹</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setCursor(today())}
                aria-label="Revenir à aujourd’hui">
                {view === 'jour' || view === '3jours' ? relativeDay(cursor) : 'Aujourd’hui'}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => move(1)} aria-label="Suivant">›</button>
            </div>
          )}
          {canSelect && (
            <div className="row between" style={{ minHeight: 36 }}>
              <span className="muted small">{selecting ? 'Touche les RDV à sélectionner' : ''}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
                {selecting ? 'Terminé' : 'Sélectionner'}
              </button>
            </div>
          )}
          {!agenda && <p className="muted">Chargement…</p>}
          {agenda && view === 'jour' && (
            <DayView date={cursor} agenda={agenda} sel={selecting ? sel : undefined} onAppt={onAppt} onBlock={setSelectedBlock}
              onFree={(d, t) => { setAddAt({ date: d, time: t }); setAdding(true); }} />
          )}
          {agenda && isCols(view) && (
            <ThreeDayView dates={shownDays} agenda={agenda} sel={selecting ? sel : undefined} onAppt={onAppt} onBlock={setSelectedBlock}
              onFree={(d, t) => { setAddAt({ date: d, time: t }); setAdding(true); }}
              onDay={(d) => { setCursor(d); setView('jour'); }} />
          )}
          {agenda && view === 'semaine' && (
            <WeekView start={mondayOf(cursor)} agenda={agenda} onDay={(d) => { setCursor(d); setView('jour'); }} />
          )}
          {agenda && view === 'mois' && (
            <MonthView cursor={cursor} agenda={agenda} onDay={(d) => { setCursor(d); setView('jour'); }} />
          )}
          {agenda && view === 'liste' && <ListView agenda={agenda} sel={selecting ? sel : undefined} onAppt={onAppt} />}
          {selecting && (
            <div className="select-bar">
              <span style={{ fontWeight: 600 }}>{sel.size} sélectionné{sel.size > 1 ? 's' : ''}</span>
              <button className="btn btn-danger btn-sm" disabled={!sel.size || bulkBusy} onClick={cancelSelected}>
                {bulkBusy ? 'Annulation…' : 'Annuler ces RDV'}
              </button>
            </div>
          )}
          {!selecting && <button className="fab" aria-label="Ajouter un RDV ou une pause" onClick={() => { setAddAt(null); setAdding(true); }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>}
        </>
      )}

      {tab === 'horaires' && <HoursTab flash={flash} />}
      {tab === 'clients' && <ClientsTab flash={flash} />}
      {tab === 'reglages' && <SettingsTab siteUrl={siteUrl} calendarUrl={calendarUrl} vapidKey={vapidKey} flash={flash} />}

      {selected && (
        <ApptSheet appt={selected} onClose={() => setSelected(null)} onDone={(m) => { setSelected(null); flash(m); refresh(); }} />
      )}
      {selectedBlock && (
        <Sheet onClose={() => setSelectedBlock(null)}>
          <h2 style={{ margin: 0 }}>{selectedBlock.label}</h2>
          <p className="muted" style={{ margin: 0 }}>{parisHM(new Date(selectedBlock.starts_at))} – {parisHM(new Date(selectedBlock.ends_at))}</p>
          {isUrgent(selectedBlock) && <p className="small" style={{ margin: 0 }}>Libre · {URGENT.price} € · réservable sur le site</p>}
          <button className="btn btn-danger" onClick={async () => {
            await api(`/api/admin/blocks?id=${selectedBlock.id}`, 'DELETE');
            setSelectedBlock(null); flash(isUrgent(selectedBlock) ? 'Créneau urgent retiré' : 'Pause supprimée'); refresh();
          }}>{isUrgent(selectedBlock) ? 'Retirer ce créneau' : 'Supprimer la pause'}</button>
        </Sheet>
      )}
      {adding && agenda && (
        <AddSheet services={agenda.services} nights={agenda.blocks.filter((b) => b.label === NIGHT_LABEL)} date={addAt?.date ?? (view === 'jour' ? cursor : isCols(view) ? (shownDays[0] ?? cursor) : today())} time={addAt?.time ?? null} onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); flash(m); refresh(); }} />
      )}

      {toast && (
        <div role="status" style={{ position: 'fixed', top: 'calc(16px + env(safe-area-inset-top))', left: '50%', transform: 'translateX(-50%)', background: 'var(--text)', color: 'var(--bg)', padding: '10px 16px', borderRadius: 12, fontWeight: 600, zIndex: 20 }}>
          {toast}
        </div>
      )}

      <nav className="nav">
        {([
          ['planning', 'Planning', 'M3 4h18v17H3zM3 9h18M8 2v4M16 2v4'],
          ['horaires', 'Horaires', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2'],
          ['clients', 'Clients', 'M9 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M2 21c0-4 3-6 7-6s7 2 7 6'],
          ['reglages', 'Réglages', 'M4 6h16M4 12h16M4 18h16'],
        ] as [Tab, string, string][]).map(([t, label, d]) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); if (t === 'planning') refresh(); }} aria-current={tab === t}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={d} /></svg>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

// ---------- Vue Jour ----------
type Row =
  | { kind: 'appt'; start: Date; end: Date; appt: AppointmentFull }
  | { kind: 'block'; start: Date; end: Date; block: Block }
  | { kind: 'free' | 'closed'; start: Date; end: Date };

/** RDV, pauses et créneaux libres (par tranches de 30 min) d'une journée, dans l'ordre. */
function dayRows(date: string, agenda: Agenda): { open: OpenDay | null; rows: Row[] } {
  const open = agenda.days.find((d) => d.day === date);
  // Créneau urgent réservé : on affiche le RDV, plus le créneau.
  const taken = (b: Block) => agenda.appointments.some((a) => new Date(a.starts_at) < new Date(b.ends_at) && new Date(b.starts_at) < new Date(a.ends_at));
  const events: Row[] = [
    ...agenda.appointments.filter((a) => workDay(new Date(a.starts_at)) === date)
      .map((a) => ({ kind: 'appt' as const, start: new Date(a.starts_at), end: new Date(a.ends_at), appt: a })),
    ...agenda.blocks.filter((b) => b.label !== NIGHT_LABEL && workDay(new Date(b.starts_at)) === date && !(isUrgent(b) && taken(b)))
      .map((b) => ({ kind: 'block' as const, start: new Date(b.starts_at), end: new Date(b.ends_at), block: b })),
  ].sort((a, b) => a.start.getTime() - b.start.getTime());
  if (!open) return { open: null, rows: events };

  // On intercale les créneaux libres (par tranches de 30 min) entre les RDV et les pauses.
  const out: Row[] = [];
  const openStart = parisToDate(date, open.start_time);
  const night = agenda.blocks.find((b) => b.label === NIGHT_LABEL && workDay(new Date(b.starts_at)) === date);
  const openEnd = night ? new Date(night.ends_at) : parisToDate(date, open.end_time);
  let cur = openStart;
  const pushFree = (until: Date) => {
    while (cur.getTime() + 15 * 60_000 <= until.getTime()) {
      const next = new Date(Math.min(cur.getTime() + 30 * 60_000, until.getTime()));
      out.push({ kind: 'free', start: cur, end: next });
      cur = next;
    }
  };
  for (const e of events) {
    if (e.start > cur && cur < openEnd) pushFree(new Date(Math.min(e.start.getTime(), openEnd.getTime())));
    out.push(e);
    if (e.end > cur) cur = e.end;
  }
  if (cur < openEnd) pushFree(openEnd);
  return { open, rows: out };
}

function DayView({ date, agenda, sel, onAppt, onBlock, onFree }: {
  date: string; agenda: Agenda; sel?: Set<number>; onAppt: (a: AppointmentFull) => void; onBlock: (b: Block) => void; onFree: (date: string, time: string) => void;
}) {
  const rows = useMemo(() => dayRows(date, agenda), [agenda, date]);

  return (
    <div className="timeline">
      {!rows.open && (
        <div className="tl-row"><div className="tl-box tl-closed">Journée non ouverte · va dans « Horaires » pour l’ouvrir</div></div>
      )}
      {rows.rows.map((r, i) => (
        <div className="tl-row" key={i}>
          <span className="tl-time">{parisHM(r.start)}</span>
          {r.kind === 'appt' && (
            <button className={`tl-box ${apptClass(r.appt)} ${sel?.has(r.appt.id) ? 'tl-selected' : ''}`} onClick={() => onAppt(r.appt)}>
              <span className="stack" style={{ gap: 2 }}>
                <span style={{ fontSize: 12, opacity: 0.8 }}>{parisHM(r.start)} – {parisHM(r.end)}{r.appt.status === 'no_show' ? ' · lapin' : ''}</span>
                <span style={{ fontWeight: 600 }}>{r.appt.clients.first_name} {r.appt.clients.last_name} · {r.appt.services.name}</span>
              </span>
              {r.appt.is_first_visit && <span className="badge">NOUVEAU</span>}
            </button>
          )}
          {r.kind === 'block' && (
            <button className={`tl-box ${isUrgent(r.block) ? 'tl-urgent' : 'tl-pause'}`} onClick={() => onBlock(r.block)}>
              <span className="stack" style={{ gap: 2 }}>
                <span style={{ fontSize: 12, opacity: 0.8 }}>{parisHM(r.start)} – {parisHM(r.end)}</span>
                <span style={{ fontWeight: 600 }}>{r.block.label}{isUrgent(r.block) ? ` · ${URGENT.price} € · libre` : ''}</span>
              </span>
            </button>
          )}
          {r.kind === 'free' && (
            <button className="tl-box tl-free" onClick={() => onFree(parisDay(r.start), parisHM(r.start))} aria-label={`Ajouter un RDV à ${parisHM(r.start)}`}>
              <span>Libre</span>
              <span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>+</span>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------- Vue Semaine ----------
const PX_PER_MIN = 1.6; // 30 min = 48 px

/** Vue 3 jours : trois colonnes alignées sur la même échelle d'heures. Touche une case libre pour ajouter un RDV. */
function ThreeDayView({ dates, agenda, sel, onAppt, onBlock, onFree, onDay }: {
  dates: string[]; agenda: Agenda; sel?: Set<number>; onAppt: (a: AppointmentFull) => void; onBlock: (b: Block) => void;
  onFree: (date: string, time: string) => void; onDay: (date: string) => void;
}) {
  // Seulement les jours travaillés (les jours fermés sont sautés)
  const days = useMemo(() => dates.map((date) => ({ date, ...dayRows(date, agenda) })), [agenda, dates]);

  // Plage horaire commune : du plus tôt au plus tard des trois jours (ouverture, RDV ou pause).
  const bounds = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    for (const d of days) {
      if (d.open) { lo = Math.min(lo, toMin(d.open.start_time)); hi = Math.max(hi, toMin(d.open.end_time)); }
      for (const r of d.rows) { lo = Math.min(lo, workMin(r.start)); hi = Math.max(hi, workMin(r.end)); }
    }
    if (lo === Infinity) return null;
    return { lo: Math.floor(lo / 60) * 60, hi: Math.ceil(hi / 60) * 60 };
  }, [days]);

  // Plus de 3 jours (vue Travail) : on en voit 3 à l'écran, on fait glisser vers la gauche pour les suivants.
  const scroll = days.length > 3;
  const template = scroll ? `repeat(${days.length}, calc((100% - 12px) / 3))` : `repeat(${Math.max(1, days.length)}, minmax(0, 1fr))`;
  const HEAD_H = 36;

  if (days.length === 0) return <p className="muted">Aucun client à venir.</p>;
  if (!bounds) return <div className="tl-box tl-closed">Aucun jour de travail ici · ouvre des journées dans « Horaires »</div>;

  const height = (bounds.hi - bounds.lo) * PX_PER_MIN;
  const top = (d: Date) => (workMin(d) - bounds.lo) * PX_PER_MIN;
  const len = (a: Date, b: Date) => Math.max(20, (workMin(b) - workMin(a)) * PX_PER_MIN - 4);
  const hours: number[] = [];
  for (let m = bounds.lo; m < bounds.hi; m += 60) hours.push(m);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '40px minmax(0, 1fr)', gap: 6 }}>
      <div style={{ position: 'relative', height: height + HEAD_H + 10 }}>
        {hours.map((m) => (
          <span key={m} className="tl-time" style={{ position: 'absolute', top: HEAD_H + 10 + (m - bounds.lo) * PX_PER_MIN, padding: 0 }}>
            {String((m / 60) % 24).padStart(2, '0')}:00
          </span>
        ))}
      </div>
      <div style={{ overflowX: scroll ? 'auto' : 'visible', scrollSnapType: scroll ? 'x mandatory' : undefined, scrollbarWidth: 'none' }}>
        <div style={{ display: 'grid', gridTemplateColumns: template, gap: 6, height: HEAD_H, marginBottom: 10 }}>
          {days.map((d) => {
            const sd = shortDay(d.date);
            const isToday = d.date === today();
            return (
              <button key={d.date} className="week-head" onClick={() => onDay(d.date)}
                style={{ scrollSnapAlign: 'start', ...(isToday ? { background: 'var(--text)', color: 'var(--bg)' } : {}) }}>
                {sd.dow} {sd.num}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: template, gap: 6 }}>
            {days.map((d) => (
              <div key={d.date} style={{ position: 'relative', height }}>
                {!d.open && d.rows.length === 0 && (
                  <div className="tl-box tl-closed" style={{ position: 'absolute', inset: 0, alignItems: 'flex-start', fontSize: 12 }}>Fermé</div>
                )}
                {d.rows.map((r, i) => {
                  const pos: React.CSSProperties = { position: 'absolute', left: 0, right: 0, top: top(r.start), height: len(r.start, r.end), minHeight: 0, padding: '4px 6px', fontSize: 12, borderRadius: 8, alignItems: 'flex-start', overflow: 'hidden' };
                  if (r.kind === 'appt') {
                    return (
                      <button key={i} className={`tl-box ${apptClass(r.appt)} ${sel?.has(r.appt.id) ? 'tl-selected' : ''}`} style={pos} onClick={() => onAppt(r.appt)}
                        aria-label={`${parisHM(r.start)} ${r.appt.clients.first_name} ${r.appt.clients.last_name}`}>
                        <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                          <span style={{ opacity: 0.75 }}>{parisHM(r.start)}</span>
                          <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.appt.clients.first_name}</span>
                        </span>
                      </button>
                    );
                  }
                  if (r.kind === 'block') {
                    return (
                      <button key={i} className={`tl-box ${isUrgent(r.block) ? 'tl-urgent' : 'tl-pause'}`} style={pos} onClick={() => onBlock(r.block)}>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{isUrgent(r.block) ? 'Urgent' : r.block.label}</span>
                      </button>
                    );
                  }
                  if (r.kind === 'free') {
                    return (
                      <button key={i} className="tl-box tl-free" style={{ ...pos, justifyContent: 'center', alignItems: 'center' }}
                        onClick={() => onFree(parisDay(r.start), parisHM(r.start))} aria-label={`Ajouter un RDV le ${d.date} à ${parisHM(r.start)}`}>
                        <span aria-hidden="true" style={{ fontSize: 16 }}>+</span>
                      </button>
                    );
                  }
                  return null;
                })}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

function WeekView({ start, agenda, onDay }: { start: string; agenda: Agenda; onDay: (d: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="week">
      {days.map((d) => {
        const sd = shortDay(d);
        const items = agenda.appointments.filter((a) => a.status === 'booked' && workDay(new Date(a.starts_at)) === d);
        const open = agenda.days.some((o) => o.day === d);
        return (
          <div className="week-col" key={d}>
            <button className="week-head" onClick={() => onDay(d)} style={d === today() ? { background: 'var(--text)', color: 'var(--bg)' } : undefined}>
              {sd.dow}<br /><strong>{sd.num}</strong>
              {!open && <><br /><span style={{ fontSize: 10 }}>fermé</span></>}
            </button>
            {items.map((a) => (
              <button key={a.id} className="week-item" style={{ border: 0, textAlign: 'left', cursor: 'pointer', ...(isPause(a) ? { background: '#A8D8F5', color: '#0E0F11' } : isUrgentAppt(a) ? { background: 'var(--accent)', color: 'var(--bg)' } : {}) }} onClick={() => onDay(d)}>
                {parisHM(new Date(a.starts_at))} {a.clients.first_name}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Vue Mois ----------
function MonthView({ cursor, agenda, onDay }: { cursor: string; agenda: Agenda; onDay: (d: string) => void }) {
  const first = cursor.slice(0, 8) + '01';
  const start = mondayOf(first);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return (
    <>
      <div className="month">
        {['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((d) => <span key={d} className="muted small" style={{ textAlign: 'center' }}>{d}</span>)}
        {days.map((d) => {
          const n = agenda.appointments.filter((a) => a.status === 'booked' && !isPause(a) && workDay(new Date(a.starts_at)) === d).length;
          const open = agenda.days.some((o) => o.day === d);
          const inMonth = d.slice(0, 7) === cursor.slice(0, 7);
          return (
            <button key={d} className={`month-cell ${inMonth ? '' : 'off'} ${open ? 'open' : ''}`} onClick={() => onDay(d)}
              style={d === today() ? { outline: '2px solid var(--text)' } : undefined}>
              <span>{shortDay(d).num}</span>
              {n > 0 && <span className="dot">{n} RDV</span>}
            </button>
          );
        })}
      </div>
      <p className="muted small" style={{ margin: 0 }}>Bordure verte = journée ouverte.</p>
    </>
  );
}

// ---------- Vue Liste ----------
/** "il y a 5 min", "il y a 3 h", "il y a 2 j" */
function ago(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} j`;
}

/** Liste des RDV à venir, les dernières réservations en haut (les « Pause » n'y sont pas). */
function ListView({ agenda, sel, onAppt }: { agenda: Agenda; sel?: Set<number>; onAppt: (a: AppointmentFull) => void }) {
  const upcoming = agenda.appointments
    .filter((a) => new Date(a.ends_at) > new Date() && !isPause(a))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (upcoming.length === 0) return <p className="muted">Aucun RDV à venir.</p>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {upcoming.map((a) => {
        const sd = shortDay(parisDay(new Date(a.starts_at)));
        return (
          <button key={a.id} className={`tl-box ${apptClass(a)} ${sel?.has(a.id) ? 'tl-selected' : ''}`} onClick={() => onAppt(a)}>
            <span className="stack" style={{ gap: 2 }}>
              <span style={{ fontWeight: 600 }}>{cap(sd.dow)} {sd.num} à {parisHM(new Date(a.starts_at))} · {a.clients.first_name} {a.clients.last_name}</span>
              <span style={{ fontSize: 12, opacity: 0.75 }}>{a.services.name} · réservé {ago(a.created_at)}{a.created_by_admin ? ' (par toi)' : ''}</span>
            </span>
            {a.is_first_visit && <span className="badge">NOUVEAU</span>}
          </button>
        );
      })}
    </div>
  );
}

// ---------- Fenêtres (sheets) ----------
function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {children}
        <button className="btn btn-ghost" onClick={onClose}>Fermer</button>
      </div>
    </div>
  );
}

function ApptSheet({ appt, onClose, onDone }: { appt: AppointmentFull; onClose: () => void; onDone: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [confirmNoShow, setConfirmNoShow] = useState(false);
  const start = new Date(appt.starts_at);
  const act = async (action: string, msg: string) => {
    setBusy(true);
    try { await api('/api/admin/appointments', 'PATCH', { id: appt.id, action }); onDone(msg); }
    catch (e) { alert((e as Error).message); setBusy(false); }
  };
  return (
    <Sheet onClose={onClose}>
      <div className="row between">
        <h2 style={{ margin: 0 }}>{appt.clients.first_name} {appt.clients.last_name}</h2>
        {appt.is_first_visit && <span className="badge">NOUVEAU</span>}
      </div>
      <div className="card stack" style={{ gap: 8 }}>
        <span>{appt.services.name} · {appt.services.price_eur} €</span>
        <span className="muted">{cap(dayLabel(start))} · {parisHM(start)} – {parisHM(new Date(appt.ends_at))}</span>
        {appt.clients.phone && (
          <>
            <span>{appt.clients.phone}</span>
            <div className="grid2">
              <a className="btn btn-ghost btn-sm" href={`tel:${appt.clients.phone}`}>📞 Appeler</a>
              <a className="btn btn-ghost btn-sm" href={`sms:${appt.clients.phone}`}>💬 Message</a>
            </div>
          </>
        )}
        {appt.clients.email && <a href={`mailto:${appt.clients.email}`}>{appt.clients.email}</a>}
        {appt.created_by_admin && <span className="muted small">Ajouté à la main</span>}
      </div>
      {appt.status === 'booked' && !confirmNoShow && (
        <div className="grid2">
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => confirm('Annuler ce RDV ? Le créneau sera libéré.') && act('cancel', 'RDV annulé')}>Annuler le RDV</button>
          <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => setConfirmNoShow(true)}>Lapin 🐇</button>
        </div>
      )}
      {confirmNoShow && (
        <div className="card stack">
          <span>Marquer comme lapin ? <strong>{appt.clients.first_name}</strong> sera bloqué et ne pourra plus réserver en ligne tant que tu ne le débloques pas (onglet Clients).</span>
          <div className="grid2">
            <button className="btn btn-ghost btn-sm" onClick={() => setConfirmNoShow(false)}>Retour</button>
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => act('no_show', 'Client bloqué')}>Confirmer</button>
          </div>
        </div>
      )}
      {appt.status === 'no_show' && (
        <button className="btn btn-ghost" disabled={busy} onClick={() => act('restore', 'Lapin annulé, client débloqué')}>Erreur ? Retirer le lapin</button>
      )}
    </Sheet>
  );
}

function AddSheet({ services, nights, date, time, onClose, onDone }: {
  services: Service[]; nights: Block[]; date: string; time: string | null; onClose: () => void; onDone: (m: string) => void;
}) {
  // Case libre touchée dans le planning : on ouvre d'abord l'onglet Pause. Bouton + : l'onglet RDV.
  const [mode, setMode] = useState<'rdv' | 'pause'>(time ? 'pause' : 'rdv');
  // Pendant une nocturne, on propose d'office la coupe au tarif nocturne.
  function firstService(d: string, t: string): number {
    const at = parisToDate(d, t);
    const inNight = nights.some((n) => at >= new Date(n.starts_at) && at < new Date(n.ends_at));
    return (services.find((s) => !!nightService(s.name) === inNight) ?? services[0])?.id ?? 0;
  }
  // Fin de pause par défaut : 30 min (une case) si on a touché une case libre, sinon 1 h.
  const plusMin = (t: string, min: number) => {
    const m = (Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + min) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };
  const [f, setF] = useState({ serviceId: firstService(date, time ?? '14:00'), date, time: time ?? '14:00', end: plusMin(time ?? '14:00', time ? 30 : 60), label: 'Pause', firstName: '', lastName: '', phone: '', email: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      if (mode === 'rdv') {
        await api('/api/admin/appointments', 'POST', { ...f, serviceId: Number(f.serviceId) });
        onDone('RDV ajouté');
      } else {
        await api('/api/admin/blocks', 'POST', { date: f.date, start: f.time, end: f.end, label: f.label });
        onDone('Pause ajoutée');
      }
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  return (
    <Sheet onClose={onClose}>
      <div className="tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <button type="button" className={`tab ${mode === 'pause' ? 'active' : ''}`} onClick={() => setMode('pause')}>Pause</button>
        <button type="button" className={`tab ${mode === 'rdv' ? 'active' : ''}`} onClick={() => setMode('rdv')}>RDV</button>
      </div>
      <form onSubmit={submit} className="stack">
        <div className="grid2">
          <label className="field">Date<input className="input" type="date" required value={f.date} onChange={set('date')} /></label>
          <label className="field">{mode === 'pause' ? 'Début' : 'Heure'}<input className="input" type="time" step={300} required value={f.time} onChange={set('time')} /></label>
        </div>
        {mode === 'pause' ? (
          <div className="grid2">
            <label className="field">Fin<input className="input" type="time" step={300} required value={f.end} onChange={set('end')} /></label>
            <label className="field">Libellé<input className="input" value={f.label} onChange={set('label')} /></label>
          </div>
        ) : (
          <>
            <label className="field">Prestation
              <select className="input" value={f.serviceId} onChange={set('serviceId')}>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.price_eur} €</option>)}
              </select>
            </label>
            <div className="grid2">
              <label className="field">Prénom (facultatif)<input className="input" value={f.firstName} onChange={set('firstName')} /></label>
              <label className="field">Nom (facultatif)<input className="input" value={f.lastName} onChange={set('lastName')} /></label>
            </div>
            <label className="field">Téléphone (facultatif)<input className="input" type="tel" value={f.phone} onChange={set('phone')} /></label>
            <label className="field">Mail (facultatif, pour les rappels)<input className="input" type="email" value={f.email} onChange={set('email')} /></label>
          </>
        )}
        {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{mode === 'rdv' ? 'Ajouter le RDV' : 'Ajouter la pause'}</button>
      </form>
    </Sheet>
  );
}

// ---------- Onglet Horaires (calendrier du mois, comme ton ancienne appli) ----------
type BreakDraft = { id?: number; start: string; end: string };

function HoursTab({ flash }: { flash: (m: string) => void }) {
  const [month, setMonth] = useState(today().slice(0, 8) + '01');
  const [data, setData] = useState<Agenda | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  const start = mondayOf(month);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const monthEnd = (() => {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  })();

  const load = useCallback(() => {
    api(`/api/admin/agenda?from=${start}&to=${addDays(start, 41)}`).then(setData).catch(() => {});
  }, [start]);
  useEffect(load, [load]);

  const moveMonth = (dir: number) => {
    const [y, m] = month.split('-').map(Number);
    setMonth(new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10));
  };

  const nightOf = (d: string) => data?.blocks.find((b) => b.label === NIGHT_LABEL && workDay(new Date(b.starts_at)) === d) || null;

  const openDays = (data?.days || []).filter((d) => d.day.slice(0, 7) === month.slice(0, 7));
  const daysInMonth = Number(monthEnd.slice(8));
  const monthName = cap(frenchDate(month).split(' ').slice(2).join(' '));

  return (
    <>
      <div className="row between">
        <button className="btn btn-ghost btn-sm" onClick={() => moveMonth(-1)} aria-label="Mois précédent">‹</button>
        <h1 style={{ margin: 0, fontSize: 22 }}>{monthName} {month.slice(0, 4)}</h1>
        <button className="btn btn-ghost btn-sm" onClick={() => moveMonth(1)} aria-label="Mois suivant">›</button>
      </div>
      <p className="muted small" style={{ margin: 0, textAlign: 'right' }}>Ouvert {openDays.length} jours sur {daysInMonth}</p>

      <div className="month">
        {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d, i) => (
          <span key={d} className="small" style={{ textAlign: 'center', padding: '8px 0', borderRadius: 10, background: 'var(--surface)', color: i >= 5 ? 'var(--danger)' : 'var(--text)' }}>{d}</span>
        ))}
        {cells.map((d) => {
          const inMonth = d.slice(0, 7) === month.slice(0, 7);
          const open = data?.days.find((o) => o.day === d);
          const hasRdv = data?.appointments.some((a) => a.status === 'booked' && workDay(new Date(a.starts_at)) === d);
          const night = nightOf(d);
          const past = d < today();
          const hasUrgent = data?.blocks.some((b) => isUrgent(b) && workDay(new Date(b.starts_at)) === d);
          if (!inMonth) return <span key={d} />;
          return (
            <button
              key={d}
              className="month-cell"
              disabled={past}
              onClick={() => setEditing(d)}
              aria-label={`${frenchDate(d)}${open ? `, ouvert de ${hm(open.start_time)} à ${night ? parisHM(new Date(night.ends_at)) : hm(open.end_time)}` : ', fermé'}`}
              style={{
                alignItems: 'flex-start', justifyContent: 'flex-start', padding: '6px 6px', minHeight: 64, position: 'relative',
                background: open ? '#1E2F4A' : 'var(--surface)', opacity: past ? 0.45 : 1,
                outline: d === today() ? '2px solid #4C8DFF' : undefined,
              }}
            >
              <span style={{ fontWeight: 600 }}>{shortDay(d).num}</span>
              {hasRdv && <span aria-hidden="true" style={{ position: 'absolute', top: 6, right: 6, width: 8, height: 8, borderRadius: 4, background: '#FF9F40' }} />}
              {open && (
                <span style={{ fontSize: 10, lineHeight: 1.3, textAlign: 'left', color: '#C9D6EA' }}>
                  {hm(open.start_time)}<br />{night ? parisHM(new Date(night.ends_at)) : hm(open.end_time)}
                </span>
              )}
              {hasUrgent && <span style={{ fontSize: 10, lineHeight: 1.3, color: 'var(--accent)' }}>Urgent</span>}
            </button>
          );
        })}
      </div>
      <p className="muted small" style={{ margin: 0 }}>Touche un jour pour l’ouvrir, changer les horaires, ajouter une pause ou une coupe urgente. Point orange = RDV pris.</p>

      {editing && data && (
        <DayHoursSheet
          date={editing}
          open={data.days.find((o) => o.day === editing) || null}
          night={nightOf(editing)}
          breaks={data.blocks.filter((b) => b.label !== NIGHT_LABEL && !isUrgent(b) && workDay(new Date(b.starts_at)) === editing)}
          urgents={data.blocks.filter((b) => isUrgent(b) && workDay(new Date(b.starts_at)) === editing)}
          appts={data.appointments.filter((a) => a.status === 'booked')}
          onClose={() => setEditing(null)}
          onSaved={(m) => { setEditing(null); flash(m); load(); }}
        />
      )}
    </>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      style={{
        width: 56, height: 32, borderRadius: 16, border: 0, padding: 3, cursor: 'pointer',
        background: checked ? '#34C759' : '#3A3E45', display: 'flex', justifyContent: checked ? 'flex-end' : 'flex-start',
        transition: 'background 0.15s',
      }}
    >
      <span style={{ width: 26, height: 26, borderRadius: 13, background: '#FFFFFF', display: 'block' }} />
    </button>
  );
}

function DayHoursSheet({ date, open, night, breaks, urgents, appts, onClose, onSaved }: {
  date: string; open: OpenDay | null; night: Block | null; breaks: Block[]; urgents: Block[]; appts: AppointmentFull[]; onClose: () => void; onSaved: (m: string) => void;
}) {
  const remembered = (() => {
    try { return JSON.parse(localStorage.getItem('eb-hours') || 'null') as { start: string; end: string } | null; } catch { return null; }
  })();
  const [working, setWorking] = useState(!!open);
  const [startT, setStartT] = useState(open ? hm(open.start_time) : remembered?.start || '10:00');
  const [endT, setEndT] = useState(open ? (night ? parisHM(new Date(night.ends_at)) : hm(open.end_time)) : remembered?.end || '20:00');
  const [list, setList] = useState<BreakDraft[]>(
    breaks.map((b) => ({ id: b.id, start: parisHM(new Date(b.starts_at)), end: parisHM(new Date(b.ends_at)) })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Fin après minuit = nocturne. Les heures d'après minuit comptent comme 24 h + l'heure, pour pouvoir les comparer.
  const overnight = isOvernight(startT, endT);
  const pos = (t: string) => toMin(t) + (overnight && t < startT ? 24 * 60 : 0);

  // ----- Onglet « Urgent » -----
  const [tab, setTab] = useState<'horaires' | 'urgent'>('horaires');
  const span = (t: string) => { const start = nightInstant(date, t); return { start, end: new Date(start.getTime() + URGENT.durationMin * 60_000) }; };
  const apptAt = (t: string) => { const u = span(t); return appts.find((a) => overlaps(u, { start: new Date(a.starts_at), end: new Date(a.ends_at) })); };
  const urgentTime = (b: Block) => parisHM(new Date(b.starts_at));
  // Créneaux déjà réservés : affichés, mais plus modifiables (le RDV se gère dans le planning).
  const takenUrgents = urgents.filter((b) => apptAt(urgentTime(b)));
  const freeUrgents = urgents.filter((b) => !apptAt(urgentTime(b)));
  const [urgentList, setUrgentList] = useState<{ id?: number; time: string }[]>(freeUrgents.map((b) => ({ id: b.id, time: urgentTime(b) })));
  const closing = !!open && !working; // fermer la journée retire ses créneaux urgents

  /** Problème avec un créneau urgent (RDV, pause, autre créneau, heure passée), ou null. */
  function urgentProblem(time: string, others: string[]): string | null {
    if (!time) return 'Choisis une heure pour chaque créneau urgent.';
    const u = span(time);
    if (u.start <= new Date()) return `${time} est déjà passé.`;
    if (apptAt(time)) return `Tu as déjà un RDV à ${time}.`;
    if (others.some((t) => t && overlaps(u, span(t)))) return `Deux créneaux urgents se chevauchent à ${time}.`;
    if (working && list.some((b) => b.start && b.end && overlaps(u, { start: nightInstant(date, b.start), end: nightInstant(date, b.end) }))) return `Il y a une pause à ${time}.`;
    return null;
  }
  function addUrgent() {
    // Heure proposée : la première possible à partir de la fin de la journée.
    const times = urgentList.map((u) => u.time);
    let t = endT && endT !== '23:59' ? endT : '20:00';
    for (let i = 0; i < 48 && urgentProblem(t, times); i++) t = parisHM(span(t).end);
    setUrgentList([...urgentList, { time: t }]);
  }

  const updateBreak = (i: number, k: 'start' | 'end', v: string) => setList(list.map((b, j) => (j === i ? { ...b, [k]: v } : b)));

  async function save() {
    setError(null);
    if (working && endT <= startT && !overnight) { setError('L’heure de fin doit être après l’heure de début.'); return; }
    for (const b of list) {
      if (pos(b.end) <= pos(b.start)) { setError('Une pause a une fin avant son début.'); return; }
      if (working && (pos(b.start) < pos(startT) || pos(b.end) > pos(endT))) { setError('Une pause est en dehors des horaires de la journée.'); return; }
    }
    const isKept = (u: { id?: number; time: string }) => freeUrgents.some((b) => b.id === u.id && urgentTime(b) === u.time);
    if (!closing) {
      for (const [i, u] of urgentList.entries()) {
        // Un créneau déjà en ligne et passé entre-temps ne bloque pas l'enregistrement.
        if (isKept(u) && span(u.time).start <= new Date()) continue;
        const problem = urgentProblem(u.time, urgentList.filter((_, j) => j !== i).map((x) => x.time));
        if (problem) { setTab('urgent'); setError(problem); return; }
      }
    }
    setBusy(true);
    try {
      if (working) {
        await api('/api/admin/days', 'POST', { date, start: startT, end: endT });
        if (!overnight) try { localStorage.setItem('eb-hours', JSON.stringify({ start: startT, end: endT })); } catch {}
      } else if (open) {
        await api(`/api/admin/days?date=${date}`, 'DELETE');
      }
      // Pauses : on supprime celles qui ont été retirées ou modifiées, puis on recrée la liste actuelle.
      const keep = new Set(list.filter((b) => b.id).map((b) => `${b.id}|${b.start}|${b.end}`));
      for (const b of breaks) {
        const key = `${b.id}|${parisHM(new Date(b.starts_at))}|${parisHM(new Date(b.ends_at))}`;
        if (!working || !keep.has(key)) await api(`/api/admin/blocks?id=${b.id}`, 'DELETE');
      }
      if (working) {
        for (const b of list) {
          const unchanged = b.id && breaks.some((o) => o.id === b.id && parisHM(new Date(o.starts_at)) === b.start && parisHM(new Date(o.ends_at)) === b.end);
          if (!unchanged) await api('/api/admin/blocks', 'POST', { date: pos(b.start) >= 24 * 60 ? addDays(date, 1) : date, start: b.start, end: b.end, label: 'Pause' });
        }
      }
      if (!closing) {
        const removed = freeUrgents.filter((b) => !urgentList.some((u) => u.id === b.id && isKept(u)));
        for (const b of removed) await api(`/api/admin/blocks?id=${b.id}`, 'DELETE');
        for (const u of urgentList) {
          if (!isKept(u)) await api('/api/admin/urgent', 'POST', { date: parisDay(span(u.time).start), time: u.time });
        }
      }
      onSaved(closing ? 'Journée fermée' : tab === 'urgent' ? 'Créneaux urgents enregistrés' : 'Horaires enregistrés');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Horaires de travail" onClick={(e) => e.stopPropagation()}>
        <div className="row between">
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          <strong className="display" style={{ fontSize: 18 }}>Horaires de travail</strong>
          <button className="btn btn-sm" style={{ background: '#4C8DFF', color: '#FFFFFF', borderRadius: 22, padding: '0 18px' }} disabled={busy} onClick={save}>
            {busy ? '…' : 'Enregistrer'}
          </button>
        </div>
        <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>{cap(frenchDate(date))}</p>

        <div className="tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          <button type="button" className={`tab ${tab === 'horaires' ? 'active' : ''}`} aria-pressed={tab === 'horaires'} onClick={() => setTab('horaires')}>Horaires</button>
          <button type="button" className={`tab ${tab === 'urgent' ? 'active' : ''}`} aria-pressed={tab === 'urgent'} onClick={() => setTab('urgent')}>
            Coupe urgente{urgents.length ? ` (${urgents.length})` : ''}
          </button>
        </div>

        {tab === 'urgent' && (closing ? (
          <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>Tu es en train de fermer cette journée : ses créneaux urgents libres seront retirés.</p>
        ) : (
          <>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>{URGENT.price} €, {URGENT.durationMin} min. Réservable sur le site dès que tu enregistres, même en dehors de tes horaires.</p>
            <div className="card stack" style={{ gap: 0, padding: 0 }}>
              {takenUrgents.map((b) => (
                <div key={b.id} className="row between" style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
                  <span>{urgentTime(b)}</span>
                  <span className="muted small">Réservé · {apptAt(urgentTime(b))!.clients.first_name}</span>
                </div>
              ))}
              {urgentList.map((u, i) => (
                <div key={i} className="row between" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                  <span className="row" style={{ gap: 8 }}>
                    <button type="button" aria-label="Supprimer le créneau urgent" onClick={() => setUrgentList(urgentList.filter((_, j) => j !== i))}
                      style={{ width: 28, height: 28, borderRadius: 14, border: 0, background: '#FF453A', color: '#FFF', fontSize: 18, lineHeight: '28px', cursor: 'pointer' }}>−</button>
                    Coupe urgente
                  </span>
                  <input className="input" style={{ width: 104, textAlign: 'center' }} type="time" step={300} aria-label="Heure du créneau urgent" value={u.time}
                    onChange={(e) => setUrgentList(urgentList.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} />
                </div>
              ))}
              <button type="button" className="row" onClick={addUrgent}
                style={{ padding: '14px 16px', background: 'none', border: 0, color: 'var(--text)', cursor: 'pointer', font: 'inherit' }}>
                <span style={{ width: 28, height: 28, borderRadius: 14, background: '#4C8DFF', color: '#FFF', fontSize: 20, lineHeight: '28px', textAlign: 'center' }} aria-hidden="true">+</span>
                Ajouter un créneau urgent
              </button>
            </div>
          </>
        ))}

        {tab === 'horaires' && <div className="card stack" style={{ gap: 0, padding: 0 }}>
          <div className="row between" style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <span>Jour travaillé</span>
            <Switch checked={working} onChange={setWorking} label="Jour travaillé" />
          </div>
          {working && (
            <>
              <div className="row between" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                <span>Horaires</span>
                <span className="row" style={{ gap: 6 }}>
                  <input className="input" style={{ width: 104, textAlign: 'center' }} type="time" step={300} aria-label="Début" value={startT} onChange={(e) => setStartT(e.target.value)} />
                  <span>–</span>
                  <input className="input" style={{ width: 104, textAlign: 'center' }} type="time" step={300} aria-label="Fin" value={endT} onChange={(e) => setEndT(e.target.value)} />
                </span>
              </div>
              {overnight && (
                <p className="small" style={{ margin: 0, padding: '12px 16px', lineHeight: 1.5, color: '#FFC24B', borderBottom: '1px solid var(--border)' }}>
                  Nocturne de {startT > NIGHT_START ? startT : NIGHT_START} à {endT}.{' '}
                  {startT < NIGHT_START ? `De ${startT} à ${NIGHT_START}, tarif normal.` : 'Pas de créneau au tarif normal.'}{' '}
                  Les clients réservent la nocturne sur le site : {NIGHT_SERVICES.map((s) => `${s.label.toLowerCase()} ${s.price} €`).join(', ')}.
                </p>
              )}
              {list.map((b, i) => (
                <div key={i} className="row between" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                  <span className="row" style={{ gap: 8 }}>
                    <button type="button" aria-label="Supprimer la pause" onClick={() => setList(list.filter((_, j) => j !== i))}
                      style={{ width: 28, height: 28, borderRadius: 14, border: 0, background: '#FF453A', color: '#FFF', fontSize: 18, lineHeight: '28px', cursor: 'pointer' }}>−</button>
                    Pause
                  </span>
                  <span className="row" style={{ gap: 6 }}>
                    <input className="input" style={{ width: 104, textAlign: 'center' }} type="time" step={300} aria-label="Début de la pause" value={b.start} onChange={(e) => updateBreak(i, 'start', e.target.value)} />
                    <span>–</span>
                    <input className="input" style={{ width: 104, textAlign: 'center' }} type="time" step={300} aria-label="Fin de la pause" value={b.end} onChange={(e) => updateBreak(i, 'end', e.target.value)} />
                  </span>
                </div>
              ))}
              <button type="button" className="row" onClick={() => setList([...list, { start: '13:00', end: '14:00' }])}
                style={{ padding: '14px 16px', background: 'none', border: 0, color: 'var(--text)', cursor: 'pointer', font: 'inherit' }}>
                <span style={{ width: 28, height: 28, borderRadius: 14, background: '#4C8DFF', color: '#FFF', fontSize: 20, lineHeight: '28px', textAlign: 'center' }} aria-hidden="true">+</span>
                Ajouter une pause
              </button>
            </>
          )}
        </div>}
        {tab === 'horaires' && !working && open && <p className="small muted" style={{ margin: 0 }}>Les RDV déjà pris ce jour-là restent dans ton planning.</p>}
        {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
      </div>
    </div>
  );
}

// ---------- Onglet Clients ----------
function AddClientSheet({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', email: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const { mail } = await api('/api/admin/clients', 'POST', f);
      onDone(mail === 'sent' ? 'Compte créé, mail envoyé' : mail === 'failed' ? 'Client ajouté, mais le mail n’est pas parti' : 'Client ajouté');
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  return (
    <Sheet onClose={onClose}>
      <h2 style={{ margin: 0 }}>Nouveau client</h2>
      <form onSubmit={submit} className="stack">
        <div className="grid2">
          <label className="field">Prénom<input className="input" required maxLength={60} autoComplete="off" value={f.firstName} onChange={set('firstName')} /></label>
          <label className="field">Nom (facultatif)<input className="input" maxLength={60} autoComplete="off" value={f.lastName} onChange={set('lastName')} /></label>
        </div>
        <label className="field">Téléphone (facultatif)<input className="input" type="tel" autoComplete="off" value={f.phone} onChange={set('phone')} /></label>
        <label className="field">Mail (facultatif)<input className="input" type="email" autoComplete="off" value={f.email} onChange={set('email')} /></label>
        <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>Avec un mail, le client reçoit un lien pour choisir son mot de passe.</p>
        {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Ajout…' : f.email.trim() ? 'Créer le compte et envoyer le mail' : 'Ajouter le client'}</button>
      </form>
    </Sheet>
  );
}

function ClientsTab({ flash }: { flash: (m: string) => void }) {
  const [q, setQ] = useState('');
  const [onlyBanned, setOnlyBanned] = useState(false);
  const [list, setList] = useState<ClientRow[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    api(`/api/admin/clients?q=${encodeURIComponent(q)}${onlyBanned ? '&banned=1' : ''}`).then((r) => { setList(r.clients); setTotal(r.total ?? null); }).catch(() => {});
  }, [q, onlyBanned]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  return (
    <>
      <div className="row between" style={{ alignItems: 'baseline' }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Clients</h1>
        {total !== null && <span className="muted small">{total} client{total > 1 ? 's' : ''} au total</span>}
      </div>
      <button className="btn btn-primary" onClick={() => setAdding(true)}>+ Nouveau client</button>
      <input className="input" placeholder="Rechercher (nom, téléphone, mail)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un client" />
      <label className="check"><input type="checkbox" checked={onlyBanned} onChange={(e) => setOnlyBanned(e.target.checked)} /> Seulement les clients bloqués</label>
      {list === null && <p className="muted">Chargement…</p>}
      {list?.length === 0 && <p className="muted">Aucun client.</p>}
      <div className="stack" style={{ gap: 8 }}>
        {list?.map((c) => (
          <div key={c.id} className="card stack" style={{ gap: 6, padding: '12px 14px' }}>
            <div className="row between">
              <strong>{c.first_name} {c.last_name}</strong>
              {c.banned && <span className="badge" style={{ color: 'var(--danger)' }}>BLOQUÉ</span>}
            </div>
            <span className="muted small">
              {c.phone ? <><a href={`tel:${c.phone}`}>{c.phone}</a> · <a href={`sms:${c.phone}`}>SMS</a></> : 'pas de tél.'} · {c.visits} RDV{c.noShows ? ` · ${c.noShows} lapin(s)` : ''}
            </span>
            <button className={`btn btn-sm ${c.banned ? 'btn-primary' : 'btn-danger'}`} onClick={async () => {
              await api('/api/admin/clients', 'PATCH', { id: c.id, banned: !c.banned });
              flash(c.banned ? 'Client débloqué' : 'Client bloqué'); load();
            }}>{c.banned ? 'Débloquer (après règlement)' : 'Bloquer'}</button>
          </div>
        ))}
      </div>
      {adding && (
        <AddClientSheet onClose={() => setAdding(false)} onDone={(msg) => {
          // Recherche et filtre remis à zéro : le nouveau client apparaît en haut de la liste.
          setAdding(false); setQ(''); setOnlyBanned(false); flash(msg);
          if (!q && !onlyBanned) load(); // sinon la remise à zéro recharge déjà la liste
        }} />
      )}
    </>
  );
}

// ---------- Onglet Réglages ----------
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function SettingsTab({ siteUrl, calendarUrl, vapidKey, flash }: { siteUrl: string; calendarUrl: string | null; vapidKey: string | null; flash: (m: string) => void }) {
  const [pushState, setPushState] = useState<string>('');

  async function enablePush() {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        setPushState('Sur iPhone : ajoute d’abord l’admin à ton écran d’accueil (Safari > Partager > Sur l’écran d’accueil), puis ouvre-la depuis l’icône.');
        return;
      }
      if (!vapidKey) { setPushState('Clé VAPID manquante dans Vercel.'); return; }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setPushState('Notifications refusées. Active-les dans Réglages iPhone > Notifications > EB Admin.'); return; }
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey) }));
      await api('/api/admin/push', 'POST', { subscription: sub.toJSON() });
      setPushState('Notifications activées. Tu devrais recevoir une notif de test.');
    } catch (e) {
      setPushState(`Erreur : ${(e as Error).message}`);
    }
  }

  return (
    <>
      <h1 style={{ margin: 0, fontSize: 22 }}>Réglages</h1>
      <div className="card stack">
        <strong>Notifications des nouveaux RDV</strong>
        <span className="muted small">À faire une fois, depuis l’icône EB Admin de ton écran d’accueil.</span>
        <button className="btn btn-primary" onClick={enablePush}>Activer les notifications</button>
        {pushState && <span className="small">{pushState}</span>}
      </div>
      <div className="card stack">
        <strong>Voir les RDV dans l’app Calendrier</strong>
        {calendarUrl ? (
          <>
            <span className="muted small">Appuie sur le bouton, puis « S’abonner ». Mise à jour automatique (pas instantanée), en lecture seule.</span>
            <a className="btn btn-light" href={calendarUrl}>S’abonner au calendrier</a>
            <button className="btn btn-ghost btn-sm" onClick={async () => {
              try { await navigator.clipboard.writeText(calendarUrl); flash('Lien copié'); } catch { flash('Copie impossible'); }
            }}>Copier le lien</button>
          </>
        ) : <span className="muted small">CALENDAR_KEY manquant dans Vercel.</span>}
      </div>
      <div className="card stack">
        <strong>Lien du site client</strong>
        <span className="muted small">À mettre dans tes stories ou à envoyer à tes clients.</span>
        <span style={{ overflowWrap: 'anywhere', userSelect: 'all', WebkitUserSelect: 'all' }}>{siteUrl}</span>
        <button className="btn btn-light" onClick={async () => {
          try { await navigator.clipboard.writeText(siteUrl); flash('Lien du site copié'); } catch { flash('Copie impossible'); }
        }}>Copier le lien du site</button>
        <a className="btn btn-ghost btn-sm" href="/" target="_blank">Voir le site client</a>
      </div>
      <button className="btn btn-danger" onClick={async () => { await api('/api/admin/logout', 'POST'); window.location.href = '/admin/login'; }}>Se déconnecter</button>
    </>
  );
}
