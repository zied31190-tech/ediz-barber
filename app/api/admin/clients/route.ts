import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { denyIfNotAdmin, readJson } from '@/lib/admin-api';

export const dynamic = 'force-dynamic';

// GET ?q=yanis&banned=1 : liste des clients (avec nombre de RDV et de lapins)
export async function GET(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get('q') || '').trim().replace(/[%,()]/g, '').slice(0, 40);

  let query = db().from('clients').select('*, appointments(status)').order('created_at', { ascending: false }).limit(200);
  if (sp.get('banned') === '1') query = query.eq('banned', true);
  if (q) query = query.or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const clients = (data || []).map((c) => {
    const appts = (c.appointments || []) as { status: string }[];
    return {
      id: c.id, first_name: c.first_name, last_name: c.last_name, phone: c.phone, email: c.email, banned: c.banned,
      visits: appts.filter((a) => a.status === 'booked').length,
      noShows: appts.filter((a) => a.status === 'no_show').length,
    };
  });
  return NextResponse.json({ clients });
}

// PATCH { id, banned } : bloquer / débloquer un client
export async function PATCH(req: Request) {
  const denied = await denyIfNotAdmin();
  if (denied) return denied;
  const { id, banned } = await readJson(req);
  if (!Number.isInteger(Number(id)) || typeof banned !== 'boolean') {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  }
  await db().from('clients').update({ banned }).eq('id', Number(id));
  return NextResponse.json({ ok: true });
}
