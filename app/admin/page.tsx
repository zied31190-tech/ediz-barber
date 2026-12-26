import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import { VERSION } from '@/lib/version';
import AdminApp from '@/components/AdminApp';

export const dynamic = 'force-dynamic';

// "manifest" + "appleWebApp" : permettent d'ajouter l'admin sur l'écran d'accueil de l'iPhone comme une appli.
export const metadata: Metadata = {
  title: 'EB Admin',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'EB Admin', statusBarStyle: 'black-translucent' },
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  if (!(await isAdmin())) redirect('/admin/login');
  const key = process.env.CALENDAR_KEY;
  const calendarUrl = key ? `${SITE_URL.replace(/^https?:/, 'webcal:')}/api/calendar?key=${encodeURIComponent(key)}` : null;
  return <AdminApp version={VERSION} siteUrl={SITE_URL} calendarUrl={calendarUrl} vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null} />;
}
