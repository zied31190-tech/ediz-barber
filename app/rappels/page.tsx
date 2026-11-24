import type { Metadata } from 'next';
import { SALON } from '@/lib/config';
import { LogoHeader } from '@/components/Logo';

export const metadata: Metadata = {
  title: 'Recevoir mes rappels · Ediz Barber',
  description: 'Active les notifications pour recevoir le rappel de ton RDV la veille et 3 h avant.',
};

const stepStyle = { display: 'flex', gap: 14, alignItems: 'flex-start' } as const;
const numStyle = {
  flexShrink: 0, width: 36, height: 36, borderRadius: 18, background: 'var(--accent)', color: 'var(--bg)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontFamily: 'Space Grotesk, sans-serif',
} as const;

// Tuto : comment recevoir les rappels en notification (surtout pour iPhone).
export default function RappelsPage() {
  return (
    <main className="page">
      <LogoHeader />
      <div className="stack" style={{ gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: 28, lineHeight: 1.15 }}>Reçois tes rappels sur ton téléphone</h1>
        <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
          Une notification la veille à 21 h et 3 h avant ton RDV. À faire une seule fois, ça marche ensuite pour tous tes prochains RDV.
        </p>
      </div>

      <section className="card stack" style={{ gap: 18 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Sur iPhone</h2>
        <div style={stepStyle}>
          <span style={numStyle}>1</span>
          <p style={{ margin: 0, lineHeight: 1.5 }}>
            Réserve ton RDV dans <strong>Safari</strong>. Sur la page <strong>« C’est réservé ! »</strong>, appuie sur <strong>Partager</strong>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-label="(icône Partager)" role="img" style={{ verticalAlign: '-3px', margin: '0 4px' }}>
              <path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8" />
            </svg>
            en bas de l’écran.
          </p>
        </div>
        <div style={stepStyle}>
          <span style={numStyle}>2</span>
          <p style={{ margin: 0, lineHeight: 1.5 }}>Fais défiler et choisis <strong>« Sur l’écran d’accueil »</strong>, puis <strong>Ajouter</strong>.</p>
        </div>
        <div style={stepStyle}>
          <span style={numStyle}>3</span>
          <p style={{ margin: 0, lineHeight: 1.5 }}>
            Ouvre <strong>Ediz Barber</strong> depuis la nouvelle icône, appuie sur <strong>« Recevoir mes rappels en notification »</strong>, puis <strong>Autoriser</strong>.
          </p>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Tu reçois tout de suite une notification « Rappels activés ✅ » : c’est bon.</p>
      </section>

      <section className="card stack" style={{ gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Sur Android</h2>
        <p style={{ margin: 0, lineHeight: 1.5 }}>
          Sur la page <strong>« C’est réservé ! »</strong>, appuie directement sur <strong>« Recevoir mes rappels en notification »</strong>, puis <strong>Autoriser</strong>. Pas besoin d’ajouter d’icône.
        </p>
      </section>

      <section className="card stack" style={{ gap: 8, borderColor: '#B8860B', background: '#2A2414' }}>
        <strong style={{ color: '#FFD166' }}>Et les mails ?</strong>
        <p className="small" style={{ margin: 0, lineHeight: 1.5, color: '#F1E3BF' }}>
          Tu reçois aussi tes rappels par mail. S’ils arrivent dans tes <strong>spams</strong>, appuie sur <strong>« Signaler comme non-spam »</strong>.
        </p>
      </section>

      <div className="stack" style={{ marginTop: 'auto', gap: 10 }}>
        <a className="btn btn-primary" href="/">Réserver un RDV</a>
        <a href={SALON.instagramUrl} className="btn" style={{ minHeight: 44, fontSize: 14, fontWeight: 500 }}>Une question ? @{SALON.instagram}</a>
      </div>
    </main>
  );
}
