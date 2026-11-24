import { redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import AdminLoginForm from '@/components/AdminLoginForm';

export const dynamic = 'force-dynamic';

// Déjà connecté (même en ouvrant cette page depuis un favori) -> directement l'admin.
export default async function LoginPage() {
  if (await isAdmin()) redirect('/admin');
  return <AdminLoginForm />;
}
