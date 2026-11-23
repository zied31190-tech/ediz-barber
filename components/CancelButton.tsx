'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { SALON } from '@/lib/config';

export default function CancelButton({ token, allowed }: { token: string; allowed: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!allowed) {
    return (
      <p className="small muted" style={{ textAlign: 'center', margin: 0 }}>
        Moins de 24 h avant le RDV : pour un empêchement, écris-moi sur Instagram{' '}
        <a href={SALON.instagramUrl}>@{SALON.instagram}</a>.
      </p>
    );
  }

  async function cancel() {
    setBusy(true);
    const res = await fetch('/api/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    setBusy(false);
    if (res.ok) {
      router.replace(`/rdv/${token}`);
      router.refresh();
    } else {
      setError((await res.json()).error || 'Erreur');
    }
  }

  if (!confirming) {
    return <button type="button" className="btn btn-ghost" onClick={() => setConfirming(true)}>Annuler (jusqu’à 24 h avant)</button>;
  }
  return (
    <div className="card stack">
      <span>Tu es sûr de vouloir annuler ?</span>
      <div className="grid2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>Non, je garde</button>
        <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={cancel}>Oui, annuler</button>
      </div>
      {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
    </div>
  );
}
