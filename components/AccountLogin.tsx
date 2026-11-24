'use client';

import { useEffect, useState } from 'react';
import { SALON } from '@/lib/config';

// Compte client avec mot de passe :
// - "signup"  : créer un compte (infos + mot de passe) -> code par mail -> connecté
// - "login"   : se connecter (mail + mot de passe), sans code
// - "reset"   : mot de passe oublié (mail + nouveau mot de passe) -> code par mail -> connecté
// - "code"    : taper le code reçu (après signup ou reset)
type Mode = 'signup' | 'login' | 'reset' | 'code';

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, json };
}

export default function AccountLogin({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>('signup');
  const [from, setFrom] = useState<'signup' | 'reset'>('signup'); // ce qui a déclenché l'envoi du code
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', email: '', password: '' });
  const [code, setCode] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0); // secondes avant de pouvoir renvoyer un code

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const go = (m: Mode) => { setMode(m); setError(null); setForm((f) => ({ ...f, password: '' })); };

  async function sendCode(kind: 'signup' | 'reset', e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setError(null);
    const { ok, json } = await post(kind === 'signup' ? '/api/compte/inscription' : '/api/compte/mdp-oublie', form);
    setBusy(false);
    if (!ok) {
      if (json.status === 'exists') go('login');
      setError(json.error || 'Erreur, réessaie.');
      return;
    }
    setForm((f) => ({ ...f, email: json.email }));
    setFrom(kind);
    setCode('');
    setMode('code');
    setWait(60);
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { ok, json } = await post('/api/compte/connexion', { email: form.email, password: form.password });
    setBusy(false);
    if (!ok) { setError(json.error || 'Erreur, réessaie.'); return; }
    onDone();
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { ok, json } = await post('/api/compte/verifier', { code });
    setBusy(false);
    if (!ok) {
      if (json.status === 'expired') go(from);
      setError(json.error || 'Erreur, réessaie.');
      return;
    }
    onDone();
  }

  const passwordField = (label: string, autoComplete: string) => (
    <label className="field">{label}
      <div style={{ position: 'relative' }}>
        <input className="input" required minLength={8} type={showPwd ? 'text' : 'password'} autoComplete={autoComplete}
          placeholder="8 caractères minimum" value={form.password} onChange={set('password')} style={{ paddingRight: 84 }} />
        <button type="button" onClick={() => setShowPwd(!showPwd)} className="small"
          style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 0, color: 'var(--accent)', padding: 8, cursor: 'pointer' }}>
          {showPwd ? 'Masquer' : 'Afficher'}
        </button>
      </div>
    </label>
  );

  const errorBlock = (
    <>
      {error && <p className="error">{error}</p>}
      {error?.includes('Instagram') && <a href={SALON.instagramUrl} className="btn btn-ghost btn-sm">Écrire sur Instagram</a>}
    </>
  );

  const link = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="small"
      style={{ background: 'none', border: 0, padding: '4px 0', color: 'var(--accent)', textDecoration: 'underline', cursor: 'pointer', alignSelf: 'center' }}>
      {label}
    </button>
  );

  if (mode === 'code') {
    return (
      <form onSubmit={verify} className="stack" style={{ gap: 14 }}>
        <div className="stack" style={{ gap: 6 }}>
          <strong className="display" style={{ fontSize: 18 }}>Vérifie ton adresse mail</strong>
          <span className="muted small" style={{ lineHeight: 1.5 }}>
            On t’a envoyé un code à 6 chiffres à <strong style={{ color: 'var(--text)' }}>{form.email}</strong>.
            C’est la seule fois où on te le demande.
          </span>
        </div>
        <input className="input" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*"
          maxLength={6} placeholder="123456" aria-label="Code à 6 chiffres"
          style={{ fontSize: 28, letterSpacing: 10, textAlign: 'center', minHeight: 60 }}
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        {errorBlock}
        <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>
          {busy ? 'Vérification…' : 'Valider'}
        </button>
        <div className="grid2">
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy || wait > 0} onClick={() => sendCode(from)}>
            {wait > 0 ? `Renvoyer (${wait} s)` : 'Renvoyer le code'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(from)}>
            Changer de mail
          </button>
        </div>
      </form>
    );
  }

  if (mode === 'login') {
    return (
      <form onSubmit={login} className="stack" style={{ gap: 14 }}>
        <div className="stack" style={{ gap: 6 }}>
          <strong className="display" style={{ fontSize: 18 }}>Connecte-toi</strong>
          <span className="muted small">Avec le mail et le mot de passe de ton compte.</span>
        </div>
        <label className="field">Adresse mail
          <input className="input" required type="email" inputMode="email" autoComplete="email" placeholder="toi@exemple.fr"
            value={form.email} onChange={set('email')} />
        </label>
        {passwordField('Mot de passe', 'current-password')}
        {errorBlock}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        {link('Mot de passe oublié ?', () => go('reset'))}
        {link('Pas encore de compte ? Crée-le', () => go('signup'))}
      </form>
    );
  }

  if (mode === 'reset') {
    return (
      <form onSubmit={(e) => sendCode('reset', e)} className="stack" style={{ gap: 14 }}>
        <div className="stack" style={{ gap: 6 }}>
          <strong className="display" style={{ fontSize: 18 }}>Nouveau mot de passe</strong>
          <span className="muted small" style={{ lineHeight: 1.5 }}>Choisis-en un nouveau : tu recevras un code par mail pour confirmer.</span>
        </div>
        <label className="field">Adresse mail de ton compte
          <input className="input" required type="email" inputMode="email" autoComplete="email" placeholder="toi@exemple.fr"
            value={form.email} onChange={set('email')} />
        </label>
        {passwordField('Nouveau mot de passe', 'new-password')}
        {errorBlock}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Envoi…' : 'Recevoir mon code'}</button>
        {link('Retour à la connexion', () => go('login'))}
      </form>
    );
  }

  return (
    <form onSubmit={(e) => sendCode('signup', e)} className="stack" style={{ gap: 14 }}>
      <div className="stack" style={{ gap: 6 }}>
        <strong className="display" style={{ fontSize: 18 }}>Crée ton compte</strong>
        <span className="muted small" style={{ lineHeight: 1.5 }}>Une seule fois : ensuite tu restes connecté sur ce téléphone.</span>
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
      </label>
      {passwordField('Mot de passe', 'new-password')}
      {errorBlock}
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Envoi du code…' : 'Créer mon compte'}</button>
      {link('Déjà un compte ? Connecte-toi', () => go('login'))}
    </form>
  );
}
