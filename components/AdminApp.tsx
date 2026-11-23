'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppointmentFull, Service } from '@/lib/supabase';
import { addDays, frenchDate, parisDay, parisHM, parisToDate, shortDay } from '@/lib/time';

// ---------- Types et petits utilitaires ----------
type Block = { id: number; starts_at: string; ends_at: string; label: string };
type OpenDay = { day: string; start_time: string; end_time: string };
type Agenda = { appointments: AppointmentFull[]; blocks: Block[]; days: OpenDay[]; services: Service[] };
type ClientRow = { id: number; first_name: string; last_name: string; phone: string | null; email: string | null; banned: boolean; visits: number; noShows: number };

type Tab = 'planning' | 'horaires' | 'clients' | 'reglages';
type View = 'jour' | 'semaine' | 'mois' | 'liste';

const today = () => parisDay(new Date());
const hm = (t: string) => t.slice(0, 5);
const dowIndex = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // lundi = 0
};
const mondayOf = (date: string) => addDays(date, -dowIndex(date));
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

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
  if (view === 'semaine') { const m = mondayOf(cursor); return [m, addDays(m, 6)]; }
  if (view === 'mois') {
    const first = cursor.slice(0, 8) + '01';
    const start = mondayOf(first);
    return [start, addDays(start, 41)];
  }
  return [today(), addDays(today(), 30)];
}

// ---------- Composant principal ----------
export default function AdminApp({ calendarUrl, vapidKey }: { calendarUrl: string | null; vapidKey: string | null }) {
  const [tab, setTab] = useState<Tab>('planning');
  const [view, setView] = useState<View>('jour');
  const [cursor, setCursor] = useState(today());
  const [agenda, setAgenda] = useState<Agenda | null>(null);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<AppointmentFull | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<Block | null>(null);
  const [adding, setAdding] = useState(false);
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

  const move = (dir: number) => {
    if (view === 'jour') setCursor(addDays(cursor, dir));
    else if (view === 'semaine') setCursor(addDays(cursor, 7 * dir));
    else if (view === 'mois') {
      const [y, m] = cursor.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      setCursor(d.toISOString().slice(0, 10));
    }
  };

  const title = (() => {
    if (view === 'jour') return cap(frenchDate(cursor));
    if (view === 'semaine') { const m = mondayOf(cursor); return `Semaine du ${shortDay(m).num} ${frenchDate(m).split(' ')[2]}`; }
    if (view === 'mois') return cap(frenchDate(cursor.slice(0, 8) + '01').split(' ').slice(2).join(' ')) + ' ' + cursor.slice(0, 4);
    return 'Prochains RDV';
  })();

  const booked = (agenda?.appointments || []).filter((a) => a.status === 'booked');
  const total = booked.reduce((s, a) => s + a.services.price_eur, 0);

  return (
    <div className="admin">
      {tab === 'planning' && (
        <>
          <div className="row between">
            <h1 style={{ margin: 0, fontSize: 22 }}>{title}</h1>
            <span className="muted small">{booked.length} RDV · {total} €</span>
          </div>
          <div className="tabs" role="tablist">
            {(['jour', 'semaine', 'mois', 'liste'] as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={view === v} className={`tab ${view === v ? 'active' : ''}`} onClick={() => setView(v)}>
                {cap(v)}
              </button>
            ))}
          </div>
          {view !== 'liste' && (
            <div className="row between">
              <button className="btn btn-ghost btn-sm" onClick={() => move(-1)} aria-label="Précédent">‹</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setCursor(today())}>Aujourd’hui</button>
              <button className="btn btn-ghost btn-sm" onClick={() => move(1)} aria-label="Suivant">›</button>
            </div>
          )}
          {!agenda && <p className="muted">Chargement…</p>}
          {agenda && view === 'jour' && (
            <DayView date={cursor} agenda={agenda} onAppt={setSelected} onBlock={setSelectedBlock} />
          )}
          {agenda && view === 'semaine' && (
            <WeekView start={mondayOf(cursor)} agenda={agenda} onDay={(d) => { setCursor(d); setView('jour'); }} />
          )}
          {agenda && view === 'mois' && (
            <MonthView cursor={cursor} agenda={agenda} onDay={(d) => { setCursor(d); setView('jour'); }} />
          )}
          {agenda && view === 'liste' && <ListView agenda={agenda} onAppt={setSelected} />}
          <button className="fab" aria-label="Ajouter un RDV ou une pause" onClick={() => setAdding(true)}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </>
      )}

      {tab === 'horaires' && <HoursTab flash={flash} />}
      {tab === 'clients' && <ClientsTab flash={flash} />}
      {tab === 'reglages' && <SettingsTab calendarUrl={calendarUrl} vapidKey={vapidKey} flash={flash} />}

      {selected && (
        <ApptSheet appt={selected} onClose={() => setSelected(null)} onDone={(m) => { setSelected(null); flash(m); refresh(); }} />
      )}
      {selectedBlock && (
        <Sheet onClose={() => setSelectedBlock(null)}>
          <h2 style={{ margin: 0 }}>{selectedBlock.label}</h2>
          <p className="muted" style={{ margin: 0 }}>{parisHM(new Date(selectedBlock.starts_at))} – {parisHM(new Date(selectedBlock.ends_at))}</p>
          <button className="btn btn-danger" onClick={async () => {
            await api(`/api/admin/blocks?id=${selectedBlock.id}`, 'DELETE');
            setSelectedBlock(null); flash('Pause supprimée'); refresh();
          }}>Supprimer la pause</button>
        </Sheet>
      )}
      {adding && agenda && (
        <AddSheet services={agenda.services} date={view === 'jour' ? cursor : today()} onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); flash(m); refresh(); }} />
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
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)} aria-current={tab === t}>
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

function DayView({ date, agenda, onAppt, onBlock }: {
  date: string; agenda: Agenda; onAppt: (a: AppointmentFull) => void; onBlock: (b: Block) => void;
}) {
  const rows = useMemo(() => {
    const open = agenda.days.find((d) => d.day === date);
    const events: Row[] = [
      ...agenda.appointments.filter((a) => parisDay(new Date(a.starts_at)) === date)
        .map((a) => ({ kind: 'appt' as const, start: new Date(a.starts_at), end: new Date(a.ends_at), appt: a })),
      ...agenda.blocks.filter((b) => parisDay(new Date(b.starts_at)) === date)
        .map((b) => ({ kind: 'block' as const, start: new Date(b.starts_at), end: new Date(b.ends_at), block: b })),
    ].sort((a, b) => a.start.getTime() - b.start.getTime());
    if (!open) return { open: null, rows: events };

    // On intercale les créneaux libres (par tranches de 30 min) entre les RDV et les pauses.
    const out: Row[] = [];
    const openStart = parisToDate(date, open.start_time);
    const openEnd = parisToDate(date, open.end_time);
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
  }, [agenda, date]);

  return (
    <div className="timeline">
      {!rows.open && (
        <div className="tl-row"><div className="tl-box tl-closed">Journée non ouverte · va dans « Horaires » pour l’ouvrir</div></div>
      )}
      {rows.rows.map((r, i) => (
        <div className="tl-row" key={i}>
          <span className="tl-time">{parisHM(r.start)}</span>
          {r.kind === 'appt' && (
            <button className={`tl-box ${r.appt.status === 'no_show' ? 'tl-noshow' : 'tl-rdv'}`} onClick={() => onAppt(r.appt)}>
              <span className="stack" style={{ gap: 2 }}>
                <span style={{ fontSize: 12, opacity: 0.8 }}>{parisHM(r.start)} – {parisHM(r.end)}{r.appt.status === 'no_show' ? ' · lapin' : ''}</span>
                <span style={{ fontWeight: 600 }}>{r.appt.clients.first_name} {r.appt.clients.last_name} · {r.appt.services.name}</span>
              </span>
              {r.appt.is_first_visit && <span className="badge">NOUVEAU</span>}
            </button>
          )}
          {r.kind === 'block' && (
            <button className="tl-box tl-pause" onClick={() => onBlock(r.block)}>
              <span className="stack" style={{ gap: 2 }}>
                <span style={{ fontSize: 12, opacity: 0.8 }}>{parisHM(r.start)} – {parisHM(r.end)}</span>
                <span style={{ fontWeight: 600 }}>{r.block.label}</span>
              </span>
            </button>
          )}
          {r.kind === 'free' && <div className="tl-box tl-free">Libre</div>}
        </div>
      ))}
    </div>
  );
}

// ---------- Vue Semaine ----------
function WeekView({ start, agenda, onDay }: { start: string; agenda: Agenda; onDay: (d: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="week">
      {days.map((d) => {
        const sd = shortDay(d);
        const items = agenda.appointments.filter((a) => a.status === 'booked' && parisDay(new Date(a.starts_at)) === d);
        const open = agenda.days.some((o) => o.day === d);
        return (
          <div className="week-col" key={d}>
            <button className="week-head" onClick={() => onDay(d)} style={d === today() ? { background: 'var(--text)', color: 'var(--bg)' } : undefined}>
              {sd.dow}<br /><strong>{sd.num}</strong>
              {!open && <><br /><span style={{ fontSize: 10 }}>fermé</span></>}
            </button>
            {items.map((a) => (
              <button key={a.id} className="week-item" style={{ border: 0, textAlign: 'left', cursor: 'pointer' }} onClick={() => onDay(d)}>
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
          const n = agenda.appointments.filter((a) => a.status === 'booked' && parisDay(new Date(a.starts_at)) === d).length;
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
function ListView({ agenda, onAppt }: { agenda: Agenda; onAppt: (a: AppointmentFull) => void }) {
  const upcoming = agenda.appointments.filter((a) => new Date(a.ends_at) > new Date());
  if (upcoming.length === 0) return <p className="muted">Aucun RDV à venir.</p>;
  let lastDay = '';
  return (
    <div className="stack" style={{ gap: 8 }}>
      {upcoming.map((a) => {
        const d = parisDay(new Date(a.starts_at));
        const head = d !== lastDay ? <h3 key={`h${d}`} style={{ margin: '10px 0 0', fontSize: 15 }}>{cap(frenchDate(d))}</h3> : null;
        lastDay = d;
        return (
          <div key={a.id} className="stack" style={{ gap: 8 }}>
            {head}
            <button className={`tl-box ${a.status === 'no_show' ? 'tl-noshow' : 'tl-rdv'}`} onClick={() => onAppt(a)}>
              <span>{parisHM(new Date(a.starts_at))} · <strong>{a.clients.first_name} {a.clients.last_name}</strong> · {a.services.name}</span>
              {a.is_first_visit && <span className="badge">NOUVEAU</span>}
            </button>
          </div>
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
        <span className="muted">{cap(frenchDate(parisDay(start)))} · {parisHM(start)} – {parisHM(new Date(appt.ends_at))}</span>
        {appt.clients.phone && <a href={`tel:${appt.clients.phone}`}>📞 {appt.clients.phone}</a>}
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

function AddSheet({ services, date, onClose, onDone }: { services: Service[]; date: string; onClose: () => void; onDone: (m: string) => void }) {
  const [mode, setMode] = useState<'rdv' | 'pause'>('rdv');
  const [f, setF] = useState({ serviceId: services[0]?.id ?? 0, date, time: '14:00', end: '15:00', label: 'Pause', firstName: '', lastName: '', phone: '', email: '' });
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
        <button type="button" className={`tab ${mode === 'rdv' ? 'active' : ''}`} onClick={() => setMode('rdv')}>RDV</button>
        <button type="button" className={`tab ${mode === 'pause' ? 'active' : ''}`} onClick={() => setMode('pause')}>Pause</button>
      </div>
      <form onSubmit={submit} className="stack">
        <div className="grid2">
          <label className="field">Date<input className="input" type="date" required value={f.date} onChange={set('date')} /></label>
          <label className="field">{mode === 'rdv' ? 'Heure' : 'Début'}<input className="input" type="time" step={300} required value={f.time} onChange={set('time')} /></label>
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
              <label className="field">Prénom<input className="input" required value={f.firstName} onChange={set('firstName')} /></label>
              <label className="field">Nom<input className="input" value={f.lastName} onChange={set('lastName')} /></label>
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

// ---------- Onglet Horaires ----------
function HoursTab({ flash }: { flash: (m: string) => void }) {
  const [days, setDays] = useState<OpenDay[] | null>(null);
  const [f, setF] = useState(() => {
    let saved = { start: '14:00', end: '21:30' };
    try { saved = JSON.parse(localStorage.getItem('eb-hours') || 'null') || saved; } catch {}
    return { date: today(), ...saved };
  });
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api(`/api/admin/agenda?from=${today()}&to=${addDays(today(), 60)}`).then((a: Agenda) => setDays(a.days)).catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function open(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api('/api/admin/days', 'POST', f);
      try { localStorage.setItem('eb-hours', JSON.stringify({ start: f.start, end: f.end })); } catch {}
      flash('Journée ouverte');
      setF({ ...f, date: addDays(f.date, 1) });
      load();
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <>
      <h1 style={{ margin: 0, fontSize: 22 }}>Horaires</h1>
      <p className="muted small" style={{ margin: 0 }}>Les clients ne voient que les journées que tu ouvres ici. Pour une pause, utilise le bouton + du planning.</p>
      <form onSubmit={open} className="card stack">
        <strong>Ouvrir une journée</strong>
        <label className="field">Date<input className="input" type="date" required min={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <div className="grid2">
          <label className="field">Ouverture<input className="input" type="time" step={300} required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
          <label className="field">Fermeture<input className="input" type="time" step={300} required value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
        </div>
        {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
        <button className="btn btn-primary">Ouvrir {cap(frenchDate(f.date))}</button>
      </form>
      <h2 style={{ margin: '8px 0 0', fontSize: 17 }}>Journées ouvertes</h2>
      {days === null && <p className="muted">Chargement…</p>}
      {days?.length === 0 && <p className="muted">Aucune journée ouverte pour l’instant.</p>}
      <div className="stack" style={{ gap: 8 }}>
        {days?.map((d) => (
          <div key={d.day} className="card row between" style={{ padding: '10px 14px' }}>
            <span><strong>{cap(frenchDate(d.day))}</strong><br /><span className="muted small">{hm(d.start_time)} – {hm(d.end_time)}</span></span>
            <button className="btn btn-danger btn-sm" onClick={async () => {
              if (!confirm('Fermer cette journée ? Les RDV déjà pris restent, mais plus personne ne pourra réserver ce jour-là.')) return;
              await api(`/api/admin/days?date=${d.day}`, 'DELETE'); flash('Journée fermée'); load();
            }}>Fermer</button>
          </div>
        ))}
      </div>
    </>
  );
}

// ---------- Onglet Clients ----------
function ClientsTab({ flash }: { flash: (m: string) => void }) {
  const [q, setQ] = useState('');
  const [onlyBanned, setOnlyBanned] = useState(false);
  const [list, setList] = useState<ClientRow[] | null>(null);

  const load = useCallback(() => {
    api(`/api/admin/clients?q=${encodeURIComponent(q)}${onlyBanned ? '&banned=1' : ''}`).then((r) => setList(r.clients)).catch(() => {});
  }, [q, onlyBanned]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  return (
    <>
      <h1 style={{ margin: 0, fontSize: 22 }}>Clients</h1>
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
              {c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : 'pas de tél.'} · {c.visits} RDV{c.noShows ? ` · ${c.noShows} lapin(s)` : ''}
            </span>
            <button className={`btn btn-sm ${c.banned ? 'btn-primary' : 'btn-danger'}`} onClick={async () => {
              await api('/api/admin/clients', 'PATCH', { id: c.id, banned: !c.banned });
              flash(c.banned ? 'Client débloqué' : 'Client bloqué'); load();
            }}>{c.banned ? 'Débloquer (après règlement)' : 'Bloquer'}</button>
          </div>
        ))}
      </div>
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

function SettingsTab({ calendarUrl, vapidKey, flash }: { calendarUrl: string | null; vapidKey: string | null; flash: (m: string) => void }) {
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
      <a className="btn btn-ghost" href="/" target="_blank">Voir le site client</a>
      <button className="btn btn-danger" onClick={async () => { await api('/api/admin/logout', 'POST'); window.location.href = '/admin/login'; }}>Se déconnecter</button>
    </>
  );
}
