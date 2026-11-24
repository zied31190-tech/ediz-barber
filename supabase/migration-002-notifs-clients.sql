-- =========================================================
-- Ediz Barber : notifications de rappel pour les clients
-- À coller dans Supabase > SQL Editor > New query > Run (une seule fois)
-- =========================================================

create table if not exists client_push_subscriptions (
  endpoint text primary key,
  client_id int not null references clients(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists client_push_client_idx on client_push_subscriptions (client_id);

grant all on client_push_subscriptions to service_role;
revoke all on client_push_subscriptions from anon, authenticated;
alter table client_push_subscriptions enable row level security;
