import type { Metadata } from 'next';
import { LogoHeader } from '@/components/Logo';
import ActivateAccount from '@/components/ActivateAccount';
import { checkActivation } from '@/lib/client-auth';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Ton mot de passe · Ediz Barber', robots: { index: false, follow: false }, referrer: 'no-referrer' };

// Page ouverte depuis le mail « Ton compte est créé » (compte créé par l'admin).
export default async function ActivatePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = await checkActivation(token);
  return (
    <main className="page">
      <LogoHeader />
      <div className="card stack" style={{ gap: 14 }}>
        {res.ok ? (
          <ActivateAccount token={token} firstName={res.client.first_name} email={res.client.email!} askPhone={!res.client.phone} />
        ) : (
          <>
            <strong className="display" style={{ fontSize: 18 }}>{res.reason === 'used' ? 'Ton mot de passe est déjà choisi' : 'Ce lien n’est plus valable'}</strong>
            <span className="muted small" style={{ lineHeight: 1.5 }}>
              {res.reason === 'used'
                ? 'Connecte-toi avec ton mail et ton mot de passe.'
                : 'Va sur « Mon compte », puis « Déjà un compte ? » et « Mot de passe oublié ? » pour choisir ton mot de passe.'}
            </span>
            <a className="btn btn-primary" href="/compte">Mon compte</a>
          </>
        )}
      </div>
    </main>
  );
}
