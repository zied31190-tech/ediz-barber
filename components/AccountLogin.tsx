'use client';

import { useEffect, useState } from 'react';
import { SALON } from '@/lib/config';

type Step = 'email' | 'code' | 'profil';

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, json };
}

// Connexion / création de compte client : mail -> code reçu par mail -> (nouveau client) prénom, nom, téléphone.
export default function AccountLogin({ startAtProfile = false, onDone }: { startAtProfile?: boolean; onDone: () => void }) {
  const [step, setStep] = useState<Step>(startAtProfile ? 'profil' : 'email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [profile, setProfile] = useState({ firstName: '', lastName: '', phone: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0); // secondes avant de pouvoir renvoyer un code

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setError(null);
    const { ok, json } = await post('/api/compte/code', { email });
    setBusy(false);
    if (!ok) { setError(json.error || 'Erreur, réessaie.'); return; }
    setEmail(json.email);
    setCode('');
    setStep('code');
    setWait(60);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { ok, json } = await post('/api/compte/verifier', { email, code });
    setBusy(false);
    if (!ok) { setError(json.error || 'Erreur, réessaie.'); return; }
    if (json.status === 'profil') setStep('profil');
    else onDone();
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { ok, json } = await post('/api/compte/profil', profile);
    setBusy(false);
    if (!ok) {
      setError(json.error || 'Erreur, réessaie.');
      if (json.error?.startsWith('Session expirée')) setStep('email');
      return;
    }
    onDone();
  }

  if (step === 'email') {
    return (
      <form onSubmit={sendCode} className="stack" style={{ gap: 14 }}>
        <div className="stack" style={{ gap: 6 }}>
          <strong className="display" style={{ fontSize: 18 }}>Connecte-toi pour réserver</strong>
          <span className="muted small" style={{ lineHeight: 1.5 }}>
            Pas de mot de passe : tu reçois un code par mail. Ensuite tu restes connecté sur ce téléphone.
            Première fois ? Ton compte se crée tout seul.
          </span>
        </div>
        <label className="field">Ton adresse mail
          <input className="input" required type="email" autoComplete="email" inputMode="email" placeholder="toi@exemple.fr"
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy || !email}>
          {busy ? 'Envoi…' : 'Recevoir mon code'}
        </button>
      </form>
    );
  }

  if (step === 'code') {
    return (
      <form onSubmit={verify} className="stack" style={{ gap: 14 }}>
        <div className="stack" style={{ gap: 6 }}>
          <strong className="display" style={{ fontSize: 18 }}>Tape le code reçu par mail</strong>
          <span className="muted small">Envoyé à <strong style={{ color: 'var(--text)' }}>{email}</strong></span>
        </div>

        <div className="card stack" role="note" style={{ gap: 8, borderColor: '#B8860B', background: '#2A2414' }}>
          <strong style={{ color: '#FFD166' }}>Pas de mail ? Regarde dans tes spams</strong>
          <span className="small" style={{ lineHeight: 1.5, color: '#F1E3BF' }}>
            Le code arrive souvent dans les <strong>spams</strong> (ou « courrier indésirable »). Ouvre le mail
            « Ediz Barber » et appuie sur <strong>« Signaler comme non-spam »</strong> (ou « Ce n’est pas un spam »).
            <br />C’est important : sinon tu ne recevras pas ta confirmation ni tes rappels de RDV.
          </span>
        </div>

        <input className="input" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*"
          maxLength={6} placeholder="123456" aria-label="Code à 6 chiffres"
          style={{ fontSize: 28, letterSpacing: 10, textAlign: 'center', minHeight: 60 }}
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        {error && <p className="error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>
          {busy ? 'Vérification…' : 'Valider'}
        </button>
        <div className="grid2">
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy || wait > 0} onClick={() => sendCode()}>
            {wait > 0 ? `Renvoyer (${wait} s)` : 'Renvoyer le code'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setStep('email'); setError(null); }}>
            Changer de mail
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={saveProfile} className="stack" style={{ gap: 14 }}>
      <div className="stack" style={{ gap: 6 }}>
        <strong className="display" style={{ fontSize: 18 }}>Bienvenue ! Dernière étape</strong>
        <span className="muted small">Tes infos, une seule fois. Tu n’auras plus à les retaper.</span>
      </div>
      <div className="grid2">
        <label className="field">Prénom
          <input className="input" required autoComplete="given-name" value={profile.firstName} onChange={(e) => setProfile({ ...profile, firstName: e.target.value })} />
        </label>
        <label className="field">Nom
          <input className="input" required autoComplete="family-name" value={profile.lastName} onChange={(e) => setProfile({ ...profile, lastName: e.target.value })} />
        </label>
      </div>
      <label className="field">Téléphone
        <input className="input" required type="tel" inputMode="tel" autoComplete="tel" placeholder="06 12 34 56 78" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
      </label>
      {error && <p className="error">{error}</p>}
      {error?.includes('Instagram') && <a href={SALON.instagramUrl} className="btn btn-ghost btn-sm">Écrire sur Instagram</a>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Création…' : 'Créer mon compte'}
      </button>
    </form>
  );
}
