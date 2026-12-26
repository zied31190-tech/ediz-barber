import { notFound } from 'next/navigation';
import { db, Service } from '@/lib/supabase';
import { HIDDEN_SERVICES } from '@/lib/config';
import BookingFlow from '@/components/BookingFlow';

export const dynamic = 'force-dynamic';

export default async function ReserverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await db().from('services').select('*').eq('id', Number(id)).eq('active', true).maybeSingle();
  if (!data || HIDDEN_SERVICES.includes(data.name)) notFound();
  return <BookingFlow service={data as Service} />;
}
