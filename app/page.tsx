import { db, Service } from '@/lib/supabase';
import { HIDDEN_SERVICES, SALON } from '@/lib/config';
import { availability } from '@/lib/booking';
import { nightOpenings } from '@/lib/night-booking';
import { urgentOpenings, urgentService } from '@/lib/urgent-booking';
import { NIGHT_EXTRA, NIGHT_SERVICES } from '@/lib/night';
import { frenchDate, shortDay, shortHour } from '@/lib/time';
import { LogoHeader, InstagramIcon } from '@/components/Logo';

export const dynamic = 'force-dynamic';

function duration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m}` : `${h} h`;
}

// Page d'accueil : nocturne à venir (s'il y en a une) + liste des prestations
export default async function Home() {
  const [{ data }, allNights, urgentDays] = await Promise.all([
    db().from('services').select('*').eq('active', true).order('position'),
    nightOpenings().catch((e) => { console.error('Nocturnes', e); return []; }),
    urgentOpenings().catch((e) => { console.error('Urgences', e); return []; }),
  ]);
  const services = ((data || []) as Service[]).filter((s) => !HIDDEN_SERVICES.includes(s.name));
  const nights = allNights.filter((n) => n.slots.length > 0);

  const urgent = urgentDays.length ? await urgentService() : null;
  const urgentCount = urgentDays.reduce((n, d) => n + d.slots.length, 0);

  // Avec une nocturne ou une coupe urgente ouverte, on indique clairement ce qui est complet en journée.
  const full = new Set<number>();
  if (nights.length || urgent) {
    await Promise.all(services.map(async (s) => {
      const days = await availability(s);
      if (!days.some((d) => d.slots.length > 0)) full.add(s.id);
    }));
  }
  const dayFull = services.length > 0 && full.size === services.length;

  return (
    <main className="page">
      <div className="row between">
        <LogoHeader />
        <a href="/compte" className="btn btn-ghost btn-sm" style={{ flexShrink: 0 }}>Mon compte</a>
      </div>

      {nights.map((n) => {
        const date = frenchDate(n.date);
        return (
          <a key={n.date} href={`/nocturne/${n.date}`} className="night-card">
            <span className="row between" style={{ alignItems: 'flex-start' }}>
              <span className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{date[0].toUpperCase() + date.slice(1)}</span>
                <span className="display" style={{ fontWeight: 700, fontSize: 38, lineHeight: '40px' }}>Nocturne</span>
                <span className="display" style={{ fontWeight: 700, fontSize: 20 }}>de {shortHour(n.start)} à {shortHour(n.end)}</span>
              </span>
              <svg aria-hidden="true" width="84" height="84" viewBox="0 0 84 84" style={{ flexShrink: 0 }}>
                <circle cx="42" cy="42" r="40" fill="#0E0F11" />
                <path d="M42 42 L6 42 A36 36 0 0 1 60 10.8 Z" fill="#FFC24B" />
                <circle cx="42" cy="42" r="4" fill="#FFFFFF" />
              </svg>
            </span>
            <span style={{ fontSize: 14, lineHeight: '20px', fontWeight: 500 }}>
              {NIGHT_SERVICES.map((s) => `${s.label} ${s.price} €`).join(', ')}.<br />
              Tarif nocturne : {NIGHT_EXTRA} € de plus qu’en journée.
            </span>
            <span className="night-cta">Réserver ma place</span>
          </a>
        );
      })}

      {urgent && (
        <a href="/urgence" className="card stack urgent" style={{ color: 'var(--text)', textDecoration: 'none' }}>
          <span className="row between">
            <span className="display" style={{ fontWeight: 700, fontSize: 24 }}>{urgent.name}</span>
            <span className="display urgent-price">{urgent.price_eur} €</span>
          </span>
          <span className="small" style={{ lineHeight: 1.5 }}>
            {urgentCount === 1 ? 'Un créneau de dernière minute' : `${urgentCount} créneaux de dernière minute`} :{' '}
            {urgentDays.map((d) => `${shortDay(d.date).dow}. ${shortDay(d.date).num} à ${d.slots.join(', ')}`).join(' · ')}
          </span>
          <span className="btn btn-primary">Réserver en urgence</span>
        </a>
      )}

      <div className="stack" style={{ gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: dayFull ? 30 : 32, lineHeight: 1.1 }}>{dayFull ? (nights.length ? 'Complet en journée' : 'Complet au tarif normal') : 'Réserve ta coupe'}</h1>
        <p className="muted" style={{ margin: 0, lineHeight: 1.45 }}>
          {dayFull && !nights.length
            ? 'Il reste seulement la coupe urgente.'
            : dayFull
            ? `Je n’ai plus de dispo, sauf pour la nocturne du ${frenchDate(nights[0].date).split(' ').slice(1).join(' ')}.`
            : 'Choisis ta prestation, puis ton créneau.'}
        </p>
      </div>

      <div className="stack">
        {services.map((s) => {
          const info = (
            <span className="stack" style={{ gap: 4 }}>
              <span style={{ fontWeight: 600 }}>{s.name}</span>
              <span className="muted small">{duration(s.duration_min)}</span>
            </span>
          );
          return full.has(s.id) ? (
            <div key={s.id} className="card card-link card-full">{info}<span style={{ fontWeight: 600 }}>Complet</span></div>
          ) : (
            <a key={s.id} href={`/reserver/${s.id}`} className="card card-link">
              {info}
              <span className="display" style={{ fontWeight: 700, fontSize: 18 }}>{s.price_eur} €</span>
            </a>
          );
        })}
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
