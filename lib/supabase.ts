import 'server-only';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Client Supabase côté serveur uniquement.
// Il utilise la clé secrète : elle ne doit JAMAIS être envoyée au navigateur
// (d'où le "server-only" au-dessus, qui fait planter le build si on se trompe).
let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error('SUPABASE_URL ou SUPABASE_SECRET_KEY manquant');
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

export type Service = { id: number; name: string; duration_min: number; price_eur: number; position: number; active: boolean };
export type Client = { id: number; first_name: string; last_name: string; phone: string | null; email: string | null; banned: boolean; account_at: string | null; password_hash?: string | null; login_failures?: number; login_locked_until?: string | null; created_at: string };
export type Appointment = {
  id: number;
  client_id: number;
  service_id: number;
  starts_at: string;
  ends_at: string;
  status: 'booked' | 'cancelled' | 'no_show';
  is_first_visit: boolean;
  cancel_token: string;
  reminder_eve_sent: boolean;
  reminder_3h_sent: boolean;
  created_by_admin: boolean;
  created_at: string;
};
export type AppointmentFull = Appointment & { clients: Client; services: Service };
