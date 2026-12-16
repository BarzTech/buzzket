import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  fetchPlatformSettings,
  type PlatformSettings,
} from "./platform";
import { getSupabaseAdmin } from "../supabase/server";
import type { ManualPaymentStatus, ManualVerificationItem } from "../payments/types";
import { sendTwilioSms, buildRejectionSms } from "../sms/twilio";
import { sendTicketLinkSms } from "../ticket-delivery.server";
import { formatTicketNumber } from "../format";

export type { PlatformSettings, ManualVerificationItem };

export type PayoutStatus = "pending" | "approved" | "rejected" | "paid";

export type Payout = {
  id: string;
  organizerId: string;
  organizerName: string;
  organizerEmail: string;
  eventTitle: string;
  grossAmount: number;
  platformFee: number;
  netAmount: number;
  ticketsSold: number;
  status: PayoutStatus;
  requestedAt: string;
  resolvedAt: string | null;
  paymentMethod: string;
  paymentAccount: string;
};

export type OrganizerRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  totalGross: number;
  totalFees: number;
  totalNet: number;
  totalTicketsSold: number;
  totalEvents: number;
  pendingPayout: number;
  joinedAt: string;
  approvalStatus: string;
};

export type PlatformOrder = {
  id: string;
  eventTitle: string;
  organizerName: string;
  buyerName: string;
  buyerPhone: string;
  ticketTier: string;
  qty: number;
  unitPrice: number;
  totalGross: number;
  platformFee: number;
  organizerNet: number;
  paymentMethod: string;
  status: "confirmed" | "pending" | "rejected" | "cancelled";
  purchasedAt: string;
};

export type AdminStats = {
  totalGrossRevenue: number;
  totalPlatformEarnings: number;
  totalOrganizerPayouts: number;
  pendingPayoutsAmount: number;
  totalTicketsSold: number;
  totalOrganizers: number;
  totalEvents: number;
  totalOrders: number;
};

const adminRequestSchema = z.object({ accessToken: z.string().min(1) });

/** Manual MoMo approvals use payment_approved; legacy orders use paid. */
const PAID_STATUSES = new Set(["paid", "payment_approved"]);
const isPaidStatus = (status: string) => PAID_STATUSES.has(status);

async function getUserContacts(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  userIds: string[],
): Promise<Map<string, { email: string; phone: string }>> {
  const contacts = new Map<string, { email: string; phone: string }>();
  await Promise.all(userIds.map(async (id) => {
    const { data } = await supabase.auth.admin.getUserById(id);
    if (data?.user) contacts.set(id, { email: data.user.email ?? "", phone: data.user.phone ?? "" });
  }));
  return contacts;
}

export const verifyAdminLogin = createServerFn({ method: "POST" })
  .validator(adminRequestSchema)
  .handler(async ({ data }) => {
    await requireAdmin(data.accessToken);
    return { isAdmin: true };
  });

async function requireAdmin(accessToken: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase is not configured.");

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) throw new Error("Admin session is invalid.");
  const { data: adminRole } = await supabase.from("user_roles").select("user_id").eq("user_id", data.user.id).eq("role", "admin").maybeSingle();
  if (!adminRole) {
    throw new Error("This account is not authorised for the admin console.");
  }

  return supabase;
}

async function requireAdminUser(accessToken: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase is not configured.");

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) throw new Error("Admin session is invalid.");
  const { data: adminRole } = await supabase.from("user_roles").select("user_id").eq("user_id", data.user.id).eq("role", "admin").maybeSingle();
  if (!adminRole) {
    throw new Error("This account is not authorised for the admin console.");
  }

  return { supabase, user: data.user };
}

export const getAdminPayouts = createServerFn({ method: "POST" })
  .validator(adminRequestSchema)
  .handler(async ({ data: request }): Promise<Payout[]> => {
    const supabase = await requireAdmin(request.accessToken);

    const { data: payouts, error: payoutsError } = await supabase
      .from("payout_requests")
      .select(`
        id,
        organizer_id,
        amount,
        status,
        payment_method,
        payment_account,
        note,
        requested_at,
        resolved_at
      `)
      .order("requested_at", { ascending: false });

    if (payoutsError) throw new Error(payoutsError.message);

    const organizerIds = Array.from(new Set((payouts ?? []).map(p => p.organizer_id)));
    
    let profiles: Record<string, string> = {};
    if (organizerIds.length > 0) {
      const { data: profilesData, error: profilesError } = await supabase
        .from("organizer_profiles")
        .select("user_id, display_name")
        .in("user_id", organizerIds);
        
      if (!profilesError && profilesData) {
        profiles = profilesData.reduce((acc, p) => {
          acc[p.user_id] = p.display_name;
          return acc;
        }, {} as Record<string, string>);
      }
    }

    const contacts = await getUserContacts(supabase, organizerIds);
    return (payouts ?? []).map((row) => {
      return {
        id: row.id,
        organizerId: row.organizer_id,
        organizerName: profiles[row.organizer_id] || "Organizer",
        organizerEmail: contacts.get(row.organizer_id)?.email || contacts.get(row.organizer_id)?.phone || "-",
        eventTitle: "Wallet Payout",
        grossAmount: row.amount,
        platformFee: 0,
        netAmount: row.amount,
        ticketsSold: 0,
        status: row.status as PayoutStatus,
        requestedAt: row.requested_at,
        resolvedAt: row.resolved_at,
        paymentMethod: row.payment_method,
        paymentAccount: row.payment_account,
      };
    });
  });

export const updateAdminPayout = createServerFn({ method: "POST" })
  .validator(
    adminRequestSchema.extend({
      payoutId: z.string().min(1),
      status: z.enum(["pending", "approved", "rejected", "paid"]),
    })
  )
  .handler(async ({ data: request }) => {
    const supabase = await requireAdmin(request.accessToken);

    const { error } = await supabase
      .from("payout_requests")
      .update({
        status: request.status,
        resolved_at: request.status !== "pending" ? new Date().toISOString() : null,
      })
      .eq("id", request.payoutId);

    if (error) throw new Error(error.message);

    return { ok: true };
  });

export type DeleteEventResult =
  | { ok: true; deletedOrders: number; deletedTickets: number }
  | { ok: false; needsConfirmation: true; orders: number; tickets: number };

/**
 * Deletes an event. If it has orders, the first call returns the counts so the
 * admin can confirm; calling again with force removes the orders and tickets too.
 */
export const deleteAdminEvent = createServerFn({ method: "POST" })
  .validator(adminRequestSchema.extend({ eventId: z.string().min(1), force: z.boolean().optional() }))
  .handler(async ({ data: request }): Promise<DeleteEventResult> => {
    const supabase = await requireAdmin(request.accessToken);
    const { data, error } = await supabase.rpc("admin_delete_event", {
      p_event_id: request.eventId,
      p_force: request.force ?? false,
    });
    if (error) {
      const match = /HAS_ORDERS:(\d+):(\d+)/.exec(error.message);
      if (match) return { ok: false, needsConfirmation: true, orders: Number(match[1]), tickets: Number(match[2]) };
      throw new Error(error.message);
    }
    const row = data?.[0];
    return { ok: true, deletedOrders: row?.deleted_orders ?? 0, deletedTickets: row?.deleted_tickets ?? 0 };
  });

export type AdminEvent = {
  id: string;
  title: string;
  organizerName: string;
  date: string;
  createdAt: string;
};

export const getAdminEvents = createServerFn({ method: "POST" })
  .validator(adminRequestSchema)
  .handler(async ({ data: request }): Promise<AdminEvent[]> => {
    const supabase = await requireAdmin(request.accessToken);
    const { data, error } = await supabase
      .from("events")
      .select("id, title, organizer_name, date, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      organizerName: row.organizer_name || "Unknown",
      date: row.date,
      createdAt: row.created_at,
    }));
  });

export const getAdminOrganizers = createServerFn({ method: "POST" })
  .validator(adminRequestSchema)
  .handler(async ({ data: request }): Promise<OrganizerRow[]> => {
  const supabase = await requireAdmin(request.accessToken);

  // Get all events.
  const { data: events, error: eventsError } = await supabase
    .from("events")
    .select("id, organizer_id, organizer_name, created_at");
  if (eventsError) throw new Error(eventsError.message);

  // Get all orders.
  const { data: orders, error: ordersError } = await supabase
    .from("orders")
    .select("id, event_id, status, total, fees, subtotal, fee_responsibility");
  if (ordersError) throw new Error(ordersError.message);

  // Group events by organizer.
  const orgMap = new Map<string, {
    id: string;
    name: string;
    email: string;
    phone: string;
    totalGross: number;
    totalFees: number;
    totalNet: number;
    totalTicketsSold: number;
    totalEvents: number;
    pendingPayout: number;
    joinedAt: string;
    approvalStatus: string;
  }>();

  const { data: profiles, error: profilesError } = await supabase
    .from("organizer_profiles")
    .select("user_id, approval_status, display_name, created_at, phone, recovery_phone");
  if (profilesError) throw new Error(profilesError.message);

  for (const profile of profiles ?? []) {
    if (orgMap.has(profile.user_id)) continue;
    orgMap.set(profile.user_id, {
      id: profile.user_id,
      name: profile.display_name || "Organizer",
      email: "",
      phone: profile.recovery_phone || profile.phone || "-",
      totalGross: 0,
      totalFees: 0,
      totalNet: 0,
      totalTicketsSold: 0,
      totalEvents: 0,
      pendingPayout: 0,
      joinedAt: profile.created_at,
      approvalStatus: profile.approval_status,
    });
  }

  for (const event of events ?? []) {
    const organizerId = event.organizer_id;
    if (!organizerId) continue;

    if (!orgMap.has(organizerId)) {
      orgMap.set(organizerId, {
        id: organizerId,
        name: event.organizer_name || "Organizer",
        email: "",
        phone: "-",
        totalGross: 0,
        totalFees: 0,
        totalNet: 0,
        totalTicketsSold: 0,
        totalEvents: 0,
        pendingPayout: 0,
        joinedAt: event.created_at,
        approvalStatus:
          profiles?.find((p) => p.user_id === organizerId)?.approval_status || "pending",
      });
    }

    const org = orgMap.get(organizerId)!;
    org.totalEvents += 1;
    if (new Date(event.created_at) < new Date(org.joinedAt)) {
      org.joinedAt = event.created_at;
    }
  }

  // Calculate gross, fees, net from orders.
  for (const order of orders ?? []) {
    if (!isPaidStatus(order.status)) continue;
    const event = events?.find((e) => e.id === order.event_id);
    if (!event || !event.organizer_id) continue;

    const org = orgMap.get(event.organizer_id);
    if (org) {
      org.totalGross += order.total;
      org.totalFees += order.fees;
        org.totalNet += order.subtotal - (order.fee_responsibility === "organizer" ? order.fees : 0);
    }
  }

  // Get tickets count.
  const { data: tickets, error: ticketsError } = await supabase
    .from("tickets")
    .select("id, tier_id, ticket_tiers(event_id)");
  if (ticketsError) throw new Error(ticketsError.message);

  const typedTickets = tickets as unknown as Array<{
    id: string;
    tier_id: string;
    ticket_tiers: { event_id: string } | null;
  }> | null;

  for (const ticket of typedTickets ?? []) {
    const eventId = ticket.ticket_tiers?.event_id;
    if (!eventId) continue;
    const event = events?.find((e) => e.id === eventId);
    if (!event || !event.organizer_id) continue;

    const org = orgMap.get(event.organizer_id);
    if (org) {
      org.totalTicketsSold += 1;
    }
  }

    const contacts = await getUserContacts(supabase, Array.from(orgMap.keys()));
    for (const org of orgMap.values()) {
      const contact = contacts.get(org.id);
      org.email = contact?.email || "-";
      if (org.phone === "-" && contact?.phone) org.phone = contact.phone;
    }

    // Pending payout = net earned minus payouts already requested (not rejected).
    const { data: payoutRows } = await supabase.from("payout_requests").select("organizer_id, amount, status");
    for (const org of orgMap.values()) {
      const requested = (payoutRows ?? [])
        .filter((p) => p.organizer_id === org.id && p.status !== "rejected")
        .reduce((sum, p) => sum + p.amount, 0);
      org.pendingPayout = Math.max(0, org.totalNet - requested);
    }

    return Array.from(orgMap.values());
  });

export const getAdminOrders = createServerFn({ method: "POST" })
  .validator(adminRequestSchema)
  .handler(async ({ data: request }): Promise<PlatformOrder[]> => {
  const supabase = await requireAdmin(request.accessToken);

  const { data, error } = await supabase
    .from("orders")
    .select(`
      id,
      status,
      contact_name,
      contact_phone,
      payment_method,
      total,
      fees,
      subtotal,
      fee_responsibility,
      created_at,
      events (
        title,
        organizer_name
      ),
      order_items (
        quantity,
        unit_price,
        ticket_tiers (
          name
        )
      )
    `)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const orderItems = row.order_items as unknown as Array<{
      quantity: number;
      unit_price: number;
      ticket_tiers: { name: string } | null;
    }> | null;
    const firstItem = orderItems?.[0];
    const tierName = firstItem?.ticket_tiers?.name ?? "Regular";
    const qty = firstItem?.quantity ?? 1;
    const unitPrice = firstItem?.unit_price ?? row.subtotal;

    const event = row.events as unknown as { title: string; organizer_name: string } | null;

    return {
      id: row.id,
      eventTitle: event?.title ?? "Unknown Event",
      organizerName: event?.organizer_name ?? "Unknown Organizer",
      buyerName: row.contact_name,
      buyerPhone: row.contact_phone,
      ticketTier: tierName,
      qty,
      unitPrice,
      totalGross: row.total,
      platformFee: row.fees,
      organizerNet: row.subtotal - (row.fee_responsibility === "organizer" ? row.fees : 0),
      paymentMethod: row.payment_method,
      status: isPaidStatus(row.status)
        ? "confirmed"
        : row.status === "payment_rejected"
          ? "rejected"
          : ["payment_submitted", "pending", "pending_payment"].includes(row.status)
            ? "pending"
            : "cancelled",
      purchasedAt: row.created_at,
    };
    });
  });

export function computeAdminStats(payouts: Payout[], orders: PlatformOrder[]): AdminStats {
  const confirmedOrders = orders.filter((o) => o.status === "confirmed");
  const totalGrossRevenue = confirmedOrders.reduce((s, o) => s + o.totalGross, 0);
  const totalPlatformEarnings = confirmedOrders.reduce((s, o) => s + o.platformFee, 0);
  const totalOrganizerPayouts = confirmedOrders.reduce((s, o) => s + o.organizerNet, 0);
  const pendingPayoutsAmount = payouts
    .filter((p) => p.status === "pending")
    .reduce((s, p) => s + p.netAmount, 0);

  const organizersSet = new Set(orders.map((o) => o.organizerName));
  const eventsSet = new Set(orders.map((o) => o.eventTitle));

  return {
    totalGrossRevenue,
    totalPlatformEarnings,
    totalOrganizerPayouts,
    pendingPayoutsAmount,
    totalTicketsSold: confirmedOrders.reduce((s, o) => s + o.qty, 0),
    totalOrganizers: organizersSet.size,
    totalEvents: eventsSet.size,
    totalOrders: orders.length,
  };
}

export const updateOrganizerStatus = createServerFn({ method: "POST" })
  .validator(adminRequestSchema.extend({ organizerId: z.string().min(1), status: z.enum(["pending", "approved", "rejected"]) }))
  .handler(async ({ data: request }) => {
    const supabase = await requireAdmin(request.accessToken);
    const { error } = await supabase
      .from("organizer_profiles")
      .update({ approval_status: request.status })
      .eq("user_id", request.organizerId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getPlatformSettings = createServerFn({ method: "POST" })
  .validator(adminRequestSchema)
  .handler(async ({ data: request }): Promise<PlatformSettings> => {
    await requireAdmin(request.accessToken);
    return fetchPlatformSettings();
  });

export const updatePlatformSettings = createServerFn({ method: "POST" })
  .validator(adminRequestSchema.extend({
    settings: z.object({
      maintenanceMode: z.boolean(),
      refundPolicy: z.string(),
      slaHours: z.number().int().min(1).max(720),
      smsTemplate: z.string().max(300)
    })
  }))
  .handler(async ({ data: request }) => {
    const supabase = await requireAdmin(request.accessToken);
    const { error } = await supabase
      .from("platform_settings")
      .upsert(
        {
          id: 1,
          maintenance_mode: request.settings.maintenanceMode,
          refund_policy: request.settings.refundPolicy,
          sla_hours: request.settings.slaHours,
          sms_template: request.settings.smsTemplate,
        },
        { onConflict: "id" },
      );

    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ─── Payment Verification (Manual Mobile Money) ──────────────────────────────

export const getAdminPaymentVerifications = createServerFn({ method: "POST" })
  .validator(
    adminRequestSchema.extend({
      status: z.string().optional(),
      provider: z.string().optional(),
      search: z.string().optional(),
    }),
  )
  .handler(async ({ data: request }): Promise<ManualVerificationItem[]> => {
    const supabase = await requireAdmin(request.accessToken);

    let query = supabase
      .from("orders")
      .select(`
        id,
        event_id,
        status,
        contact_name,
        contact_phone,
        payment_method,
        payment_provider,
        transaction_id,
        merchant_code,
        subtotal,
        fees,
        total,
        rejection_reason,
        created_at,
        verified_at,
        verified_by,
        sms_sent_at,
        sms_error,
        sms_delivery_status,
        ticket_generation_status,
        ticket_generation_error,
        event:events (
          id,
          title,
          date,
          venue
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
      .order("created_at", { ascending: false });

    // Status filter
    if (request.status && request.status !== "all") {
      if (request.status === "pending") {
        query = query.in("status", ["payment_submitted", "pending", "pending_payment"]);
      } else if (request.status === "approved") {
        query = query.in("status", ["paid", "payment_approved"]);
      } else if (request.status === "rejected") {
        query = query.eq("status", "payment_rejected");
      } else {
        query = query.eq("status", request.status as ManualPaymentStatus);
      }
    }

    // Provider filter
    if (request.provider && request.provider !== "all") {
      if (request.provider === "mtn") {
        query = query.ilike("payment_method", "%MTN%");
      } else if (request.provider === "airtel") {
        query = query.ilike("payment_method", "%Airtel%");
      }
    }

    const { data: orders, error } = await query;
    if (error) {
      console.error("getAdminPaymentVerifications error:", error);
      throw new Error(error.message);
    }

    // Check duplicates across all statuses, so a pending payment is also
    // flagged when that transaction was already approved or rejected before.
    const { data: transactionRows, error: transactionError } = await supabase
      .from("orders")
      .select("id, transaction_id")
      .not("transaction_id", "is", null);
    if (transactionError) throw new Error(transactionError.message);

    const orderIds = (orders ?? []).map((order) => order.id);
    const ticketNumbersByOrder = new Map<string, string[]>();
    if (orderIds.length) {
      const { data: issued, error: issuedError } = await supabase.from("tickets")
        .select("order_id,id,qr_token").in("order_id", orderIds).order("created_at", { ascending: true });
      if (issuedError) throw new Error(issuedError.message);
      for (const ticket of issued ?? []) {
        const list = ticketNumbersByOrder.get(ticket.order_id) ?? [];
        list.push(formatTicketNumber(ticket.id, ticket.qr_token));
        ticketNumbersByOrder.set(ticket.order_id, list);
      }
    }

    // Duplicate detection map for transaction IDs
    const txCountMap = new Map<string, string[]>();
    for (const ord of transactionRows ?? []) {
      const tx = ord.transaction_id?.trim()?.toLowerCase();
      if (tx) {
        const existing = txCountMap.get(tx) || [];
        existing.push(ord.id);
        txCountMap.set(tx, existing);
      }
    }

    const results: ManualVerificationItem[] = [];
    const searchLower = request.search?.trim()?.toLowerCase();

    for (const ord of orders ?? []) {
      const event = Array.isArray(ord.event) ? ord.event[0] : ord.event;
      const firstItem = ord.order_items?.[0];
      const tier = firstItem ? (Array.isArray(firstItem.tier) ? firstItem.tier[0] : firstItem.tier) : null;
        const totalQty = ord.order_items?.reduce((sum, item) => sum + (item.quantity || 0), 0) || 1;

      const tx = ord.transaction_id?.trim()?.toLowerCase();
      const duplicateList = tx ? txCountMap.get(tx) || [] : [];
      const isDuplicate = duplicateList.length > 1;

      // Filter by search string if provided
      if (searchLower) {
        const matches =
          ord.id.toLowerCase().includes(searchLower) ||
          (ord.transaction_id && ord.transaction_id.toLowerCase().includes(searchLower)) ||
          (ord.contact_name && ord.contact_name.toLowerCase().includes(searchLower)) ||
          (ord.contact_phone && ord.contact_phone.toLowerCase().includes(searchLower)) ||
          (event?.title && event.title.toLowerCase().includes(searchLower));

        if (!matches) continue;
      }

      results.push({
        id: ord.id,
        eventId: ord.event_id,
        eventTitle: event?.title ?? "Unknown Event",
        eventDate: event?.date ?? "",
        eventVenue: event?.venue ?? "",
        buyerName: ord.contact_name,
        buyerPhone: ord.contact_phone,
        ticketTier: tier?.name ?? "General",
        qty: totalQty,
        ticketNumbers: ticketNumbersByOrder.get(ord.id) ?? [],
        unitPrice: firstItem?.unit_price ?? 0,
        total: ord.total,
        subtotal: ord.subtotal,
        fees: ord.fees,
        paymentMethod: ord.payment_method,
        paymentProvider: ord.payment_provider || "manual_momo",
        transactionId: ord.transaction_id || "",
        merchantCode: ord.merchant_code || "",
        status: ord.status,
        rejectionReason: ord.rejection_reason || null,
        createdAt: ord.created_at,
        verifiedAt: ord.verified_at || null,
        verifiedBy: ord.verified_by || null,
        smsSentAt: ord.sms_sent_at || null,
        smsError: ord.sms_error || null,
        smsDeliveryStatus: ord.sms_delivery_status || "pending",
        ticketGenerationStatus: ord.ticket_generation_status || "pending",
        ticketGenerationError: ord.ticket_generation_error || null,
        isDuplicateTx: isDuplicate,
        duplicateOrderIds: duplicateList.filter((id) => id !== ord.id),
      });
    }

    return results;
  });

export const approveAdminPayment = createServerFn({ method: "POST" })
  .validator(
    adminRequestSchema.extend({
      orderId: z.string().min(1),
    }),
  )
  .handler(async ({ data: request }) => {
    const { supabase, user } = await requireAdminUser(request.accessToken);

    // Call approve_order_and_mint_tickets RPC
    const { data: rows, error: rpcErr } = await supabase.rpc("approve_order_and_mint_tickets", {
      p_order_id: request.orderId,
      p_admin_id: user.id,
    });

    if (rpcErr) {
      console.error("approve_order_and_mint_tickets error:", rpcErr);
      throw new Error(rpcErr.message);
    }

    const row = rows?.[0];
    if (!row) throw new Error("Could not approve order.");

    // Send the download link by SMS. On a repeat approval, only send if no
    // SMS has been accepted yet (so double clicks don't spam the buyer).
    let smsStatus: { sent: boolean; message: string; deliveryStatus: string };
    const { data: prior } = await supabase.from("orders").select("sms_sent_at").eq("id", request.orderId).maybeSingle();
    if (row.already_approved && prior?.sms_sent_at) {
      smsStatus = { sent: true, message: "Ticket link was already sent by SMS.", deliveryStatus: "accepted" };
    } else {
      smsStatus = await sendTicketLinkSms(request.orderId, user.id);
    }

    return {
      success: true,
      orderId: request.orderId,
      alreadyApproved: row.already_approved,
      ticketsCount: row.qr_tokens?.length ?? 0,
      smsStatus,
    };
  });

export const rejectAdminPayment = createServerFn({ method: "POST" })
  .validator(
    adminRequestSchema.extend({
      orderId: z.string().min(1),
      reason: z.string().min(1),
      notifyCustomer: z.boolean().default(true),
    }),
  )
  .handler(async ({ data: request }) => {
    const { supabase, user } = await requireAdminUser(request.accessToken);

    // Call reject_order_and_release_inventory RPC
    const { error: rpcErr } = await supabase.rpc("reject_order_and_release_inventory", {
      p_order_id: request.orderId,
      p_admin_id: user.id,
      p_rejection_reason: request.reason,
    });

    if (rpcErr) {
      console.error("reject_order_and_release_inventory error:", rpcErr);
      throw new Error(rpcErr.message);
    }

    if (request.notifyCustomer) {
      // Fetch order details for notification
      const { data: ord } = await supabase
        .from("orders")
        .select(`
          id,
          contact_name,
          contact_phone,
          event:events ( title )
        `)
        .eq("id", request.orderId)
        .single();

      if (ord) {
        const eventTitle = (Array.isArray(ord.event) ? ord.event[0]?.title : ord.event?.title) || "Buzzket Event";

        // Send rejection SMS via Twilio
        if (ord.contact_phone) {
          try {
            await sendTwilioSms({
              to: ord.contact_phone,
              message: buildRejectionSms(eventTitle, request.reason, request.orderId),
            });
          } catch (e) {
            console.error("Rejection SMS failed:", e);
          }
        }

      }
    }

    return { success: true, orderId: request.orderId };
  });

export const resendAdminTicketNotifications = createServerFn({ method: "POST" })
  .validator(
    adminRequestSchema.extend({
      orderId: z.string().min(1),
    }),
  )
  .handler(async ({ data: request }) => {
    const { user } = await requireAdminUser(request.accessToken);
    const sms = await sendTicketLinkSms(request.orderId, user.id);
    return { success: sms.sent, sms };
  });
