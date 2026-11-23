-- =========================================================
-- Ediz Barber : base de données
-- À coller dans Supabase > SQL Editor > New query > Run
-- =========================================================

-- Prestations
create table if not exists services (
  id serial primary key,
  name text not null,
  duration_min int not null check (duration_min > 0),
  price_eur int not null check (price_eur >= 0),
  position int not null default 0,
  active boolean not null default true
);

insert into services (name, duration_min, price_eur, position) values
  ('Coupe', 30, 15, 1),
  ('Coupe + barbe', 30, 20, 2),
  ('Teinture et coupe', 120, 50, 3);

-- Journées ouvertes (tu les ouvres au fur et à mesure dans l'admin)
create table if not exists opening_days (
  day date primary key,
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);

-- Pauses / créneaux bloqués
create table if not exists blocks (
  id serial primary key,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  label text not null default 'Pause',
  check (ends_at > starts_at)
);

-- Clients (reconnus par leur numéro de téléphone)
create table if not exists clients (
  id serial primary key,
  first_name text not null,
  last_name text not null,
  phone text unique,               -- obligatoire pour les réservations en ligne, facultatif pour un RDV ajouté à la main
  email text,
  banned boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists clients_email_idx on clients (lower(email));

-- Rendez-vous
create table if not exists appointments (
  id serial primary key,
  client_id int not null references clients(id),
  service_id int not null references services(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'cancelled', 'no_show')),
  is_first_visit boolean not null default false,
  cancel_token uuid not null default gen_random_uuid() unique,
  reminder_eve_sent boolean not null default false,
  reminder_3h_sent boolean not null default false,
  created_by_admin boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Sécurité anti double réservation : deux RDV actifs ne peuvent pas se chevaucher
  constraint no_overlap exclude using gist (tstzrange(starts_at, ends_at) with &&) where (status = 'booked')
);
create index if not exists appointments_starts_idx on appointments (starts_at);

-- Abonnements aux notifications push (ton iPhone)
create table if not exists push_subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- Accès API : seul le rôle serveur (service_role, utilisé avec la clé secrète) a le droit
-- d'utiliser ces tables. Les rôles publics (anon, authenticated) n'ont aucun droit.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
revoke all on all tables in schema public from anon, authenticated;

-- Sécurité : on active RLS sans aucune règle publique.
-- Personne ne peut lire/écrire directement depuis internet :
-- tout passe par le serveur du site, qui utilise la clé secrète (service_role).
alter table services enable row level security;
alter table opening_days enable row level security;
alter table blocks enable row level security;
alter table clients enable row level security;
alter table appointments enable row level security;
alter table push_subscriptions enable row level security;
