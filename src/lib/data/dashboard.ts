import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";

import { COMMISSION_FLAT_UGX, COMMISSION_PERCENT } from "../fees";
import { getSupabaseAdmin } from "../supabase/server";

export type DashboardStats = {
  totalSales: number;
  ticketsSold: number;
  totalEvents: number;
  attendees: number;
  platformCommission: number;
  organizerPayout: number;
};

const withDerived = (
  base: Pick<DashboardStats, "totalSales" | "ticketsSold" | "totalEvents" | "attendees">,
): DashboardStats => {
  const platformCommission =
    Math.round(base.totalSales * COMMISSION_PERCENT) + base.ticketsSold * COMMISSION_FLAT_UGX;
  return {
    ...base,
    platformCommission,
    organizerPayout: base.totalSales - platformCommission,
  };
};

export const fetchDashboardStats = createServerFn({ method: "POST" })
  .validator(z.object({ accessToken: z.string().min(1), organizerId: z.string().uuid().optional() }))
  .handler(async ({ data: request }): Promise<DashboardStats> => {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      throw new Error("Dashboard stats require Supabase server credentials.");
    }

    // Authorise here: the RPC runs as service_role, so it trusts this value.
    const { data: authData, error: authError } = await supabase.auth.getUser(request.accessToken);
    if (authError || !authData.user) throw new Error("Session is invalid.");
    const { data: roles, error: rolesError } = await supabase
      .from("user_roles").select("role").eq("user_id", authData.user.id);
    if (rolesError) throw new Error("Could not verify dashboard permissions.");
    const isAdmin = (roles ?? []).some((r) => r.role === "admin");
    const isOrganizer = (roles ?? []).some((r) => r.role === "organizer");
    if (!isAdmin && !isOrganizer) throw new Error("Not authorised to view dashboard stats.");
    // Admins may pick any organiser (or none = platform-wide); organisers only see themselves.
    const organizerId = isAdmin ? (request.organizerId ?? null) : authData.user.id;

    const { data, error } = await supabase.rpc("dashboard_stats", {
      p_organizer_id: organizerId,
    });
    if (error) throw new Error(error.message);
    const stats = data?.[0];
    if (!stats) throw new Error("Could not fetch dashboard stats");

    return withDerived({
      totalSales: stats.total_sales,
      ticketsSold: stats.tickets_sold,
      totalEvents: stats.total_events,
      attendees: stats.attendees,
    });
  });

export const dashboardStatsQueryOptions = (accessToken: string, organizerId?: string) =>
  queryOptions({
    queryKey: ["dashboard-stats", { organizerId, hasToken: Boolean(accessToken) }],
    queryFn: () => fetchDashboardStats({ data: { accessToken, organizerId } }),
    enabled: Boolean(accessToken),
  });
