'use client';

import { useState } from 'react';
import { SALON } from '@/lib/config';

// Création de compte / reconnexion en un seul formulaire, sans code ni mot de passe.
// La première fois, le compte est créé ; ensuite le client reste connecté sur ce téléphone.
export default function AccountLogin({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', email: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const res = await fetch('/api/compte/inscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(json.error || 'Erreur, réessaie.'); return; }
    onDone();
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <div className="stack" style={{ gap: 6 }}>
        <strong className="display" style={{ fontSize: 18 }}>Tes infos</strong>
        <span className="muted small" style={{ lineHeight: 1.5 }}>
          Une seule fois : ensuite tu restes connecté sur ce téléphone. Déjà client sur un autre téléphone ?
          Mets le même mail et le même numéro.
        </span>
      </div>
      <div className="grid2">
        <label className="field">Prénom
          <input className="input" required autoComplete="given-name" value={form.firstName} onChange={set('firstName')} />
        </label>
        <label className="field">Nom
          <input className="input" required autoComplete="family-name" value={form.lastName} onChange={set('lastName')} />
        </label>
      </div>
      <label className="field">Téléphone
        <input className="input" required type="tel" inputMode="tel" autoComplete="tel" placeholder="06 12 34 56 78"
          value={form.phone} onChange={set('phone')} />
      </label>
      <label className="field">Adresse mail
        <input className="input" required type="email" inputMode="email" autoComplete="email" placeholder="toi@exemple.fr"
          value={form.email} onChange={set('email')} />
        <span className="muted small">Pour ta confirmation et tes rappels de RDV.</span>
      </label>
      {error && <p className="error">{error}</p>}
      {error?.includes('Instagram') && <a href={SALON.instagramUrl} className="btn btn-ghost btn-sm">Écrire sur Instagram</a>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Un instant…' : 'Continuer'}
      </button>
    </form>
  );
}
