// Nettoyage et vérification des infos saisies par les clients.

/** "+33 6 12 34 56 78" ou "06.12.34.56.78" -> "0612345678" */
export function normalizePhone(raw: string): string | null {
  let p = String(raw || '').replace(/[\s.\-()]/g, '');
  if (p.startsWith('+33')) p = '0' + p.slice(3);
  else if (p.startsWith('0033')) p = '0' + p.slice(4);
  return /^0[1-9]\d{8}$/.test(p) ? p : null;
}

export function normalizeEmail(raw: string): string | null {
  const e = String(raw || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200 ? e : null;
}

export function cleanName(raw: string): string | null {
  const n = String(raw || '').trim().replace(/\s+/g, ' ');
  return n.length >= 1 && n.length <= 60 ? n : null;
}

export function isDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

export function isTime(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
