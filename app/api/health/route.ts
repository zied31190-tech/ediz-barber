import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

// Diagnostic : /api/health?key=CRON_SECRET
// Indique quelles variables sont présentes (jamais leur valeur) et si la base répond.
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get('key') || '';
  const expected = process.env.CRON_SECRET || '';
  const h = (s: string) => createHash('sha256').update(s).digest();
  if (!expected || !timingSafeEqual(h(key), h(expected))) return NextResponse.json({ error: 'Accès refusé' }, { status: 401 });

  const names = [
    'NEXT_PUBLIC_SITE_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'ADMIN_PASSWORD', 'ADMIN_SESSION_SECRET',
    'CRON_SECRET', 'CALENDAR_KEY', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'RESEND_API_KEY', 'MAIL_FROM', 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY',
  ];
  const env = Object.fromEntries(
    names.map((n) => {
      const v = process.env[n];
      if (!v) return [n, 'MANQUANTE'];
      if (v !== v.trim()) return [n, 'espace en trop'];
      if (v.includes('(')) return [n, 'contient des parenthèses'];
      return [n, `ok (${v.length} caractères)`];
    }),
  );
  const url = process.env.SUPABASE_URL || '';
  const urlCheck = /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url) ? 'format ok' : 'format inattendu';

  let database: string;
  try {
    const { data, error } = await db().from('services').select('id');
    database = error ? `erreur : ${error.message} (${error.code})` : `ok (${data?.length} prestations)`;
  } catch (e) {
    database = `exception : ${(e as Error).message}`;
  }
  // Resend : état du domaine d'envoi (sans envoyer de mail)
  let resend = 'non configuré (envoi via Gmail)';
  if (process.env.RESEND_API_KEY) {
    try {
      const r = await fetch('https://api.resend.com/domains', {
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      });
      if (!r.ok) {
        resend = `erreur ${r.status} : ${await r.text()}`;
      } else {
        const { data } = (await r.json()) as { data: { name: string; status: string }[] };
        const fromDomain = (process.env.MAIL_FROM || '').split('@')[1] || '';
        const d = data.find((x) => x.name === fromDomain);
        resend = !fromDomain
          ? 'MAIL_FROM manquante'
          : d
            ? `domaine ${d.name} : ${d.status}${d.status === 'verified' ? ' (ok)' : ' (DNS pas encore validés)'}`
            : `domaine ${fromDomain} absent de Resend`;
      }
    } catch (e) {
      resend = `exception : ${(e as Error).message}`;
    }
  }
  // Test de connexion à Gmail (sans envoyer de mail)
  let gmail: string;
  try {
    const nodemailer = (await import('nodemailer')).default;
    await nodemailer.createTransport({
      host: 'smtp.gmail.com', port: 465, secure: true,
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    }).verify();
    gmail = 'ok (connexion acceptée)';
  } catch (e) {
    gmail = `erreur : ${(e as Error).message}`;
  }
  return NextResponse.json({ env, supabaseUrl: urlCheck, database, resend, gmail });
}
