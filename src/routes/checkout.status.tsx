import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, CheckCircle2, Clock, Copy, Download, Loader2, MessageCircle, MessageSquareText, RefreshCw, XCircle } from "lucide-react";

import { getManualOrderStatus, type IssuedTicket } from "@/lib/data/tickets";
import { downloadAllTicketsPdf } from "@/lib/ticket-pdf";
import { formatUGX } from "@/lib/format";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP_URL } from "@/lib/support";
import { Navbar } from "@/components/navbar";
import { Button } from "@/components/ui/button";
import { Ticket } from "@/components/ticket";

export const Route = createFileRoute("/checkout/status")({
  validateSearch: (search: Record<string, unknown>) => ({
    orderId: String(search.orderId || ""),
    statusToken: String(search.statusToken || ""),
  }),
  head: () => ({ meta: [{ title: "Your order — Buzzket" }, { name: "robots", content: "noindex" }] }),
  component: CheckoutStatus,
});

type Order = Awaited<ReturnType<typeof getManualOrderStatus>>["order"];

function CheckoutStatus() {
  const { orderId, statusToken } = Route.useSearch();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [tickets, setTickets] = useState<IssuedTicket[] | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!orderId || !statusToken) {
      setError("This link is missing its order details. Open the link from your checkout again.");
      setLoading(false);
      return;
    }
    if (!silent) setRefreshing(true);
    try {
      const res = await getManualOrderStatus({ data: { orderId, statusToken } });
      setOrder(res.order);
      setTickets(res.isPaid && res.tickets?.length ? res.tickets : null);
      setError(null);
    } catch {
      if (!silent) setError("We couldn't find this order. Check the link, or contact support with your transaction ID.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId, statusToken]);

  useEffect(() => { void load(); }, [load]);

  // Check for approval every 15 seconds while the payment is being verified.
  const pending = order?.status === "payment_submitted" || order?.status === "pending" || order?.status === "pending_payment";
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void load(true), 15000);
    return () => clearInterval(timer);
  }, [pending, load]);

  const rejected = order?.status === "payment_rejected";
  const qty = order?.order_items?.reduce((sum, item) => sum + (item.quantity || 0), 0) || 1;

  return (
    <div className="min-h-screen bg-lilac/60">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 md:py-16">
        {loading && (
          <div className="flex flex-col items-center gap-3 py-20 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            Loading your order…
          </div>
        )}

        {!loading && error && (
          <StatusCard icon={<AlertCircle className="h-8 w-8" />} tone="destructive" title="Order not found">
            <p className="text-muted-foreground">{error}</p>
            <SupportLine />
            <Button asChild variant="outline" className="mt-6 rounded-full"><Link to="/">Back to Buzzket</Link></Button>
          </StatusCard>
        )}

        {!loading && !error && order && pending && (
          <StatusCard icon={<Clock className="h-8 w-8" />} tone="amber" title="We're confirming your payment">
            <p className="text-muted-foreground">
              Thanks, {order.contact_name}. We’re matching your transaction with our Mobile Money statement. This usually takes under 15 minutes.
            </p>

            <div className="mt-6 rounded-2xl border bg-background p-5 text-left">
              <dl className="grid gap-4 sm:grid-cols-2">
                <Detail label="Event" value={order.event?.title ?? "Buzzket event"} />
                <Detail label="Tickets" value={`${order.order_items?.[0]?.tier?.name ?? "General"} × ${qty}`} />
                <Detail label="Amount" value={formatUGX(order.total)} />
                <Detail label="Paid with" value={order.payment_method} />
                <div className="sm:col-span-2">
                  <dt className="text-sm text-muted-foreground">Transaction ID</dt>
                  <dd className="mt-0.5 flex items-center gap-2 font-mono font-semibold">
                    {order.transaction_id || "—"}
                    {order.transaction_id && (
                      <button
                        type="button"
                        aria-label="Copy transaction ID"
                        onClick={() => { void navigator.clipboard?.writeText(order.transaction_id ?? ""); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                      </button>
                    )}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-5 flex items-start gap-3 rounded-2xl bg-primary/8 p-4 text-left text-sm">
              <MessageSquareText className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <p>
                When it’s approved, we’ll text a download link for your ticket to <strong>{order.contact_phone}</strong>.
                You can also keep this page open: your tickets will appear here.
              </p>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Button onClick={() => void load()} disabled={refreshing} variant="outline" className="rounded-full">
                <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? "animate-spin" : ""}`} /> {refreshing ? "Checking…" : "Check again"}
              </Button>
              <Button asChild className="rounded-full"><Link to="/">Back to Buzzket</Link></Button>
            </div>
            <SupportLine />
          </StatusCard>
        )}

        {!loading && !error && order && rejected && (
          <StatusCard icon={<XCircle className="h-8 w-8" />} tone="destructive" title="We couldn't confirm this payment">
            <div className="mt-2 rounded-2xl border border-destructive/25 bg-destructive/5 p-5 text-left">
              <div className="text-sm text-muted-foreground">Reason</div>
              <p className="mt-1 font-medium">{order.rejection_reason || "The transaction ID didn't match a payment we received."}</p>
              {order.transaction_id && <p className="mt-3 text-sm text-muted-foreground">Transaction ID: <span className="font-mono">{order.transaction_id}</span></p>}
            </div>
            <p className="mt-5 text-muted-foreground">If money left your account, WhatsApp us a screenshot of your Mobile Money receipt and we’ll sort it out.</p>
            <SupportLine />
            <Button asChild variant="outline" className="mt-6 rounded-full"><Link to="/">Back to Buzzket</Link></Button>
          </StatusCard>
        )}

        {!loading && !error && tickets && (
          <div className="space-y-8">
            <StatusCard icon={<CheckCircle2 className="h-8 w-8" />} tone="primary" title="You're in!">
              <p className="text-muted-foreground">
                Your {tickets.length} ticket{tickets.length === 1 ? " is" : "s are"} confirmed. We’ve also texted a download link to {order?.contact_phone}.
                Save the PDF or take a screenshot so you can enter even without signal.
              </p>
              <Button
                onClick={async () => { setDownloading(true); try { await downloadAllTicketsPdf(tickets); } finally { setDownloading(false); } }}
                disabled={downloading}
                size="lg"
                className="mt-6 rounded-full bg-cta px-7 font-semibold text-cta-foreground hover:bg-cta/90"
              >
                {downloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Download {tickets.length === 1 ? "ticket" : `all ${tickets.length} tickets`} (PDF)
              </Button>
            </StatusCard>

            <div className="space-y-6">
              {tickets.map((ticket) => (
                <Ticket
                  key={ticket.id}
                  eventTitle={ticket.event.title}
                  category={ticket.event.category}
                  date={ticket.event.date}
                  venue={ticket.event.venue}
                  city={ticket.event.city}
                  image={ticket.event.image}
                  tier={ticket.tier}
                  holder={ticket.holder}
                  price={ticket.price}
                  qrToken={ticket.qrToken}
                  issuedTicket={ticket}
                />
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

const TONES = {
  primary: "bg-primary/10 text-primary",
  amber: "bg-amber-500/15 text-amber-600",
  destructive: "bg-destructive/10 text-destructive",
} as const;

function StatusCard({ icon, tone, title, children }: { icon: React.ReactNode; tone: keyof typeof TONES; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border bg-card p-6 text-center sm:p-10">
      <div className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${TONES[tone]}`}>{icon}</div>
      <h1 className="mt-5 font-display text-3xl font-bold sm:text-4xl">{title}</h1>
      <div className="mx-auto mt-3 max-w-xl">{children}</div>
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-semibold">{value}</dd>
    </div>
  );
}

function SupportLine() {
  return (
    <p className="mt-6 text-sm text-muted-foreground">
      Need help? <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-foreground underline"><MessageCircle className="h-3.5 w-3.5" />WhatsApp {SUPPORT_PHONE_DISPLAY}</a>
    </p>
  );
}
