-- FLY — migration 005: garments added by link
-- Paste into Supabase → SQL Editor → New query → Run. Safe to re-run.
--
-- Why: a garment can now come from a product page instead of a camera. It needs
-- to link back to where it's from, and to keep the price that page stated.
--
-- All three are null for every photographed garment, including every row that
-- exists today, and stay null. Nothing is backfilled: there is no source to
-- know. The app reads null as "this came from a camera".
--
-- The price is what the page said when the piece was added. It is not updated,
-- and the app labels it that way. Currency is null when the page didn't state
-- one; it is never assumed.
--
-- `photo` is unchanged: base64 for camera photos, the retailer's image URL for
-- link items.
--
-- No policy changes. RLS on public.garments covers new columns. Note that this
-- includes "public closets show garments": someone who makes their closet public
-- makes these links and prices readable too.
--
-- Until this has run, saving a LINK item to an account fails. Camera garments
-- are unaffected — the app only sends these columns when they have a value.

alter table public.garments
  add column if not exists source_url      text,          -- the product page, http(s) only
  add column if not exists source_price    numeric(12,2), -- as stated on that page
  add column if not exists source_currency text;          -- ISO 4217, e.g. "GBP"

-- This value becomes an href. The app checks it too; this is the backstop.
alter table public.garments drop constraint if exists garments_source_url_http;
alter table public.garments add constraint garments_source_url_http
  check (source_url is null or source_url ~* '^https?://');
