import { createHash, randomBytes } from "node:crypto";
import { getSupabaseAdmin } from "./supabase/server";
import { formatTicketNumber } from "./format";
import { generateTicketPdfBytes, sanitizeTicketFilename } from "./ticket-pdf";
import { getIssuedTicketsForOrder, type IssuedTicket } from "./data/tickets";
import { fetchPlatformSettings } from "./data/platform";
import { buildTicketLinkSms, sendTwilioSms } from "./sms/twilio";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function applicationOrigin() {
  const value = process.env.APP_BASE_URL || process.env.VITE_APP_URL || process.env.VITE_SITE_URL;
  if (!value) throw new Error("APP_BASE_URL must be configured for ticket download links.");
  return new URL(value).origin;
}

export async function ensureOrderTicketPdf(orderId: string, tickets?: IssuedTicket[]) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Ticket storage is not configured.");
  const { data: order, error } = await supabase.from("orders")
    .select("id,status,pdf_storage_path,ticket_generation_status")
    .eq("id", orderId).single();
  if (error || !order) throw new Error(error?.message || "Order not found.");
  if (!['paid','payment_approved'].includes(order.status)) throw new Error("Tickets are available only after payment approval.");
  if (order.pdf_storage_path) {
    const { data: storedFile } = await supabase.storage.from("ticket-pdfs").download(order.pdf_storage_path);
    if (storedFile) return order.pdf_storage_path;
  }
  const issued = tickets ?? await getIssuedTicketsForOrder(orderId);
  if (!issued.length) throw new Error("No tickets have been generated for this order.");
  try {
    const bytes = await generateTicketPdfBytes(issued, applicationOrigin());
    const path = `${orderId}/tickets.pdf`;
    const { error: uploadError } = await supabase.storage.from("ticket-pdfs").upload(path, bytes, {
      contentType: "application/pdf", upsert: true,
    });
    if (uploadError) throw new Error(uploadError.message);
    const { error: updateError } = await supabase.from("orders").update({
      pdf_storage_path: path, ticket_generation_status: "generated", ticket_generation_error: null,
    }).eq("id", orderId).in("status", ["paid", "payment_approved"]);
    if (updateError) throw new Error(updateError.message);
    return path;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ticket PDF generation failed.";
    await supabase.from("orders").update({ ticket_generation_status: "failed", ticket_generation_error: message }).eq("id", orderId);
    throw error;
  }
}

/** Creates a fresh, unguessable 60-day download link for an approved order. */
export async function createTicketDownloadUrl(orderId: string, ticket: IssuedTicket) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Ticket download service is not configured.");
  const raw = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("ticket_download_tokens").insert({
    order_id: orderId, token_hash: hashToken(raw), expires_at: expiresAt,
  });
  if (error) throw new Error(error.message);
  return {
    url: `${applicationOrigin()}/api/tickets/download/${raw}`,
    ticketNumber: formatTicketNumber(ticket.id, ticket.qrToken),
  };
}

export async function downloadTicketPdfByToken(token: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const { data: row } = await supabase.from("ticket_download_tokens")
    .select("order_id,expires_at,revoked_at").eq("token_hash", hashToken(token)).maybeSingle();
  if (!row || row.revoked_at || (row.expires_at && new Date(row.expires_at) <= new Date())) return null;
  const { data: order } = await supabase.from("orders").select("status,pdf_storage_path")
    .eq("id", row.order_id).maybeSingle();
  if (!order || !['paid','payment_approved'].includes(order.status) || !order.pdf_storage_path) return null;
  const { data: tickets } = await supabase.from("tickets").select("id").eq("order_id", row.order_id).in("status", ["valid", "used"]).limit(1);
  if (!tickets?.length) return null;
  const { data: file, error } = await supabase.storage.from("ticket-pdfs").download(order.pdf_storage_path);
  if (error || !file) return null;
  return { bytes: new Uint8Array(await file.arrayBuffer()), filename: sanitizeTicketFilename("Buzzket-Tickets", row.order_id.slice(0, 8)) };
}

export type SmsDeliveryResult = {
  sent: boolean;
  message: string;
  deliveryStatus: "accepted" | "queued" | "sent" | "delivered" | "failed";
};

/**
 * Generates (or reuses) the order PDF, mints a fresh download link and sends it
 * to the buyer's phone by SMS. Records the outcome on the order and audit log.
 */
export async function sendTicketLinkSms(orderId: string, adminId?: string | null): Promise<SmsDeliveryResult> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Ticket delivery is not configured.");
  const { data: order, error } = await supabase.from("orders")
    .select("id,status,contact_phone").eq("id", orderId).single();
  if (error || !order) throw new Error(error?.message || "Order not found.");
  if (!["paid", "payment_approved"].includes(order.status)) {
    throw new Error("Tickets can only be sent after the payment is approved.");
  }

  let result: SmsDeliveryResult;
  try {
    if (!order.contact_phone) throw new Error("This order has no phone number.");
    const tickets = await getIssuedTicketsForOrder(orderId);
    if (!tickets.length) throw new Error("No tickets have been issued for this order.");
    await ensureOrderTicketPdf(orderId, tickets);
    const { url } = await createTicketDownloadUrl(orderId, tickets[0]);
    const settings = await fetchPlatformSettings();
    const body = buildTicketLinkSms({
      template: settings.smsTemplate,
      eventTitle: tickets[0].event.title,
      holderName: tickets[0].holder,
      tierName: tickets[0].tier,
      quantity: tickets.length,
      orderId,
      url,
    });
    const sms = await sendTwilioSms({ to: order.contact_phone, message: body });
    result = sms.sent
      ? { sent: true, message: "Ticket link sent by SMS.", deliveryStatus: (sms.providerStatus as SmsDeliveryResult["deliveryStatus"]) || "accepted" }
      : { sent: false, message: sms.error || "SMS could not be sent.", deliveryStatus: "failed" };
  } catch (e) {
    result = { sent: false, message: e instanceof Error ? e.message : "SMS could not be sent.", deliveryStatus: "failed" };
  }

  const allowed = ["accepted", "queued", "sent", "delivered", "failed"] as const;
  const status = (allowed as readonly string[]).includes(result.deliveryStatus) ? result.deliveryStatus : "accepted";
  await supabase.from("orders").update({
    sms_sent_at: result.sent ? new Date().toISOString() : null,
    sms_error: result.sent ? null : result.message,
    sms_delivery_status: status,
  }).eq("id", orderId);
  await supabase.from("payment_audit_logs").insert({
    order_id: orderId,
    admin_id: adminId ?? null,
    action: result.sent ? "sms_ticket_sent" : "sms_ticket_failed",
    metadata: { message: result.message },
  });
  return result;
}
