import { NextResponse } from 'next/server';
import { nightOpenings } from '@/lib/night-booking';

export const dynamic = 'force-dynamic';

// GET /api/nocturne?date=2026-12-30 -> créneaux encore libres de la soirée
export async function GET(req: Request) {
  const date = new URL(req.url).searchParams.get('date');
  const night = (await nightOpenings()).find((n) => n.date === date);
  return NextResponse.json({ slots: night?.slots ?? [] });
}
