-- =========================================================
-- Ediz Barber : comptes clients (connexion par code reçu par mail)
-- À coller dans Supabase > SQL Editor > New query > Run (une seule fois)
-- =========================================================

-- Codes de connexion à 6 chiffres envoyés par mail (un seul code actif par adresse).
-- On ne stocke jamais le code lui-même, seulement son empreinte (HMAC).
create table if not exists login_codes (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  sent_at timestamptz not null default now()
);

-- Date de création du compte (= première connexion avec un code). Vide = client jamais connecté.
alter table clients add column if not exists account_at timestamptz;

grant all on login_codes to service_role;
revoke all on login_codes from anon, authenticated;
alter table login_codes enable row level security;
