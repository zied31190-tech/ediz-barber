'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Service } from '@/lib/supabase';
import { RULES, SALON, URGENT } from '@/lib/config';
import { frenchDate, shortDay } from '@/lib/time';
import { BackIcon, InstagramIcon } from './Logo';
import AccountLogin from './AccountLogin';

type Day = { date: string; slots: string[] };
type Me = { client: { firstName: string; lastName: string; phone: string | null; email: string | null } | null };

// Parcours de réservation : 1) jour + créneau  2) connexion (si besoin) + règles  -> page de confirmation
export default function BookingFlow({ service }: { service: Service }) {
  const router = useRouter();
  const [days, setDays] = useState<Day[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [me, setMe] = useState<Me | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banned, setBanned] = useState(false);
  const [sending, setSending] = useState(false);

  async function loadSlots() {
    const res = await fetch(`/api/slots?service=${service.id}`, { cache: 'no-store' });
    const json = await res.json();
    const list: Day[] = json.days || [];
    setDays(list);
    const first = list.find((d) => d.slots.length > 0);
    setDate((cur) => cur ?? first?.date ?? null);
  }

  async function loadMe() {
    const res = await fetch('/api/compte/moi', { cache: 'no-store' });
    setMe(await res.json());
  }

  async function logout() {
    await fetch('/api/compte/deconnexion', { method: 'POST' });
    setAccepted(false);
    loadMe();
  }

  useEffect(() => {
    loadSlots();
    loadMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const day = days?.find((d) => d.date === date);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSending(true);
    const res = await fetch('/api/book', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceId: service.id, date, time, accepted }),
    });
    const json = await res.json();
    setSending(false);
    if (res.ok) {
      router.push(`/rdv/${json.token}?nouveau=1`);
      return;
    }
    if (json.login) { loadMe(); return; } // déconnecté entre-temps : on réaffiche la connexion
    setError(json.error || 'Erreur, réessaie.');
    if (json.banned) setBanned(true);
    if (res.status === 409) {
      // Créneau pris entre-temps : on recharge et on revient au choix du créneau.
      setTime(null);
      setStep(1);
      loadSlots();
    }
  }

  const header = (
    <div className="row">
      {step === 1 ? (
        <a href="/" className="icon-btn" aria-label="Retour"><BackIcon /></a>
      ) : (
        <button type="button" className="icon-btn" aria-label="Retour" onClick={() => setStep(1)}><BackIcon /></button>
      )}
      <div className="stack" style={{ gap: 2 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>{step === 1 ? 'Choisis ton créneau' : me?.client ? 'Confirme ton RDV' : 'Ton compte'}</h1>
        <span className="muted small">
          {service.name} · {service.price_eur} €{step === 2 && date && time ? ` · ${frenchDate(date)} à ${time}` : ''}
        </span>
      </div>
    </div>
  );

  if (step === 1) {
    return (
      <main className="page">
        {header}
        {days === null && <p className="muted">Chargement…</p>}
        {/* Aucune journée ouverte, ou toutes les journées ouvertes sont complètes */}
        {days !== null && !days.some((d) => d.slots.length > 0) && (
          <div className="card stack">
            <strong className="display" style={{ fontSize: 18 }}>Pas de dispo pour le moment</strong>
            <span className="muted small" style={{ lineHeight: 1.5 }}>
              {days.length === 0
                ? 'Les prochains créneaux sont ouverts au fur et à mesure.'
                : 'Toutes les journées ouvertes sont complètes.'}{' '}
              Repasse un peu plus tard, ou écris-moi sur Instagram pour savoir quand j’ouvre les prochains jours.
            </span>
            <a href="/" className="btn btn-ghost">Retour à l’accueil</a>
          </div>
        )}
        {/* Coupe urgente : seulement quand il n'y a plus aucune dispo, à voir directement sur Instagram */}
        {days !== null && !days.some((d) => d.slots.length > 0) && (
          <div className="card stack urgent">
            <div className="row between">
              <strong className="display" style={{ fontSize: 20 }}>{URGENT.name}</strong>
              <span className="display urgent-price">{URGENT.price} €</span>
            </div>
            <span className="small" style={{ lineHeight: 1.5 }}>
              Pas eu le temps de réserver et besoin d’une coupe en dernière minute ? Écris-moi directement sur Instagram, on voit ensemble si je peux te prendre.
            </span>
            <a href={SALON.instagramUrl} className="btn btn-primary" style={{ gap: 10 }}><InstagramIcon /> Demander une coupe urgente</a>
          </div>
        )}
        {days && days.some((d) => d.slots.length > 0) && (
          <>
            <div className="days" role="group" aria-label="Jours">
              {days.map((d) => {
                const sd = shortDay(d.date);
                const full = d.slots.length === 0;
                return (
                  <button
                    key={d.date}
                    type="button"
                    disabled={full}
                    className={`day ${d.date === date ? 'selected' : ''}`}
                    onClick={() => { setDate(d.date); setTime(null); }}
                    aria-pressed={d.date === date}
                  >
                    <span style={{ fontSize: 12 }}>{sd.dow}</span>
                    <span className="num">{sd.num}</span>
                    <span className="lbl">{full ? 'complet' : `${d.slots.length} dispo`}</span>
                  </button>
                );
              })}
            </div>
            {day && (
              <div className="stack" style={{ gap: 10 }}>
                <span className="small muted" style={{ letterSpacing: 2 }}>{frenchDate(day.date).toUpperCase()}</span>
                <div className="slots">
                  {day.slots.map((t) => (
                    <button key={t} type="button" className={`slot ${t === time ? 'selected' : ''}`} onClick={() => setTime(t)} aria-pressed={t === time}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {error && <p className="error">{error}</p>}
            <button type="button" className="btn btn-primary" style={{ marginTop: 'auto' }} disabled={!time} onClick={() => { setError(null); setStep(2); }}>
              {time && date ? `Continuer · ${shortDay(date).dow} ${shortDay(date).num} à ${time}` : 'Choisis un créneau'}
            </button>
          </>
        )}
      </main>
    );
  }

  return (
    <main className="page">
      {header}
      {me === null && <p className="muted">Chargement…</p>}
      {me && !me.client && <AccountLogin onDone={loadMe} />}
      {me?.client && (
        <form onSubmit={submit} className="stack" style={{ gap: 14, flex: 1 }}>
          <div className="card stack" style={{ gap: 4 }}>
            <span className="muted small">Réservé au nom de</span>
            <strong>{me.client.firstName} {me.client.lastName}</strong>
            <span className="muted small">{me.client.phone} · {me.client.email}</span>
            <button type="button" className="small" onClick={logout}
              style={{ alignSelf: 'flex-start', background: 'none', border: 0, padding: '6px 0 0', color: 'var(--accent)', textDecoration: 'underline', cursor: 'pointer' }}>
              Ce n’est pas toi ? Se déconnecter
            </button>
          </div>

          <div className="card rules stack" style={{ gap: 10 }}>
            <strong className="display" style={{ fontSize: 15 }}>À lire avant de réserver</strong>
            {RULES.map((r) => <p key={r}>• {r}</p>)}
          </div>
          <label className="check">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            J&apos;ai lu et j&apos;accepte ces règles.
          </label>

          {error && (
            <p className="error">
              {error}{' '}
              {banned && <a href={SALON.instagramUrl}>@{SALON.instagram}</a>}
            </p>
          )}
          <button type="submit" className="btn btn-primary" style={{ marginTop: 'auto' }} disabled={!accepted || sending}>
            {sending ? 'Réservation…' : 'Confirmer le rendez-vous'}
          </button>
        </form>
      )}
    </main>
  );
}
