-- 0021: Guest checkout (no login) with manual Mobile Money confirmation and
-- SMS delivery of the ticket download link. Email is no longer collected.
--
-- The server (service_role) is the only caller. Price, quantity, event and
-- totals always come from locked database rows, never from the browser.

create or replace function public.submit_guest_manual_payment(
  p_reservation_id uuid,
  p_contact_name   text,
  p_phone          text,
  p_payment_method text,
  p_transaction_id text,
  p_merchant_code  text,
  p_status_token   text,
  p_promo_code     text default null
) returns table(order_id uuid, status_token text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_res public.reservations; v_tier public.ticket_tiers; v_order public.orders;
  v_price integer; v_subtotal integer; v_total integer; v_fees integer;
  v_fee_responsibility text; v_token text := p_status_token; v_promo record;
begin
  if nullif(btrim(p_contact_name), '') is null or length(btrim(p_contact_name)) > 120 then
    raise exception 'Enter the ticket holder''s name';
  end if;
  if coalesce(p_phone, '') !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a valid phone number in international format';
  end if;
  if nullif(btrim(p_transaction_id), '') is null then raise exception 'Transaction ID is required'; end if;
  if length(btrim(p_transaction_id)) > 120 then raise exception 'Transaction ID is too long'; end if;
  if coalesce(v_token, '') !~ '^[A-Fa-f0-9]{64}$' then raise exception 'Invalid order status token'; end if;

  select * into v_res from public.reservations where id = p_reservation_id for update;
  if not found then raise exception 'Reservation not found'; end if;

  -- Idempotent retry from the same browser (same status token).
  if v_res.status = 'confirmed' and v_res.order_id is not null then
    if exists(select 1 from public.orders
              where id = v_res.order_id
                and guest_status_token_hash = encode(digest(v_token, 'sha256'), 'hex')) then
      return query select v_res.order_id, v_token; return;
    end if;
    raise exception 'Reservation has already been submitted';
  end if;
  if v_res.status <> 'active' then raise exception 'Reservation is no longer active'; end if;
  if v_res.expires_at <= now() then
    update public.reservations set status = 'expired' where id = v_res.id;
    raise exception 'Reservation has expired';
  end if;

  select * into v_tier from public.ticket_tiers where id = v_res.tier_id for update;
  if v_tier.quantity_sold + v_res.quantity > v_tier.quantity_total then raise exception 'Sold out'; end if;

  v_fee_responsibility := coalesce(v_res.fee_responsibility, 'customer');
  v_price := v_tier.price;
  if p_promo_code is not null and btrim(p_promo_code) <> '' then
    select * into v_promo from public.promo_codes
      where upper(code) = upper(btrim(p_promo_code)) and event_id = v_tier.event_id
        and active = true and (expires_at is null or expires_at >= current_date)
        and (max_uses is null or used_count < max_uses)
      for update;
    if not found then raise exception 'Promo code is invalid or expired'; end if;
    if v_promo.type = 'percent' then
      v_price := greatest(0, round(v_price * (1 - v_promo.value::numeric / 100))::integer);
    else
      v_price := greatest(0, v_price - v_promo.value);
    end if;
    update public.promo_codes set used_count = used_count + 1 where id = v_promo.id;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(lower(btrim(p_transaction_id)), 0));
  if exists(select 1 from public.orders
            where lower(btrim(transaction_id)) = lower(btrim(p_transaction_id))
              and status in ('payment_submitted', 'paid', 'payment_approved')) then
    raise exception 'This transaction ID is already attached to an active or approved order';
  end if;

  v_subtotal := v_price * v_res.quantity;
  v_fees := (ceil((v_price + 500)::numeric / 0.95)::integer - v_price) * v_res.quantity;
  v_total := case when v_fee_responsibility = 'customer' then v_subtotal + v_fees else v_subtotal end;

  insert into public.orders(
    event_id, status, contact_name, contact_email, contact_phone, whatsapp_number,
    payment_method, payment_provider, transaction_id, merchant_code,
    subtotal, fees, total, fee_responsibility, guest_status_token_hash, created_at)
  values(
    v_tier.event_id, 'payment_submitted', btrim(p_contact_name), '', p_phone, null,
    p_payment_method, 'manual_momo', btrim(p_transaction_id), p_merchant_code,
    v_subtotal, v_fees, v_total, v_fee_responsibility,
    encode(digest(v_token, 'sha256'), 'hex'), now())
  returning * into v_order;

  insert into public.order_items(order_id, tier_id, quantity, unit_price)
    values(v_order.id, v_res.tier_id, v_res.quantity, v_price);
  update public.ticket_tiers set quantity_sold = quantity_sold + v_res.quantity where id = v_res.tier_id;
  update public.reservations set status = 'confirmed', order_id = v_order.id where id = v_res.id;
  insert into public.payment_audit_logs(order_id, action, previous_status, new_status, transaction_id)
    values(v_order.id, 'submitted', 'pending', 'payment_submitted', btrim(p_transaction_id));

  return query select v_order.id, v_token;
end $$;

revoke all on function public.submit_guest_manual_payment(uuid, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_guest_manual_payment(uuid, text, text, text, text, text, text, text)
  to service_role;

-- Fix: the 0016 version of check_in_ticket left `status` unqualified in its
-- UPDATE, which clashes with the function's output column and makes every
-- scan of a valid ticket fail with "column reference status is ambiguous".
create or replace function public.check_in_ticket(p_token uuid)
returns table (status text, holder text, event_id text)
language plpgsql security definer set search_path = public, auth as $$
declare v_ticket_id uuid; v_status text; v_holder text; v_event_id text; v_allowed boolean; v_count int;
begin
  select t.id, t.status, t.holder_name, tt.event_id
    into v_ticket_id, v_status, v_holder, v_event_id
    from public.tickets t join public.ticket_tiers tt on tt.id = t.tier_id
   where t.qr_token = p_token;
  if not found then return query select 'not_found'::text, null::text, null::text; return; end if;

  select public.is_admin() or exists(
    select 1 from public.events e
     where e.id = v_event_id and e.organizer_id = auth.uid()
       and exists(select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'organizer')
  ) into v_allowed;
  if not coalesce(v_allowed, false) then return query select 'forbidden'::text, v_holder, v_event_id; return; end if;
  if v_status <> 'valid' then return query select 'already_used'::text, v_holder, v_event_id; return; end if;

  update public.tickets t set status = 'used', used_at = now()
   where t.id = v_ticket_id and t.status = 'valid';
  get diagnostics v_count = row_count;
  if v_count = 0 then return query select 'already_used'::text, v_holder, v_event_id; return; end if;
  return query select 'valid'::text, v_holder, v_event_id;
end $$;
revoke all on function public.check_in_ticket(uuid) from public, anon;
grant execute on function public.check_in_ticket(uuid) to authenticated;
