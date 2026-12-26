'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Service } from '@/lib/supabase';
import type { NightOpening } from '@/lib/night-booking';
import { RULES, SALON } from '@/lib/config';
import { NIGHT_EXTRA, nightInstant, nightService } from '@/lib/night';
import { dayLabel, frenchDate, isAfterMidnight, shortHour } from '@/lib/time';
import { BackIcon } from './Logo';
import AccountLogin from './AccountLogin';

type Me = { client: { firstName: string; lastName: string; phone: string | null; email: string | null } | null };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// Réservation d'une nocturne : 1) prestation + créneau  2) connexion (si besoin) + règles et tarif  -> page du RDV
export default function NightFlow({ night, services }: { night: NightOpening; services: Service[] }) {
  const router = useRouter();
  const [slots, setSlots] = useState(night.slots);
  const [service, setService] = useState<Service | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [me, setMe] = useState<Me | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banned, setBanned] = useState(false);
  const [sending, setSending] = useState(false);

  const loadMe = useCallback(async () => {
    const res = await fetch('/api/compte/moi', { cache: 'no-store' });
    setMe(await res.json());
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);

  async function logout() {
    await fetch('/api/compte/deconnexion', { method: 'POST' });
    setAccepted(false);
    loadMe();
  }

  const at = (t: string) => nightInstant(night.date, t);
  const label = (s: Service) => nightService(s.name)?.label ?? s.name;
  const early = slots.filter((t) => !isAfterMidnight(at(t)));
  const late = slots.filter((t) => isAfterMidnight(at(t)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!service || !time) return;
    setError(null);
    setSending(true);
    try {
      const res = await fetch('/api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ night: true, serviceId: service.id, date: night.date, time, accepted }),
      });
      const json = await res.json();
      if (res.ok) { router.push(`/rdv/${json.token}?nouveau=1`); return; }
      if (json.login) { loadMe(); setSending(false); return; }
      setError(json.error || 'Erreur, réessaie.');
      if (json.banned) setBanned(true);
      if (res.status === 409) {
        // Créneau pris entre-temps : on recharge et on revient au choix.
        setTime(null);
        setStep(1);
        const fresh = await fetch(`/api/nocturne?date=${night.date}`, { cache: 'no-store' }).then((r) => r.json());
        setSlots(fresh.slots);
      }
    } catch {
      setError('Problème de connexion, réessaie.');
    }
    setSending(false);
  }

  const slotButton = (t: string) => (
    <button key={t} type="button" className={`slot ${t === time ? 'selected' : ''}`} onClick={() => setTime(t)} aria-pressed={t === time}>{t}</button>
  );

  if (step === 1) {
    return (
      <main className="page night">
        <div className="row">
          <a href="/" className="icon-btn" aria-label="Retour" style={{ flexShrink: 0 }}><BackIcon /></a>
          <div className="stack" style={{ gap: 2 }}>
            <h1 className="night-text" style={{ margin: 0, fontSize: 24 }}>Nocturne</h1>
            <span style={{ fontSize: 14 }}>{cap(frenchDate(night.date))}, de {shortHour(night.start)} à {shortHour(night.end)}</span>
          </div>
        </div>
        <div className="night-notice"><strong>Les prix augmentent pour cette soirée.</strong><br />{NIGHT_EXTRA} € de plus qu’en journée, sur chaque prestation.</div>

        {slots.length === 0 ? (
          <div className="card stack">
            <strong className="display" style={{ fontSize: 18 }}>La nocturne est complète</strong>
            <a href="/" className="btn btn-ghost">Retour à l’accueil</a>
          </div>
        ) : (
          <>
            <div className="stack" style={{ gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 17 }}>Ta prestation</h2>
              {services.map((s) => (
                <button key={s.id} type="button" className={`night-service ${service?.id === s.id ? 'selected' : ''}`} aria-pressed={service?.id === s.id} onClick={() => setService(s)}>
                  <span className="stack" style={{ gap: 3 }}>
                    <span style={{ fontWeight: 600 }}>{label(s)}</span>
                    <span className="muted small">{s.duration_min} min</span>
                  </span>
                  <span className="stack" style={{ gap: 1, alignItems: 'flex-end' }}>
                    <span className="display night-text" style={{ fontWeight: 700, fontSize: 24 }}>{s.price_eur} €</span>
                    <span className="muted" style={{ fontSize: 12 }}>{s.price_eur - NIGHT_EXTRA} € en journée</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="stack" style={{ gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 17 }}>Ton créneau</h2>
              {early.length > 0 && <div className="slots">{early.map(slotButton)}</div>}
              {late.length > 0 && (
                <>
                  <span className="muted small">Après minuit ({dayLabel(at(late[0]))})</span>
                  <div className="slots">{late.map(slotButton)}</div>
                </>
              )}
            </div>
            {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
            <button type="button" className="btn btn-night" style={{ marginTop: 'auto' }} disabled={!service || !time} onClick={() => { setError(null); setAccepted(false); setStep(2); }}>
              {!service ? 'Choisis ta prestation' : !time ? 'Choisis un créneau' : `Continuer à ${time}, ${service.price_eur} €`}
            </button>
          </>
        )}
      </main>
    );
  }

  return (
    <main className="page night">
      <div className="row">
        <button type="button" className="icon-btn" aria-label="Retour" onClick={() => setStep(1)}><BackIcon /></button>
        <h1 style={{ margin: 0, fontSize: 24 }}>{me?.client ? 'Confirme ton RDV' : 'Ton compte'}</h1>
      </div>
      {service && time && (
        <div className="night-recap">
          <span className="stack" style={{ gap: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Nocturne, {dayLabel(at(time))}</span>
            <span className="display" style={{ fontWeight: 700, fontSize: 22 }}>{label(service)}</span>
            <span className="display" style={{ fontWeight: 700, fontSize: 22 }}>{service.price_eur} €</span>
          </span>
          <span className="display" style={{ fontWeight: 700, fontSize: 44, lineHeight: 1 }}>{time}</span>
        </div>
      )}
      {me === null && <p className="muted">Chargement…</p>}
      {me && !me.client && <AccountLogin onDone={loadMe} />}
      {me?.client && service && (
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
            <span>J’ai lu ces règles et j’accepte le tarif nocturne de {service.price_eur} €.</span>
          </label>
          {error && <p className="error" style={{ margin: 0 }}>{error}{' '}{banned && <a href={SALON.instagramUrl}>@{SALON.instagram}</a>}</p>}
          <button type="submit" className="btn btn-night" style={{ marginTop: 'auto' }} disabled={!accepted || sending}>
            {sending ? 'Réservation…' : 'Confirmer le rendez-vous'}
          </button>
        </form>
      )}
    </main>
  );
}
