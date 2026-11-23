import 'server-only';
import * as webpush from 'web-push';
import { db } from './supabase';
import { SITE_URL } from './config';

// Notifications sur ton iPhone (Web Push).
// Les clés VAPID identifient ton site auprès d'Apple / Google.
export async function notifyAdmin(title: string, body: string, url = '/admin'): Promise<void> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return;
  webpush.setVapidDetails(process.env.GMAIL_USER ? `mailto:${process.env.GMAIL_USER}` : SITE_URL, pub, priv);

  const { data: subs } = await db().from('push_subscriptions').select('*');
  await Promise.all(
    (subs || []).map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title, body, url }),
        );
      } catch (err: unknown) {
        // 404/410 = abonnement expiré (appli supprimée de l'écran d'accueil) : on le retire.
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db().from('push_subscriptions').delete().eq('endpoint', s.endpoint);
        else console.error('Notification échouée', err);
      }
    }),
  );
}
