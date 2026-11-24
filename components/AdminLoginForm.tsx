'use client';

import { useState } from 'react';
import { LogoMark } from '@/components/Logo';

export default function AdminLoginForm() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    setBusy(false);
    if (res.ok) window.location.href = '/admin';
    else setError('Mot de passe incorrect.');
  }

  return (
    <main className="page" style={{ justifyContent: 'center' }}>
      <div className="stack" style={{ alignItems: 'center', gap: 16 }}>
        <LogoMark size={88} />
        <h1 style={{ margin: 0, fontSize: 24 }}>Espace admin</h1>
      </div>
      <form onSubmit={submit} className="stack">
        <label className="field">Mot de passe
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
    </main>
  );
}
