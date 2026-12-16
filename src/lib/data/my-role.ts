import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getSupabaseAdmin } from "../supabase/server";

export type MyRole = "buyer" | "organizer" | "admin";

/**
 * Resolves the signed-in user's role from the trusted user_roles table (the
 * same source every server check uses). Anyone who has started organiser
 * registration counts as an organiser here so they can see their approval
 * status; publishing and scanning are still blocked server-side until approval.
 */
export const getMyRole = createServerFn({ method: "POST" })
  .validator(z.object({ accessToken: z.string().min(1) }))
  .handler(async ({ data }): Promise<{ role: MyRole }> => {
    const supabase = getSupabaseAdmin();
    if (!supabase) return { role: "buyer" };
    const { data: auth, error } = await supabase.auth.getUser(data.accessToken);
    if (error || !auth.user) return { role: "buyer" };
    const userId = auth.user.id;

    const [{ data: roles }, { data: profile }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase.from("organizer_profiles").select("user_id").eq("user_id", userId).maybeSingle(),
    ]);
    const list = (roles ?? []).map((r) => r.role);
    if (list.includes("admin")) return { role: "admin" };
    if (list.includes("organizer") || profile) return { role: "organizer" };
    return { role: "buyer" };
  });
