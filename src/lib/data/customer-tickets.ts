import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";

import { getSupabaseAdmin } from "../supabase/server";
import type { IssuedTicket } from "./tickets";

export const getMyTickets = createServerFn({ method: "POST" })
  .validator(z.object({ accessToken: z.string().min(1) }))
  .handler(async ({ data }): Promise<IssuedTicket[]> => {
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new Error("Supabase is not configured.");

    const { data: userData, error: userError } = await supabase.auth.getUser(data.accessToken);
    if (userError || !userData.user) throw new Error("Session is invalid.");
    if (!userData.user.phone || !userData.user.phone_confirmed_at) {
      throw new Error("Sign in with your verified customer phone number to access tickets.");
    }

    // Guest checkouts are linked by the phone number used at checkout, so a
    // buyer who signs in with that (SMS-verified) number sees those tickets too.
    const verifiedPhone = userData.user.phone.startsWith("+") ? userData.user.phone : `+${userData.user.phone}`;
    const { data: orders, error: ordersError } = await supabase
      .from("orders")
      .select("id")
      .or(`user_id.eq.${userData.user.id},contact_phone.eq.${verifiedPhone}`)
      .in("status", ["paid", "payment_approved"]);
    if (ordersError) throw new Error(ordersError.message);
    const orderIds = (orders ?? []).map((order) => order.id);
    if (orderIds.length === 0) return [];

    const { data: rows, error } = await supabase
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
          contact_email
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
      .in("order_id", orderIds)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    return ((rows ?? []) as unknown as Array<{
      id: string;
      qr_token: string;
      holder_name: string;
      status: string;
      order_id: string;
      order: { id: string; total: number; contact_email: string } | null;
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
    }>).map((row) => {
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
        contactPhone: "",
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
  });

export const myTicketsQueryOptions = (accessToken: string) =>
  queryOptions({
    queryKey: ["my-tickets", accessToken],
    queryFn: () => getMyTickets({ data: { accessToken } }),
  });
