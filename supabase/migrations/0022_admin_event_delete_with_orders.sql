-- 0022: Let admins delete an event that already has orders, on purpose.
--
-- orders.event_id is ON DELETE RESTRICT so sales records can't disappear by
-- accident. This function deletes an event in one transaction:
--   * without p_force it refuses when orders exist, and says how many;
--   * with p_force it first deletes the event's orders (their items,
--     tickets, audit logs and download links cascade), then the event
--     (tiers, reservations and promo codes cascade).
-- Only the server (service_role) can call it; the server checks the caller
-- is an admin first.

create or replace function public.admin_delete_event(p_event_id text, p_force boolean default false)
returns table(deleted_orders int, deleted_tickets int)
language plpgsql security definer set search_path = public as $$
declare v_orders int; v_tickets int;
begin
  perform 1 from public.events e where e.id = p_event_id for update;
  if not found then raise exception 'Event not found'; end if;

  select count(*) into v_orders from public.orders o where o.event_id = p_event_id;
  select count(*) into v_tickets
    from public.tickets t join public.ticket_tiers tt on tt.id = t.tier_id
   where tt.event_id = p_event_id;

  if v_orders > 0 and not p_force then
    raise exception 'HAS_ORDERS:%:%', v_orders, v_tickets;
  end if;

  -- Tickets on these tiers that belong to other events' orders can't exist,
  -- but clear any stray ones so the tier delete can't be blocked.
  delete from public.orders o where o.event_id = p_event_id;
  delete from public.tickets t using public.ticket_tiers tt
   where tt.id = t.tier_id and tt.event_id = p_event_id;
  delete from public.order_items oi using public.ticket_tiers tt
   where tt.id = oi.tier_id and tt.event_id = p_event_id;
  delete from public.events e where e.id = p_event_id;

  return query select v_orders, v_tickets;
end $$;

revoke all on function public.admin_delete_event(text, boolean) from public, anon, authenticated;
grant execute on function public.admin_delete_event(text, boolean) to service_role;
