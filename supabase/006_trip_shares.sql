-- FLY — migration 006: share a trip by link
-- Paste into Supabase → SQL Editor → New query → Run. Safe to re-run.
-- It adds one table and three functions. It changes nothing that exists today.
--
-- How it keeps trips private:
--   * The shared version is a separate, trimmed COPY. No rule on `trips`
--     changes, so a real trip is still readable by its owner only.
--   * The only public way in is get_shared_trip(token), which takes one exact
--     token and returns one copy. There is deliberately no "anyone can read"
--     policy on the table: that would let anyone list every shared trip.
--   * The database picks the token (122 random bits). The app can't choose it.
--   * trip_share_ok() refuses a copy holding any field not listed here, so a
--     bug in the app can't publish notes, photos or what someone owns. It checks
--     fields, not wording: leaving out documents and medication is the app's job.
--   * Deleting the row turns the link off. Deleting the trip or the account
--     deletes the row.
--
-- After running it: node scripts/privacy-test.mjs
--
-- To undo (this turns off every shared link; trips are not touched):
--   drop table public.trip_shares;
--   drop function public.get_shared_trip(text);
--   drop function public.trip_share_ok(jsonb);
--   drop function public.trip_share_list_ok(jsonb, text[]);

begin;

-- A list of plain text (keys is null), or of flat objects using only `keys`.
create or replace function public.trip_share_list_ok(list jsonb, keys text[])
returns boolean language sql immutable set search_path = '' as $$
  select case
    when list is null then true
    when jsonb_typeof(list) <> 'array' then false
    else not exists (
      select 1 from jsonb_array_elements(list) as e(v)
      where case
        when keys is null then jsonb_typeof(v) <> 'string'
        when jsonb_typeof(v) <> 'object' then true
        else (v - keys) <> '{}'::jsonb or exists (
          select 1 from jsonb_each(v) as f(k, x) where jsonb_typeof(x) in ('object', 'array'))
      end)
  end;
$$;

create or replace function public.trip_share_ok(p jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case
    when jsonb_typeof(p) <> 'object' then false
    when octet_length(p::text) > 65536 then false
    when (p - array['v','title','name','month','nights','start','end','past','places','plans','weather','items']) <> '{}'::jsonb then false
    when exists (
      select 1 from jsonb_each(p) as f(k, x)
      where k not in ('places','plans','weather','items') and jsonb_typeof(x) in ('object','array')) then false
    else jsonb_typeof(p -> 'title') = 'string'
      and length(p ->> 'title') <= 120
      and length(coalesce(p ->> 'name', '')) <= 40
      and p ? 'items'
      and public.trip_share_list_ok(p -> 'places', null)
      and public.trip_share_list_ok(p -> 'plans', null)
      and public.trip_share_list_ok(p -> 'weather', array['city','hi','lo','days','rainDays','typical'])
      and public.trip_share_list_ok(p -> 'items', array['label','qty','group','kind','unused'])
  end, false);
$$;

create table if not exists public.trip_shares (
  token      text primary key default replace(gen_random_uuid()::text, '-', ''),
  user_id    uuid not null references auth.users(id) on delete cascade,
  client_id  text not null,                 -- the app's trip id; never given out
  payload    jsonb not null,                -- the trimmed copy a visitor sees
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trip_shares_one_per_trip unique (user_id, client_id),
  constraint trip_shares_own_trip foreign key (user_id, client_id)
    references public.trips (user_id, client_id) on delete cascade,
  constraint trip_shares_payload_ok check (public.trip_share_ok(payload))
);

alter table public.trip_shares enable row level security;

drop policy if exists "own shares" on public.trip_shares;
create policy "own shares" on public.trip_shares
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Supabase gives new tables and functions to everyone by default. Take that
-- back, then allow only what's needed. No update on `token`: for a new address,
-- delete the row and share again.
revoke all on public.trip_shares from public, anon, authenticated;
grant select, delete on public.trip_shares to authenticated;
grant insert (user_id, client_id, payload) on public.trip_shares to authenticated;
grant update (payload) on public.trip_shares to authenticated;

drop trigger if exists touch_trip_shares on public.trip_shares;
create trigger touch_trip_shares before update on public.trip_shares
  for each row execute function public.touch_updated_at();

-- Runs with the owner's rights so a visitor can read one copy without having
-- any access to the table. Returns the copy and nothing else.
create or replace function public.get_shared_trip(share_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select payload from public.trip_shares where token = share_token;
$$;

revoke all on function public.get_shared_trip(text) from public;
grant execute on function public.get_shared_trip(text) to anon, authenticated;
revoke all on function public.trip_share_ok(jsonb) from public, anon;
revoke all on function public.trip_share_list_ok(jsonb, text[]) from public, anon;
grant execute on function public.trip_share_ok(jsonb) to authenticated;
grant execute on function public.trip_share_list_ok(jsonb, text[]) to authenticated;

commit;
