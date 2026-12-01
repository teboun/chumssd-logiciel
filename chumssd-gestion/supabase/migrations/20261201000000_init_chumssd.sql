-- Chumssd Gestion: database schema (applied to Supabase project xxwvftgueiksrlqpjgze).

-- Users of the shop: admin or employee
create table public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text not null default '',
  role text not null default 'employee' check (role in ('admin','employee')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_member() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id = auth.uid() and active)
$$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id = auth.uid() and active and role = 'admin')
$$;
create or replace function public.has_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where role = 'admin')
$$;
revoke execute on function public.is_member(), public.is_admin() from public, anon;
grant execute on function public.is_member(), public.is_admin() to authenticated;
grant execute on function public.has_admin() to anon, authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- All shop data, one row per document (products, clients, sales, ...)
create table public.docs(
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  ts bigint generated always as (case when jsonb_typeof(data->'ts') = 'number' then floor((data->>'ts')::numeric)::bigint end) stored,
  name text generated always as (data->>'name') stored,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
create index docs_col_ts on public.docs (col, ts desc);
create index docs_col_name on public.docs (col, name);
alter table public.docs enable row level security;
alter table public.docs replica identity full;
alter publication supabase_realtime add table public.docs;

-- Employees: no access to expenses, purchases, suppliers
create policy docs_select on public.docs for select to authenticated using (
  public.is_admin() or (public.is_member() and col not in ('expenses','purchases','suppliers'))
);
create policy docs_insert on public.docs for insert to authenticated with check (
  public.is_admin() or (public.is_member() and col in ('products','clients','sales','adjust'))
);
-- Employees can record payments / workshop status, but not cancel a sale
create policy docs_update on public.docs for update to authenticated using (
  public.is_admin() or (public.is_member() and col in ('products','clients','sales'))
) with check (
  public.is_admin() or (public.is_member() and col in ('products','clients','sales') and coalesce(data->>'status','') <> 'annulee')
);
create policy docs_delete on public.docs for delete to authenticated using (public.is_admin());

-- Merge fields into a document (RLS applies)
create or replace function public.doc_merge(p_col text, p_id text, p_patch jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
  update public.docs set data = data || p_patch, updated_at = now() where col = p_col and id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;
revoke execute on function public.doc_merge(text,text,jsonb) from public, anon;
grant execute on function public.doc_merge(text,text,jsonb) to authenticated;

-- Invoice / purchase numbering without duplicates
create table public.counters(key text primary key, last integer not null default 0);
alter table public.counters enable row level security;
create or replace function public.next_no(p_key text, p_min integer) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if not public.is_member() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.counters(key, last) values (p_key, greatest(p_min, 1))
  on conflict (key) do update set last = greatest(public.counters.last + 1, p_min)
  returning last into n;
  return n;
end $$;
revoke execute on function public.next_no(text,integer) from public, anon;
grant execute on function public.next_no(text,integer) to authenticated;
