import { NextResponse } from 'next/server';
import { bookOnline } from '@/lib/booking';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const res = await bookOnline(body);
  if (!res.ok) return NextResponse.json({ error: res.error, banned: res.banned ?? false }, { status: res.status });
  return NextResponse.json({ token: res.token });
}
