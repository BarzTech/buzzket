import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getSupabaseBrowserClient } from "../supabase/client";
import { getSupabaseAdmin } from "../supabase/server";
import { assertPlatformOperational } from "./platform";
import { normalizePhoneNumber } from "../payments/phone";
import { MERCHANTS } from "../payments/manual-momo";

// PostgREST ilike treats % and _ as wildcards; escape them so "%" can't match every code.
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export type IssuedTicket = {
  id: string;
  qrToken: string;
  status: string;
  holder: string;
  tier: string;
  price: number;
  orderId: string;
  orderTotal: number;
  contactEmail: string;
  contactPhone: string;
  whatsappNumber?: string;
  event: {
    id: string;
    title: string;
    category: string;
    date: string;
    venue: string;
    city: string;
    image: string;
  };
  seat?: string;
  row?: string;
  gate?: string;
};

type TicketRow = {
  id: string;
  qr_token: string;
  holder_name: string;
  status: string;
  order_id: string;
  order: {
    id: string;
    total: number;
    contact_email: string;
    contact_phone: string | null;
    whatsapp_number?: string | null;
  } | null;
  tier: {
    name: string;
    price: number;
    event: {
      id: string;
      title: string;
      category: string;
      date: string;
      venue: string;
      city: string;
      image: string;
    } | null;
  } | null;
};

export async function getIssuedTicketsForOrder(orderId: string): Promise<IssuedTicket[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error("Ticket lookup requires Supabase server credentials.");
  }

  const { data, error } = await supabase
    .from("tickets")
    .select(
      `
      id,
      qr_token,
      holder_name,
      status,
      order_id,
      order:orders!tickets_order_id_fkey (
        id,
        total,
        contact_email,
        contact_phone,
        whatsapp_number
      ),
      tier:ticket_tiers!tickets_tier_id_fkey (
        name,
        price,
        event:events!ticket_tiers_event_id_fkey (
          id,
          title,
          category,
          date,
          venue,
          city,
          image
        )
      )
    `,
    )
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });

  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as TicketRow[]).map((row) => {
    const tierName = row.tier?.name ?? "General Admission";
    const isVip = /vip/i.test(tierName);
    return {
      id: row.id,
      qrToken: row.qr_token,
      status: row.status,
      holder: row.holder_name,
      tier: tierName,
      price: row.tier?.price ?? 0,
      orderId: row.order?.id ?? row.order_id,
      orderTotal: row.order?.total ?? 0,
      contactEmail: row.order?.contact_email ?? "",
      contactPhone: row.order?.contact_phone ?? "",
      whatsappNumber: row.order?.whatsapp_number ?? row.order?.contact_phone ?? "",
      seat: "GA",
      row: "N/A",
      gate: isVip ? "VIP" : "MAIN",
      event: {
        id: row.tier?.event?.id ?? "",
        title: row.tier?.event?.title ?? "Buzzket Event",
        category: row.tier?.event?.category ?? "Event",
        date: row.tier?.event?.date ?? new Date().toISOString(),
        venue: row.tier?.event?.venue ?? "Confirmed venue",
        city: row.tier?.event?.city ?? "",
        image: row.tier?.event?.image ?? "",
      },
    };
  });
}

// --- Reserve (10-min hold, concurrency-safe via reserve_tickets RPC) ----------

export const reserveTickets = createServerFn({ method: "POST" })
  .validator(z.object({ tierId: z.string().uuid(), qty: z.number().int().min(1).max(20) }))
  .handler(async ({ data }) => {
    await assertPlatformOperational();
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      throw new Error("Ticket reservations require Supabase server credentials.");
    }

    const { data: rows, error } = await supabase.rpc("reserve_tickets", {
      p_tier_id: data.tierId,
      p_qty: data.qty,
    });
    if (error) throw new Error(error.message);
    const row = rows?.[0];
    if (!row) throw new Error("Could not reserve tickets");
    return { reservationId: row.reservation_id, expiresAt: row.expires_at };
  });

// --- Manual Mobile Money (MTN & Airtel), guest checkout ----------------------
// No account is needed. The reservation id (an unguessable UUID returned only
// to the browser that created the hold) acts as the checkout capability, and
// every price is recomputed from database rows on the server.

async function loadActiveReservation(reservationId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase server client is not configured.");
  const { data: reservation, error } = await supabase
    .from("reservations")
    .select("id,tier_id,quantity,status,expires_at,fee_responsibility")
    .eq("id", reservationId)
    .maybeSingle();
  if (error || !reservation || reservation.status !== "active" || Date.parse(reservation.expires_at) <= Date.now()) {
    throw new Error("Your ticket reservation expired or is no longer available. Return to the event and start checkout again.");
  }
  return { supabase, reservation };
}

export const getManualMomoPaymentInfo = createServerFn({ method: "POST" })
  .validator(z.object({
    reservationId: z.string().uuid(),
    network: z.enum(["mtn", "airtel"]),
    promoCode: z.string().max(80).optional(),
  }))
  .handler(async ({ data }) => {
    const { supabase, reservation } = await loadActiveReservation(data.reservationId);
    const { data: tier, error: tierError } = await supabase
      .from("ticket_tiers")
      .select("event_id,price")
      .eq("id", reservation.tier_id)
      .maybeSingle();
    if (tierError || !tier) throw new Error("This ticket type is no longer available.");
    let unitPrice = tier.price;
    if (data.promoCode?.trim()) {
      const { data: promo, error: promoError } = await supabase
        .from("promo_codes")
        .select("type,value,active,expires_at,max_uses,used_count")
        .eq("event_id", tier.event_id)
        .ilike("code", escapeLike(data.promoCode.trim()))
        .maybeSingle();
      if (promoError || !promo || !promo.active ||
        (promo.expires_at && promo.expires_at < new Date().toISOString().slice(0, 10)) ||
        (promo.max_uses !== null && promo.used_count >= promo.max_uses)) {
        throw new Error("That promo code is no longer valid. Recheck your total before paying.");
      }
      unitPrice = promo.type === "percent"
        ? Math.max(0, Math.round(unitPrice * (1 - promo.value / 100)))
        : Math.max(0, unitPrice - promo.value);
    }
    const subtotal = unitPrice * reservation.quantity;
    const platformFee = (Math.ceil((unitPrice + 500) / 0.95) - unitPrice) * reservation.quantity;
    const amount = reservation.fee_responsibility === "organizer" ? subtotal : subtotal + platformFee;
    const merchant = MERCHANTS[data.network];
    const formatted = `UGX ${amount.toLocaleString("en-UG")}`;
    const instructions = data.network === "mtn"
      ? [`Dial ${merchant.ussd} on your phone`, `Enter Merchant Code: ${merchant.code} (${merchant.name})`, `Enter the exact amount: ${formatted}`, "Enter your name as the payment reference", "Enter your MTN MoMo PIN to confirm", "Copy the Transaction ID from the MTN SMS receipt and paste it below"]
      : [`Dial ${merchant.ussd} on your phone`, `Enter Merchant / Pay Code: ${merchant.code} (${merchant.name})`, `Enter the exact amount: ${formatted}`, "Enter your name as the payment reference", "Enter your Airtel Money PIN to confirm", "Copy the Transaction ID from the Airtel SMS receipt and paste it below"];
    return {
      network: data.network, name: merchant.networkName, merchantCode: merchant.code, merchantName: merchant.name,
      ussdCode: merchant.ussd, instructions, amount, subtotal, fees: platformFee,
      feeResponsibility: reservation.fee_responsibility as "customer" | "organizer",
    };
  });

export const submitManualMomoOrder = createServerFn({ method: "POST" })
  .validator(
    z.object({
      reservationId: z.string().uuid(),
      network: z.enum(["mtn", "airtel"]),
      transactionId: z.string().trim().min(3, "Transaction reference / ID is required").max(120),
      contactName: z.string().trim().min(1, "Name is required").max(120),
      contactPhone: z.string().min(8, "Phone number is required").max(20),
      statusToken: z.string().regex(/^[a-f0-9]{64}$/i),
      promoCode: z.string().max(80).optional(),
    }),
  )
  .handler(async ({ data }) => {
    await assertPlatformOperational();
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase server client is not configured.");

    let phone: string;
    try { phone = normalizePhoneNumber(data.contactPhone); }
    catch (e) { throw new Error(e instanceof Error ? e.message : "Enter a valid phone number."); }

    const trimmedTx = data.transactionId.trim();
    const { data: existingApproved } = await supabase
      .from("orders")
      .select("id")
      .ilike("transaction_id", escapeLike(trimmedTx))
      .in("status", ["paid", "payment_approved"])
      .limit(1)
      .maybeSingle();
    if (existingApproved) {
      throw new Error("This Transaction ID has already been used for another order. Check your Mobile Money receipt or WhatsApp support on +256 727 976 626.");
    }

    const merchant = MERCHANTS[data.network];
    const { data: rows, error } = await supabase.rpc("submit_guest_manual_payment", {
      p_reservation_id: data.reservationId,
      p_contact_name: data.contactName.trim(),
      p_phone: phone,
      p_payment_method: merchant.networkName,
      p_transaction_id: trimmedTx,
      p_merchant_code: merchant.code,
      p_status_token: data.statusToken,
      p_promo_code: data.promoCode?.trim() || null,
    });
    if (error) {
      console.error("submit_guest_manual_payment error:", error.message);
      throw new Error(error.message);
    }
    const row = rows?.[0];
    if (!row) throw new Error("Could not process order submission.");
    return { orderId: row.order_id, statusToken: row.status_token };
  });

export const getManualOrderStatus = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: z.string().uuid(), statusToken: z.string().regex(/^[a-f0-9]{64}$/i) }))
  .handler(async ({ data }) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase is not configured.");

    const { createHash } = await import("node:crypto");
    const tokenHash = createHash("sha256").update(data.statusToken).digest("hex");
    const { data: order, error } = await supabase
      .from("orders")
      .select(`
        id,
        event_id,
        status,
        contact_name,
        contact_email,
        contact_phone,
        whatsapp_number,
        payment_method,
        payment_provider,
        transaction_id,
        merchant_code,
        subtotal,
        fees,
        total,
        created_at,
        paid_at,
        rejection_reason,
        event:events (
          id,
          title,
          category,
          date,
          venue,
          city,
          image
        ),
        order_items (
          quantity,
          unit_price,
          tier:ticket_tiers (
            id,
            name
          )
        )
      `)
      .eq("id", data.orderId)
      .eq("guest_status_token_hash", tokenHash)
      .single();

    if (error || !order) {
      throw new Error(`Order not found: ${error?.message || ""}`);
    }

    const isPaid = order.status === "paid" || order.status === "payment_approved";
    let tickets: IssuedTicket[] | null = null;
    if (isPaid) {
      tickets = await getIssuedTicketsForOrder(order.id);
    }

    return {
      order,
      tickets,
      isPaid,
      isPending:
        order.status === "payment_submitted" ||
        order.status === "pending" ||
        order.status === "pending_payment",
      isRejected: order.status === "payment_rejected",
    };
  });

// --- Scan / check-in ----------------------------------------------------------

export type CheckInResult = {
  status: "valid" | "already_used" | "not_found" | "forbidden";
  holder?: string;
  eventId?: string;
};

// NOTE: the old unauthenticated `checkInTicket` server function (service-role,
// no scanner auth) was removed. Scanning goes through checkInTicketClient ->
// check_in_ticket RPC, which verifies the scanner is an admin or the event owner.

export async function checkInTicketClient(token: string): Promise<CheckInResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error("Supabase is not configured. Ticket scanning is disabled.");

  const { data, error } = await supabase.rpc("check_in_ticket", { p_token: token });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { status: "not_found" };
  return {
    status: row.status as CheckInResult["status"],
    holder: row.holder ?? undefined,
    eventId: row.event_id ?? undefined,
  };
}

export const validatePromoCode = createServerFn({ method: "POST" })
  .validator(z.object({ eventId: z.string().min(1), code: z.string().min(1) }))
  .handler(async ({ data }) => {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase is not configured.");

    const { data: promo, error } = await supabase
      .from("promo_codes")
      .select("id, type, value, max_uses, used_count, active, expires_at")
      .eq("event_id", data.eventId)
      .ilike("code", escapeLike(data.code.trim()))
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!promo) throw new Error("Invalid promo code.");
    if (!promo.active) throw new Error("This promo code is no longer active.");
    if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
      throw new Error("This promo code has reached its usage limit.");
    }
    if (promo.expires_at && new Date(promo.expires_at) < new Date()) {
      throw new Error("This promo code has expired.");
    }

    return { id: promo.id, type: promo.type as "percent" | "flat", value: promo.value };
  });

// Only proxy images from our own Supabase Storage public buckets. Without this
// allow-list the endpoint was an open SSRF proxy (any URL, any response).
const MAX_PROXY_IMAGE_BYTES = 5 * 1024 * 1024;
function isAllowedImageUrl(raw: string): boolean {
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  if (!base) return false;
  try {
    const url = new URL(raw);
    const allowed = new URL(base);
    if (url.protocol !== "https:") return false;
    if (url.host === "images.unsplash.com") return true; // seed catalogue images
    return url.host === allowed.host &&
      (url.pathname.startsWith("/storage/v1/object/public/event-images/") ||
       url.pathname.startsWith("/storage/v1/object/public/organizer-avatars/"));
  } catch {
    return false;
  }
}

export const getEventImageBase64 = createServerFn({ method: "POST" })
  .validator(z.object({ url: z.string().url().max(2048) }))
  .handler(async ({ data }) => {
    if (!isAllowedImageUrl(data.url)) return { base64: null, contentType: null };
    try {
      const res = await fetch(data.url, { redirect: "error" });
      if (!res.ok) return { base64: null, contentType: null };
      const contentType = res.headers.get("content-type") ?? "";
      if (!/^image\/(jpeg|png|webp|gif)$/i.test(contentType.split(";")[0].trim())) {
        return { base64: null, contentType: null };
      }
      if (Number(res.headers.get("content-length") ?? 0) > MAX_PROXY_IMAGE_BYTES) {
        return { base64: null, contentType: null };
      }
      const buffer = await res.arrayBuffer();
      if (buffer.byteLength > MAX_PROXY_IMAGE_BYTES) return { base64: null, contentType: null };
      const base64 = Buffer.from(buffer).toString("base64");
      return { base64, contentType };
    } catch (e) {
      console.error("Error proxying event image:", e);
      return { base64: null, contentType: null };
    }
  });

export type TicketVerificationData = {
  valid: boolean;
  status: "valid" | "used" | "void" | "not_found";
  ticketNumber: string;
  holderName: string;
  tierName: string;
  price: number;
  eventName: string;
  category: string;
  eventDate: string;
  venue: string;
  city: string;
  image: string;
  usedAt?: string | null;
  seat: string;
  row: string;
  gate: string;
};

export const getTicketVerification = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(1) }))
  .handler(async ({ data }): Promise<TicketVerificationData> => {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase is not configured.");

    const { data: ticket, error } = await supabase
      .from("tickets")
      .select(
        `
        id,
        qr_token,
        status,
        holder_name,
        used_at,
        tier:ticket_tiers!tickets_tier_id_fkey (
          name,
          price,
          event:events!ticket_tiers_event_id_fkey (
            id,
            title,
            category,
            date,
            venue,
            city,
            image
          )
        )
      `,
      )
      .eq("qr_token", data.token)
      .maybeSingle();

    if (error) throw new Error(error.message);

    if (!ticket) {
      return {
        valid: false,
        status: "not_found",
        ticketNumber: "UNKNOWN",
        holderName: "",
        tierName: "",
        price: 0,
        eventName: "",
        category: "EVENT",
        eventDate: "",
        venue: "",
        city: "",
        image: "",
        seat: "GA",
        row: "N/A",
        gate: "MAIN",
      };
    }

    const tier = ticket.tier as unknown as {
      name: string;
      price: number;
      event: {
        id: string;
        title: string;
        category: string;
        date: string;
        venue: string;
        city: string;
        image: string;
      } | null;
    } | null;

    const isVip = /vip/i.test(tier?.name ?? "");
    const cleanId = ticket.id.replace(/-/g, "").slice(0, 8).toUpperCase();

    return {
      valid: ticket.status === "valid",
      status: ticket.status as "valid" | "used" | "void",
      ticketNumber: `BZK-${cleanId}`,
      holderName: ticket.holder_name || "Guest",
      tierName: tier?.name ?? "General Admission",
      price: tier?.price ?? 0,
      eventName: tier?.event?.title ?? "Buzzket Event",
      category: tier?.event?.category ?? "EVENT",
      eventDate: tier?.event?.date ?? new Date().toISOString(),
      venue: tier?.event?.venue ?? "Confirmed Venue",
      city: tier?.event?.city ?? "",
      image: tier?.event?.image ?? "",
      usedAt: ticket.used_at,
      seat: "GA",
      row: "N/A",
      gate: isVip ? "VIP" : "MAIN",
    };
  });
