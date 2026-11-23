import 'server-only';
import { NextResponse } from 'next/server';
import { isAdmin } from './auth';

/** À mettre au début de chaque route admin : renvoie une réponse 401 si tu n'es pas connecté. */
export async function denyIfNotAdmin(): Promise<NextResponse | null> {
  return (await isAdmin()) ? null : NextResponse.json({ error: 'Non connecté' }, { status: 401 });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === 'object' ? b : {};
  } catch {
    return {};
  }
}
