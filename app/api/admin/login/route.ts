import { NextResponse } from 'next/server';
import { checkPassword, createSession } from '@/lib/auth';
import { readJson } from '@/lib/admin-api';

export async function POST(req: Request) {
  const { password } = await readJson(req);
  // Petite pause à chaque tentative : ralentit quelqu'un qui essaierait des milliers de mots de passe.
  await new Promise((r) => setTimeout(r, 700));
  if (typeof password !== 'string' || !checkPassword(password)) {
    return NextResponse.json({ error: 'Mot de passe incorrect' }, { status: 401 });
  }
  await createSession();
  return NextResponse.json({ ok: true });
}
