import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { currentClient, pendingEmail } from '@/lib/client-auth';

// Qui est connecté ? + ses prochains RDV.
export async function GET() {
  const client = await currentClient();
  if (!client) {
    return NextResponse.json({ client: null, pending: (await pendingEmail()) ?? null }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const { data: appts } = await db().from('appointments')
    .select('starts_at, ends_at, cancel_token, services(name, price_eur)')
    .eq('client_id', client.id).eq('status', 'booked')
    .gte('ends_at', new Date().toISOString())
    .order('starts_at');
  return NextResponse.json({
    client: {
      firstName: client.first_name,
      lastName: client.last_name,
      phone: client.phone,
      email: client.email,
    },
    upcoming: appts ?? [],
  }, { headers: { 'Cache-Control': 'no-store' } });
}
