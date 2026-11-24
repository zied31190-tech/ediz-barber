import { db, Service } from '@/lib/supabase';
import { SALON } from '@/lib/config';
import { LogoHeader, InstagramIcon } from '@/components/Logo';

export const dynamic = 'force-dynamic';

function duration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m}` : `${h} h`;
}

// Page d'accueil : liste des prestations
export default async function Home() {
  const { data } = await db().from('services').select('*').eq('active', true).order('position');
  const services = (data || []) as Service[];

  return (
    <main className="page">
      <div className="row between">
        <LogoHeader />
        <a href="/compte" className="btn btn-ghost btn-sm" style={{ flexShrink: 0 }}>Mon compte</a>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.1 }}>Réserve ta coupe</h1>
        <p className="muted" style={{ margin: 0 }}>Choisis ta prestation, puis ton créneau.</p>
      </div>

      <div className="stack">
        {services.map((s) => (
          <a key={s.id} href={`/reserver/${s.id}`} className="card card-link">
            <span className="stack" style={{ gap: 4 }}>
              <span style={{ fontWeight: 600 }}>{s.name}</span>
              <span className="muted small">{duration(s.duration_min)}</span>
            </span>
            <span className="display" style={{ fontWeight: 700, fontSize: 18 }}>{s.price_eur} €</span>
          </a>
        ))}
      </div>

      <a href="/rappels" className="small" style={{ textAlign: 'center' }}>Recevoir mes rappels en notification : le tuto</a>

      <div className="card stack" style={{ marginTop: 'auto', background: 'transparent' }}>
        <span className="muted small">Une question ? Écris-moi sur Instagram.</span>
        <a href={SALON.instagramUrl} className="row" style={{ fontWeight: 600, textDecoration: 'none', minHeight: 44 }}>
          <InstagramIcon /> @{SALON.instagram}
        </a>
      </div>
    </main>
  );
}
