import { NextResponse } from 'next/server';
import { db, Service } from '@/lib/supabase';
import { availability } from '@/lib/booking';

export const dynamic = 'force-dynamic';

// GET /api/slots?service=1 -> journées ouvertes + créneaux libres
export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get('service'));
  const { data: service } = await db().from('services').select('*').eq('id', id).eq('active', true).maybeSingle();
  if (!service) return NextResponse.json({ error: 'Prestation introuvable' }, { status: 404 });
  return NextResponse.json({ days: await availability(service as Service) });
}
