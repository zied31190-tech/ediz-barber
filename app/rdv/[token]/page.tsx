import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ClientNotifyButton from '@/components/ClientNotifyButton';
import { db, AppointmentFull } from '@/lib/supabase';
import { SALON } from '@/lib/config';
import { frenchDate, parisDay, parisHM } from '@/lib/time';

export const dynamic = 'force-dynamic';

// Permet au client d'ajouter sa page de RDV sur l'écran d'accueil (nécessaire pour les notifications sur iPhone).
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: 'Ton RDV · Ediz Barber',
    manifest: `/api/manifest/${token}`,
    appleWebApp: { capable: true, title: 'Ediz Barber', statusBarStyle: 'black-translucent' },
    robots: { index: false, follow: false },
  };
}

// Page du RDV : confirmation juste après la réservation, et lien "voir mon RDV" envoyé par mail.
export default async function RdvPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ nouveau?: string }>;
}) {
  const { token } = await params;
  const { nouveau } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(token)) notFound();
  const { data } = await db().from('appointments').select('*, clients(*), services(*)').eq('cancel_token', token).maybeSingle();
  const a = data as AppointmentFull | null;
  if (!a) notFound();

  const start = new Date(a.starts_at);
  const end = new Date(a.ends_at);
  const cancelled = a.status === 'cancelled';
  const past = start < new Date();
  const date = frenchDate(parisDay(start));

  return (
    <main className="page" style={{ alignItems: 'center', paddingTop: 48 }}>
      <svg width="96" height="96" viewBox="0 0 200 200" aria-hidden="true" style={{ filter: `drop-shadow(0 0 12px ${cancelled ? 'rgba(255,138,128,0.5)' : 'rgba(155,227,168,0.55)'})` }}>
        <polygon points="100,10 178,55 178,145 100,190 22,145 22,55" fill="none" stroke={cancelled ? '#FF8A80' : '#9BE3A8'} strokeWidth="9" strokeLinejoin="round" />
        {cancelled ? (
          <path d="M70 70 L130 130 M130 70 L70 130" stroke="#FF8A80" strokeWidth="12" strokeLinecap="round" />
        ) : (
          <path d="M62 102 L88 128 L140 74" fill="none" stroke="#9BE3A8" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>

      <div className="stack" style={{ alignItems: 'center', gap: 6, textAlign: 'center' }}>
        <h1 style={{ margin: 0, fontSize: 28 }}>
          {cancelled ? 'RDV annulé' : nouveau ? 'C’est réservé !' : 'Ton rendez-vous'}
        </h1>
        {!cancelled && nouveau && <p className="muted" style={{ margin: 0 }}>Un mail de confirmation t’a été envoyé.</p>}
      </div>

      {!cancelled && nouveau && (
        <div className="card stack" role="note" style={{ alignSelf: 'stretch', gap: 6, borderColor: '#B8860B', background: '#2A2414' }}>
          <strong style={{ color: '#FFD166' }}>Va voir tes spams maintenant</strong>
          <span className="small" style={{ lineHeight: 1.5, color: '#F1E3BF' }}>
            Si le mail de confirmation est dans tes <strong>spams</strong>, ouvre-le et appuie sur
            <strong> « Signaler comme non-spam »</strong>. C’est ce qui te permettra de recevoir tes rappels.
          </span>
        </div>
      )}

      <div className="card stack" style={{ alignSelf: 'stretch' }}>
        <div className="row between"><span className="muted">Prestation</span><strong>{a.services.name} · {a.services.price_eur} €</strong></div>
        <div className="row between"><span className="muted">Date</span><strong>{date[0].toUpperCase() + date.slice(1)}</strong></div>
        <div className="row between"><span className="muted">Heure</span><strong>{parisHM(start)} – {parisHM(end)}</strong></div>
        <div className="row between"><span className="muted">Lieu</span><strong>{SALON.city}</strong></div>
      </div>

      {!cancelled && !past && (
        <p className="small muted" style={{ alignSelf: 'stretch', lineHeight: 1.5, margin: 0 }}>
          Tu recevras un rappel par mail la veille à 21 h et 3 h avant. Arrive à l’heure, et en cas d’absence sans prévenir,
          la prestation sera à régler avant ta prochaine réservation.
        </p>
      )}

      {!cancelled && !past && <ClientNotifyButton token={a.cancel_token} />}

      <div className="stack" style={{ alignSelf: 'stretch', marginTop: 'auto', gap: 10 }}>
        {!cancelled && !past && (
          <>
            <a className="btn btn-light" href={`/api/ics/${a.cancel_token}`}>Ajouter à mon calendrier</a>
          </>
        )}
        <a className={`btn ${cancelled ? 'btn-primary' : 'btn-ghost'}`} href="/">{cancelled ? 'Reprendre un RDV' : 'Prendre un autre RDV'}</a>
        <a href={SALON.instagramUrl} className="btn" style={{ minHeight: 44, fontSize: 14, fontWeight: 500 }}>Une question ? @{SALON.instagram}</a>
      </div>
    </main>
  );
}
