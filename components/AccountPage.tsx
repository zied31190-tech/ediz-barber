'use client';

import { useEffect, useState } from 'react';
import AccountLogin from './AccountLogin';
import { BackIcon } from './Logo';
import { SALON } from '@/lib/config';
import { frenchDate, parisDay, parisHM } from '@/lib/time';

type Appt = { starts_at: string; ends_at: string; cancel_token: string; services: { name: string; price_eur: number } | null };
type Me = {
  client: { firstName: string; lastName: string; phone: string | null; email: string | null } | null;
  pending?: string | null;
  upcoming?: Appt[];
};

// Page "Mon compte" : connexion, infos du client et ses prochains RDV.
export default function AccountPage() {
  const [me, setMe] = useState<Me | null>(null);

  async function load() {
    const res = await fetch('/api/compte/moi', { cache: 'no-store' });
    setMe(await res.json());
  }
  async function logout() {
    await fetch('/api/compte/deconnexion', { method: 'POST' });
    load();
  }
  useEffect(() => { load(); }, []);

  return (
    <main className="page">
      <div className="row">
        <a href="/" className="icon-btn" aria-label="Retour"><BackIcon /></a>
        <h1 style={{ margin: 0, fontSize: 22 }}>Mon compte</h1>
      </div>

      {me === null && <p className="muted">Chargement…</p>}
      {me && !me.client && <AccountLogin startAtProfile={!!me.pending} onDone={load} />}

      {me?.client && (
        <>
          <div className="card stack" style={{ gap: 4 }}>
            <strong style={{ fontSize: 18 }}>{me.client.firstName} {me.client.lastName}</strong>
            <span className="muted small">{me.client.phone}</span>
            <span className="muted small">{me.client.email}</span>
          </div>

          <div className="stack" style={{ gap: 10 }}>
            <span className="small muted" style={{ letterSpacing: 2 }}>MES PROCHAINS RDV</span>
            {me.upcoming?.length === 0 && <p className="muted" style={{ margin: 0 }}>Aucun RDV à venir.</p>}
            {me.upcoming?.map((a) => {
              const start = new Date(a.starts_at);
              const d = frenchDate(parisDay(start));
              return (
                <a key={a.cancel_token} href={`/rdv/${a.cancel_token}`} className="card card-link">
                  <span className="stack" style={{ gap: 4 }}>
                    <span style={{ fontWeight: 600 }}>{d[0].toUpperCase() + d.slice(1)}</span>
                    <span className="muted small">{parisHM(start)} – {parisHM(new Date(a.ends_at))} · {a.services?.name}</span>
                  </span>
                  <span className="display" style={{ fontWeight: 700 }}>{a.services?.price_eur} €</span>
                </a>
              );
            })}
          </div>

          <a href="/" className="btn btn-primary">Prendre un RDV</a>
          <span className="muted small" style={{ lineHeight: 1.5 }}>
            Une info à changer (numéro, mail) ? Écris-moi sur Instagram : <a href={SALON.instagramUrl}>@{SALON.instagram}</a>
          </span>
          <button type="button" className="btn btn-ghost" style={{ marginTop: 'auto' }} onClick={logout}>Se déconnecter</button>
        </>
      )}
    </main>
  );
}
