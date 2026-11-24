-- =========================================================
-- Ediz Barber : mots de passe des comptes clients
-- À coller dans Supabase > SQL Editor > New query > Run (une seule fois)
-- =========================================================

-- Empreinte du mot de passe (jamais le mot de passe lui-même). Vide = pas encore de mot de passe.
alter table clients add column if not exists password_hash text;

-- Protection contre quelqu'un qui essaierait plein de mots de passe :
-- après 5 erreurs, le compte est bloqué 15 minutes.
alter table clients add column if not exists login_failures int not null default 0;
alter table clients add column if not exists login_locked_until timestamptz;
