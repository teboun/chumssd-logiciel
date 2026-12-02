-- Bladi Auto: database for the car website (Supabase project "bladi-auto").
-- Already applied. Kept here to rebuild the project if needed.
-- After running it, set the one-time admin setup code (see the end of this file).

create extension if not exists pgcrypto with schema extensions;

create table public.admins(
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy admins_self on public.admins for select to authenticated using (user_id = (select auth.uid()));

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.setup(id int primary key default 1 check (id = 1), salt text not null, hash text not null);
alter table private.setup enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- one-time: the first signed-in user with the setup code becomes admin
create or replace function public.claim_admin(code text) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare s private.setup%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.admins) then raise exception 'already_set_up'; end if;
  select * into s from private.setup where id = 1;
  if not found or encode(extensions.digest(s.salt || upper(trim(code)), 'sha256'), 'hex') <> s.hash then
    raise exception 'wrong_code';
  end if;
  insert into public.admins(user_id) values ((select auth.uid()));
  return true;
end $$;
revoke all on function public.claim_admin(text) from public, anon;
grant execute on function public.claim_admin(text) to authenticated;

create table public.cars(
  id bigint generated always as identity primary key,
  make text not null check (length(make) between 1 and 60),
  model text not null check (length(model) between 1 and 60),
  version text not null default '' check (length(version) <= 80),
  year int not null check (year between 1950 and 2100),
  km int not null default 0 check (km >= 0),
  fuel text not null default 'essence' check (fuel in ('essence','diesel','gpl','hybride','electrique')),
  gear text not null default 'manuelle' check (gear in ('manuelle','auto')),
  body text not null default 'sedan' check (body in ('sedan','hatch','suv','pickup')),
  hp int check (hp between 1 and 2000),
  color text not null default '#9aa3ab' check (color ~ '^#[0-9a-fA-F]{6}$'),
  price bigint not null check (price >= 0),
  cond text not null default 'used' check (cond in ('new','used')),
  hand int not null default 1 check (hand between 0 and 3),
  opts text[] not null default '{}',
  photos text[] not null default '{}',
  notes text not null default '' check (length(notes) <= 2000),
  reserved boolean not null default false,
  sold boolean not null default false,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cars_public_idx on public.cars (published, sold);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end $$;
create trigger cars_touch before update on public.cars for each row execute function public.touch_updated_at();

alter table public.cars enable row level security;
create policy cars_read_public on public.cars for select to anon using (published);
create policy cars_read_auth on public.cars for select to authenticated using (published or (select public.is_admin()));
create policy cars_insert on public.cars for insert to authenticated with check ((select public.is_admin()));
create policy cars_update on public.cars for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy cars_delete on public.cars for delete to authenticated using ((select public.is_admin()));

create table public.settings(
  id int primary key default 1 check (id = 1),
  name text not null default 'Bladi Auto',
  phone text not null default '',
  whatsapp text not null default '' check (whatsapp ~ '^[0-9]*$'),
  map_url text not null default '',
  address_fr text not null default '', address_ar text not null default '', address_en text not null default '',
  hours_fr text not null default '', hours_ar text not null default '', hours_en text not null default '',
  updated_at timestamptz not null default now()
);
create trigger settings_touch before update on public.settings for each row execute function public.touch_updated_at();
alter table public.settings enable row level security;
create policy settings_read on public.settings for select to anon, authenticated using (true);
create policy settings_update on public.settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
insert into public.settings(id) values (1);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('car-photos', 'car-photos', true, 5242880, array['image/jpeg','image/png','image/webp']);
create policy car_photos_insert on storage.objects for insert to authenticated with check (bucket_id = 'car-photos' and (select public.is_admin()));
create policy car_photos_update on storage.objects for update to authenticated using (bucket_id = 'car-photos' and (select public.is_admin()));
create policy car_photos_delete on storage.objects for delete to authenticated using (bucket_id = 'car-photos' and (select public.is_admin()));

-- Setup code (never commit the real one). Pick a code, then run:
--   insert into private.setup(id, salt, hash)
--   values (1, 'SOME-RANDOM-SALT', encode(extensions.digest('SOME-RANDOM-SALT' || 'YOUR-CODE-IN-CAPITALS', 'sha256'), 'hex'));
