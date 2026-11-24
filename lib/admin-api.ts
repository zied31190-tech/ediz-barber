import 'server-only';
import { NextResponse } from 'next/server';
import { isAdmin, renewSessionIfOld } from './auth';

/** À mettre au début de chaque route admin : renvoie une réponse 401 si tu n'es pas connecté.
 *  Si tu es connecté, prolonge ta connexion (tu restes connecté tant que tu utilises l'admin). */
export async function denyIfNotAdmin(): Promise<NextResponse | null> {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Non connecté' }, { status: 401 });
  await renewSessionIfOld();
  return null;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === 'object' ? b : {};
  } catch {
    return {};
  }
}
