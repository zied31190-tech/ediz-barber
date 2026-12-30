'use client';

import { useState } from 'react';

/** Choix du mot de passe pour un compte créé par l'admin. */
export default function ActivateAccount({ token, firstName, email, askPhone }: { token: string; firstName: string; email: string; askPhone: boolean }) {
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/compte/activer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password, phone }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) { window.location.replace('/compte'); return; }
      setError(json.error || 'Erreur, réessaie.');
    } catch { setError('Pas de connexion. Réessaie.'); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <div className="stack" style={{ gap: 6 }}>
        <strong className="display" style={{ fontSize: 18 }}>Salut {firstName}, choisis ton mot de passe</strong>
        <span className="muted small" style={{ lineHeight: 1.5 }}>Ensuite tu restes connecté sur ce téléphone et tu peux réserver.</span>
      </div>
      <label className="field">Adresse mail
        <input className="input" type="email" autoComplete="username" readOnly value={email} />
      </label>
      {askPhone && (
        <label className="field">Téléphone
          <input className="input" required type="tel" inputMode="tel" autoComplete="tel" placeholder="06 12 34 56 78" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
      )}
      <label className="field">Mot de passe
        <div style={{ position: 'relative' }}>
          <input className="input" required minLength={4} type={show ? 'text' : 'password'} autoComplete="new-password"
            placeholder="4 caractères minimum" value={password} onChange={(e) => setPassword(e.target.value)} style={{ paddingRight: 84 }} />
          <button type="button" onClick={() => setShow(!show)} className="small"
            style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 0, color: 'var(--accent)', padding: 8, cursor: 'pointer' }}>
            {show ? 'Masquer' : 'Afficher'}
          </button>
        </div>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Valider mon mot de passe'}</button>
    </form>
  );
}
