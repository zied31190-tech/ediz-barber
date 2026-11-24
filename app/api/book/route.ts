import { NextResponse } from 'next/server';
import { bookOnline } from '@/lib/booking';
import { currentClient } from '@/lib/client-auth';

export async function POST(req: Request) {
  const client = await currentClient();
  if (!client) return NextResponse.json({ error: 'Connecte-toi pour réserver.', login: true }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const res = await bookOnline(client, body);
  if (!res.ok) return NextResponse.json({ error: res.error, banned: res.banned ?? false }, { status: res.status });
  return NextResponse.json({ token: res.token });
}
