'use client';

import { useEffect, useState } from 'react';

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = 'loading' | 'ready' | 'on' | 'ios-install' | 'unsupported' | 'denied' | 'error';

// Bouton "Recevoir mes rappels en notification" sur la page du RDV.
export default function ClientNotifyButton({ token }: { token: string }) {
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!supported || !vapid) {
      setState(ios && !standalone ? 'ios-install' : 'unsupported');
      return;
    }
    if (Notification.permission === 'denied') { setState('denied'); return; }
    navigator.serviceWorker.getRegistration('/').then(async (reg) => {
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      setState(sub && Notification.permission === 'granted' ? 'on' : 'ready');
    }).catch(() => setState('ready'));
  }, [vapid]);

  async function enable() {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setState('denied'); return; }
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ||
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid!) }));
      const res = await fetch('/api/push/client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, subscription: sub.toJSON() }),
      });
      setState(res.ok ? 'on' : 'error');
    } catch {
      setState('error');
    } finally {
      setBusy(false);
    }
  }

  if (state === 'loading' || state === 'unsupported') return null;

  return (
    <div className="card stack" style={{ alignSelf: 'stretch', gap: 8 }}>
      <strong>Rappels sur ton téléphone</strong>
      {state === 'ready' && (
        <>
          <span className="small muted" style={{ lineHeight: 1.5 }}>En plus du mail, reçois une notification la veille à 21 h et 3 h avant ton RDV.</span>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={enable}>
            {busy ? 'Activation…' : '🔔 Activer les notifications'}
          </button>
        </>
      )}
      {state === 'on' && <span className="small" style={{ color: 'var(--accent)' }}>✓ Rappels par notification activés sur cet appareil.</span>}
      {state === 'ios-install' && !showIosSteps && (
        <>
          <span className="small muted" style={{ lineHeight: 1.5 }}>En plus du mail, reçois une notification la veille à 21 h et 3 h avant ton RDV.</span>
          <button type="button" className="btn btn-primary" onClick={() => setShowIosSteps(true)}>🔔 Activer les notifications</button>
        </>
      )}
      {state === 'ios-install' && showIosSteps && (
        <span className="small muted" style={{ lineHeight: 1.6 }}>
          Sur iPhone, les notifications marchent seulement depuis l’écran d’accueil :<br />
          1. Appuie sur <strong>Partager</strong> (le carré avec la flèche) en bas de Safari.<br />
          2. Choisis <strong>« Sur l’écran d’accueil »</strong>, puis <strong>Ajouter</strong>.<br />
          3. Ouvre <strong>Ediz Barber</strong> depuis la nouvelle icône : un bouton te proposera d’activer les rappels.
          <br /><a href="/rappels">Voir le tuto en images</a>
        </span>
      )}
      {state === 'denied' && (
        <span className="small muted" style={{ lineHeight: 1.5 }}>Les notifications sont bloquées pour ce site. Tu peux les réautoriser dans les réglages de ton téléphone ou de ton navigateur. Les rappels par mail restent actifs.</span>
      )}
      {state === 'error' && (
        <>
          <span className="small error">L’activation n’a pas marché. Réessaie dans un instant (les rappels par mail restent actifs).</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setState('ready')}>Réessayer</button>
        </>
      )}
    </div>
  );
}
