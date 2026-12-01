-- Lock first-time setup: the first admin needs the shop's setup code.
-- Only the SHA-256 of the code is stored, in a table readable only with the service role.
-- The value is inserted separately (never committed): see the admin-users function.
create table if not exists public.app_secrets(key text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
