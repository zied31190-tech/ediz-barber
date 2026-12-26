import { VERSION } from '@/lib/version';

export const dynamic = 'force-dynamic';

// Version en ligne : l'admin la compare à la sienne pour se recharger après une mise à jour.
export async function GET() {
  return Response.json({ version: VERSION }, { headers: { 'Cache-Control': 'no-store' } });
}
