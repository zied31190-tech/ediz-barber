import 'server-only';
import * as webpush from 'web-push';
import { db } from './supabase';
import { SITE_URL } from './config';

// Notifications Web Push (ton iPhone + les clients qui ont activé les rappels).
// Les clés VAPID identifient ton site auprès d'Apple / Google.
type Sub = { endpoint: string; p256dh: string; auth: string };

function configure(): boolean {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.GMAIL_USER ? `mailto:${process.env.GMAIL_USER}` : SITE_URL, pub, priv);
  return true;
}

async function sendToAll(table: 'push_subscriptions' | 'client_push_subscriptions', subs: Sub[], payload: object): Promise<number> {
  let ok = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload));
        ok++;
      } catch (err: unknown) {
        // 404/410 = abonnement expiré (appli supprimée, notifications coupées) : on le retire.
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db().from(table).delete().eq('endpoint', s.endpoint);
        else console.error('Notification échouée', err);
      }
    }),
  );
  return ok;
}

/** Notification pour toi (nouveau RDV…) */
export async function notifyAdmin(title: string, body: string, url = '/admin'): Promise<void> {
  if (!configure()) return;
  const { data } = await db().from('push_subscriptions').select('*');
  await sendToAll('push_subscriptions', (data || []) as Sub[], { title, body, url });
}

/** Notification pour un client (rappels). Renvoie le nombre d'appareils atteints. */
export async function notifyClient(clientId: number, title: string, body: string, url: string): Promise<number> {
  if (!configure()) return 0;
  const { data, error } = await db().from('client_push_subscriptions').select('*').eq('client_id', clientId);
  if (error) return 0; // table pas encore créée : on ignore
  return sendToAll('client_push_subscriptions', (data || []) as Sub[], { title, body, url });
}
