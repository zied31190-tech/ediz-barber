import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin, readJson } from '@/lib/admin-api';
import { notifyAdmin } from '@/lib/push';

// POST { subscription } : enregistre ton iPhone pour recevoir les notifications
export async function POST(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const { subscription } = await readJson(req);
  const s = subscription as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | undefined;
  if (!s?.endpoint || !s.keys?.p256dh || !s.keys?.auth || !s.endpoint.startsWith('https://')) {
    return NextResponse.json({ error: 'Abonnement invalide' }, { status: 400 });
  }
  await db().from('push_subscriptions').upsert({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth });
  await notifyAdmin('Notifications activées ✅', 'Tu seras prévenu à chaque nouveau RDV.');
  return NextResponse.json({ ok: true });
}
