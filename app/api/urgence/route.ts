import { NextResponse } from 'next/server';
import { urgentOpenings } from '@/lib/urgent-booking';

export const dynamic = 'force-dynamic';

// GET /api/urgence -> créneaux urgents encore libres
export async function GET() {
  return NextResponse.json({ days: await urgentOpenings() });
}
