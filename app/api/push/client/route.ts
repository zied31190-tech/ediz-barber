import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { readJson } from '@/lib/admin-api';
import { notifyClient } from '@/lib/push';

// POST { token, subscription } : un client active les rappels par notification.
// Le "token" est le code secret de son RDV (celui du lien) : il prouve que c'est bien lui.
export async function POST(req: Request) {
  const { token, subscription } = await readJson(req);
  if (typeof token !== 'string' || !/^[0-9a-f-]{36}$/.test(token)) {
    return NextResponse.json({ error: 'Lien invalide' }, { status: 400 });
  }
  const s = subscription as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | undefined;
  if (!s?.endpoint || !s.keys?.p256dh || !s.keys?.auth || !s.endpoint.startsWith('https://') || s.endpoint.length > 1000) {
    return NextResponse.json({ error: 'Abonnement invalide' }, { status: 400 });
  }
  const { data: appt } = await db().from('appointments').select('client_id').eq('cancel_token', token).maybeSingle();
  if (!appt) return NextResponse.json({ error: 'RDV introuvable' }, { status: 404 });

  const { error } = await db().from('client_push_subscriptions').upsert({
    endpoint: s.endpoint, client_id: appt.client_id, p256dh: s.keys.p256dh, auth: s.keys.auth,
  });
  if (error) {
    console.error(error);
    return NextResponse.json({ error: 'Impossible d’activer les rappels pour le moment.' }, { status: 500 });
  }
  await notifyClient(appt.client_id, 'Rappels activés ✅', 'Tu recevras un rappel la veille à 21 h et 3 h avant ton RDV.', `/rdv/${token}`);
  return NextResponse.json({ ok: true });
}
