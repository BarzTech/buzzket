-- 0020: Security fixes from the December 2026 review.
-- Safe to run once after 0019. Every statement is idempotent.

-- ---------------------------------------------------------------------------
-- 1. reserve_tickets / expire_stale_reservations were never revoked from
--    anon. Anyone holding the public anon key could call reserve_tickets
--    directly (no 20-ticket cap) and hold an entire tier for 10 minutes,
--    repeatedly. Make them server-only and cap quantity in the DB too.
-- ---------------------------------------------------------------------------
create or replace function public.reserve_tickets(p_tier_id uuid, p_qty int)
returns table (reservation_id uuid, tier_id uuid, quantity int, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total     int;
  v_sold      int;
  v_reserved  int;
  v_available int;
  v_res       public.reservations;
begin
  if p_qty <= 0 then
    raise exception 'Quantity must be positive';
  end if;
  if p_qty > 20 then
    raise exception 'You can reserve at most 20 tickets at a time';
  end if;

  select t.quantity_total, t.quantity_sold
    into v_total, v_sold
    from public.ticket_tiers t
   where t.id = p_tier_id
     for update;

  if not found then
    raise exception 'Ticket tier % not found', p_tier_id;
  end if;

  update public.reservations r
     set status = 'expired'
   where r.tier_id = p_tier_id
     and r.status = 'active'
     and r.expires_at <= now();

  select coalesce(sum(r.quantity), 0)::int
    into v_reserved
    from public.reservations r
   where r.tier_id = p_tier_id
     and r.status = 'active'
     and r.expires_at > now();

  v_available := v_total - v_sold - v_reserved;

  if v_available < p_qty then
    raise exception 'Only % ticket(s) left for this tier', greatest(v_available, 0)
      using errcode = 'P0001';
  end if;

  insert into public.reservations (tier_id, quantity, status, expires_at)
  values (p_tier_id, p_qty, 'active', now() + interval '10 minutes')
  returning * into v_res;

  return query
    select v_res.id, v_res.tier_id, v_res.quantity, v_res.expires_at;
end;
$$;

revoke all on function public.reserve_tickets(uuid, int) from public, anon, authenticated;
grant execute on function public.reserve_tickets(uuid, int) to service_role;
revoke all on function public.expire_stale_reservations() from public, anon, authenticated;
grant execute on function public.expire_stale_reservations() to service_role;

-- ---------------------------------------------------------------------------
-- 2. dashboard_stats(uuid) still had the default PUBLIC execute grant, and
--    for anon / service_role callers auth.uid() is NULL, so
--    "p_organizer_id <> auth.uid()" was NULL and the guard never fired.
--    Result: anyone could read platform-wide or any organiser's revenue.
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_stats(p_organizer_id uuid default null)
returns table (
  total_sales bigint,
  tickets_sold bigint,
  total_events bigint,
  attendees bigint,
  platform_commission bigint,
  organizer_payout bigint
)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  -- The server (service_role) authorises the caller itself before calling.
  if coalesce(auth.role(), '') <> 'service_role' then
    if auth.uid() is null then
      raise exception 'Not authorized';
    end if;
    if not public.is_admin() then
      p_organizer_id := auth.uid();   -- non-admins only ever see their own stats
    end if;
  end if;

  return query select
    coalesce(sum(o.total), 0)::bigint,
    (select count(*) from public.tickets t
       join public.ticket_tiers tt on tt.id=t.tier_id
       join public.events e on e.id=tt.event_id
      where p_organizer_id is null or e.organizer_id=p_organizer_id),
    (select count(*) from public.events e where p_organizer_id is null or e.organizer_id=p_organizer_id),
    (select count(*) from public.tickets t
       join public.ticket_tiers tt on tt.id=t.tier_id
       join public.events e on e.id=tt.event_id
      where t.status='used' and (p_organizer_id is null or e.organizer_id=p_organizer_id)),
    coalesce(sum(o.fees), 0)::bigint,
    coalesce(sum(case when o.fee_responsibility='organizer' then o.total-o.fees else o.subtotal end), 0)::bigint
  from public.orders o
  where o.status in ('paid', 'payment_approved')
    and (p_organizer_id is null or exists(
      select 1 from public.events e where e.id=o.event_id and e.organizer_id=p_organizer_id
  ));
end;
$$;

revoke all on function public.dashboard_stats(uuid) from public, anon;
grant execute on function public.dashboard_stats(uuid) to authenticated, service_role;
-- The original zero-argument version from 0004 is unused and ambiguous.
drop function if exists public.dashboard_stats();

-- ---------------------------------------------------------------------------
-- 3. events_owner_write let ANY signed-in user (including phone-OTP
--    customers) insert/update events straight through the REST API with
--    organizer_id = themselves and featured = true, skipping organiser
--    approval. All event writes already go through the upsertEvent server
--    function, so the browser does not need this policy at all.
-- ---------------------------------------------------------------------------
drop policy if exists "events_owner_write" on public.events;

-- ---------------------------------------------------------------------------
-- 4. Storage: any signed-in user could upload any file type, any size, to
--    any path in the public event-images / organizer-avatars buckets.
-- ---------------------------------------------------------------------------
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role in ('admin', 'organizer')
  );
$$;
revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to authenticated, service_role;

update storage.buckets
   set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif'],
       file_size_limit = 5242880
 where id in ('event-images', 'organizer-avatars');

drop policy if exists "Authenticated Insert Access" on storage.objects;
drop policy if exists "Staff insert event images" on storage.objects;
create policy "Staff insert event images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'event-images' and public.is_staff());

drop policy if exists "Organizer avatar authenticated insert" on storage.objects;
drop policy if exists "Organizer avatar own folder insert" on storage.objects;
create policy "Organizer avatar own folder insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'organizer-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Organizer avatar owner update" on storage.objects;
create policy "Organizer avatar owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'organizer-avatars' and owner = auth.uid())
  with check (
    bucket_id = 'organizer-avatars'
    and owner = auth.uid()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 5. WhatsApp ticket download links never expired. New links now default
--    to 60 days; existing links get the same window from today.
-- ---------------------------------------------------------------------------
alter table public.ticket_download_tokens
  alter column expires_at set default now() + interval '60 days';
update public.ticket_download_tokens
   set expires_at = now() + interval '60 days'
 where expires_at is null and revoked_at is null;
