import 'server-only';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Mots de passe clients : on ne stocke jamais le mot de passe, seulement son empreinte scrypt
// (avec un sel aléatoire par client). Format stocké : scrypt$<sel hex>$<empreinte hex>

const KEYLEN = 64;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, KEYLEN, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false;
  const [algo, saltHex, keyHex] = stored.split('$');
  if (algo !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const key = await derive(password, Buffer.from(saltHex, 'hex'));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Règle simple pour les clients : 4 caractères minimum (le blocage après 5 erreurs limite les essais au hasard). */
export function passwordError(password: string): string | null {
  if (password.length < 4) return 'Ton mot de passe doit faire au moins 4 caractères.';
  if (password.length > 200) return 'Mot de passe trop long.';
  return null;
}
