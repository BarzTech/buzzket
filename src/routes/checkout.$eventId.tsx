import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Clock, Copy, Loader2, MessageSquareText, Smartphone } from "lucide-react";

import { formatDate, formatUGX } from "@/lib/format";
import { eventQueryOptions, type Event } from "@/lib/data/events";
import { getManualMomoPaymentInfo, reserveTickets, submitManualMomoOrder, validatePromoCode } from "@/lib/data/tickets";
import { normalizePhoneNumber } from "@/lib/payments/phone";
import { CHECKOUT_STEPS } from "@/lib/payments/checkout-flow";
import type { MobileMoneyNetwork } from "@/lib/payments/types";
import { publicPlatformSettingsQueryOptions } from "@/lib/data/platform";
import { calcOrder } from "@/lib/fees";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP_URL } from "@/lib/support";
import { Navbar } from "@/components/navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/checkout/$eventId")({
  validateSearch: (search: Record<string, unknown>) => ({
    tierId: String(search.tierId || ""),
    qty: String(search.qty || "1"),
  }),
  head: () => ({ meta: [{ title: "Checkout — Buzzket" }] }),
  loader: ({ context, params }) => context.queryClient.fetchQuery(eventQueryOptions(params.eventId)),
  component: Checkout,
});

type PaymentInfo = Awaited<ReturnType<typeof getManualMomoPaymentInfo>>;

const NETWORKS: Record<MobileMoneyNetwork, { label: string; color: string }> = {
  mtn: { label: "MTN MoMo", color: "#FFCC00" },
  airtel: { label: "Airtel Money", color: "#ED1B24" },
};

function Checkout() {
  const { eventId } = Route.useParams();
  const search = Route.useSearch();
  const loaderEvent = Route.useLoaderData();
  const { data: event = loaderEvent } = useQuery(eventQueryOptions(eventId));
  const { data: platformSettings } = useQuery(publicPlatformSettingsQueryOptions());
  const navigate = useNavigate();
  const qty = Math.min(20, Math.max(1, Math.floor(Number(search.qty || "1")) || 1));

  const tier = event?.tiers?.find((t: Event["tiers"][number]) => t.id === search.tierId) ?? event?.tiers?.[0] ?? null;
  const unitPrice = tier?.price ?? event?.priceFrom ?? 0;

  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [detailsError, setDetailsError] = useState<string | null>(null);

  // Reservation (10-minute hold created server-side under a row lock).
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [reserveError, setReserveError] = useState<string | null>(null);

  const [promoInput, setPromoInput] = useState("");
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ type: "percent" | "flat"; value: number; code: string } | null>(null);
  const [applyingPromo, setApplyingPromo] = useState(false);

  const [network, setNetwork] = useState<MobileMoneyNetwork>("mtn");
  const [paymentInfo, setPaymentInfo] = useState<PaymentInfo | null>(null);
  const [loadingPayment, setLoadingPayment] = useState(false);
  const [transactionId, setTransactionId] = useState("");
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const statusTokenRef = useRef<string | null>(null);

  const discountedUnitPrice = Math.round(
    promo
      ? promo.type === "percent"
        ? Math.max(0, unitPrice * (1 - promo.value / 100))
        : Math.max(0, unitPrice - promo.value)
      : unitPrice,
  );
  const estimate = calcOrder(discountedUnitPrice, qty, event?.feeResponsibility ?? "customer");
  const subtotal = paymentInfo?.subtotal ?? estimate.subtotal;
  const fees = paymentInfo?.fees ?? estimate.fees;
  const total = paymentInfo?.amount ?? estimate.total;
  const buyerPaysFee = (paymentInfo?.feeResponsibility ?? event?.feeResponsibility ?? "customer") === "customer";

  // Reserve as soon as the tier is known. Depend on the stable id so refetches
  // don't create duplicate holds.
  const tierId = tier?.id;
  useEffect(() => {
    if (!tierId) return;
    let active = true;
    setReserveError(null);
    reserveTickets({ data: { tierId, qty } })
      .then((res) => {
        if (!active) return;
        setReservationId(res.reservationId);
        setExpiresAt(Date.now() + 10 * 60 * 1000); // DB holds are always 10 minutes
      })
      .catch((e: unknown) => {
        if (!active) return;
        setReserveError(e instanceof Error ? e.message : "These tickets couldn't be held.");
      });
    return () => { active = false; };
  }, [tierId, qty]);

  useEffect(() => {
    if (!expiresAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const remaining = expiresAt ? Math.max(0, Math.floor((expiresAt - now) / 1000)) : 0;
  const expired = expiresAt !== null && expiresAt <= now;

  const loadPaymentInfo = useCallback(async (selected: MobileMoneyNetwork) => {
    if (!reservationId) return;
    setLoadingPayment(true);
    setPayError(null);
    try {
      const info = await getManualMomoPaymentInfo({ data: { reservationId, network: selected, promoCode: promo?.code } });
      setPaymentInfo(info);
      setNetwork(selected);
    } catch (e) {
      setPaymentInfo(null);
      setPayError(e instanceof Error ? e.message : "Payment details couldn't load. Try again.");
    } finally {
      setLoadingPayment(false);
    }
  }, [reservationId, promo?.code]);

  const applyPromo = async () => {
    if (!promoInput.trim()) return;
    setApplyingPromo(true);
    setPromoError(null);
    try {
      const res = await validatePromoCode({ data: { eventId, code: promoInput.trim() } });
      setPromo({ type: res.type, value: res.value, code: promoInput.trim() });
      setPromoInput("");
    } catch (e) {
      setPromoError(e instanceof Error ? e.message : "That promo code isn't valid.");
    } finally {
      setApplyingPromo(false);
    }
  };

  const continueToPayment = async () => {
    if (!name.trim()) return setDetailsError("Enter the name to print on the ticket.");
    try {
      setPhone(normalizePhoneNumber(phone));
    } catch (e) {
      return setDetailsError(e instanceof Error ? e.message : "Enter a valid phone number.");
    }
    setDetailsError(null);
    setStep(3);
    await loadPaymentInfo(network);
  };

  const copy = (text: string, key: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const submitPayment = async () => {
    if (!reservationId || !paymentInfo) return;
    if (!transactionId.trim()) {
      setPayError("Paste the transaction ID from your Mobile Money SMS receipt.");
      return;
    }
    setPaying(true);
    setPayError(null);
    try {
      statusTokenRef.current ??= Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
      const res = await submitManualMomoOrder({
        data: {
          reservationId,
          network,
          transactionId: transactionId.trim(),
          contactName: name.trim(),
          contactPhone: phone,
          promoCode: promo?.code,
          statusToken: statusTokenRef.current,
        },
      });
      navigate({ to: "/checkout/status", search: { orderId: res.orderId, statusToken: res.statusToken } });
    } catch (e) {
      setPayError(e instanceof Error ? e.message : "Your payment details couldn't be submitted. Check the transaction ID and try again.");
    } finally {
      setPaying(false);
    }
  };

  if (!tier) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="mx-auto max-w-lg px-4 py-24 text-center">
          <h1 className="font-display text-3xl font-bold">This ticket type isn’t available</h1>
          <p className="mt-3 text-muted-foreground">It may have sold out or been removed by the organiser.</p>
          <Button asChild className="mt-6 rounded-full"><Link to="/events/$eventId" params={{ eventId }}>Back to event</Link></Button>
        </div>
      </div>
    );
  }

  const holdBlocked = expired || !reservationId || Boolean(reserveError);

  return (
    <div className="min-h-screen bg-lilac/60">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-12">
        <HoldBanner eventId={eventId} reserveError={reserveError} expired={expired} reserved={Boolean(reservationId)} remaining={remaining} />

        <ol className="mb-8 grid grid-cols-3 gap-2" aria-label="Checkout progress">
          {CHECKOUT_STEPS.map((label, i) => {
            const n = i + 1;
            const state = n < step ? "done" : n === step ? "current" : "todo";
            return (
              <li key={label} aria-current={state === "current" ? "step" : undefined} className="flex flex-col gap-2">
                <span className={`h-1.5 rounded-full ${state === "todo" ? "bg-border" : "bg-primary"}`} />
                <span className={`text-xs font-medium sm:text-sm ${state === "todo" ? "text-muted-foreground" : "text-foreground"}`}>
                  {state === "done" && <Check className="mr-1 inline h-3.5 w-3.5 text-primary" aria-hidden />}{label}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1fr_360px]">
          <section className="rounded-3xl border bg-card p-6 sm:p-8">
            {step === 1 && (
              <div className="space-y-6">
                <h1 className="font-display text-3xl font-bold">Your tickets</h1>
                <div className="flex items-center gap-4 rounded-2xl border p-4">
                  {event.image && <img src={event.image} alt="" className="h-16 w-16 rounded-xl object-cover" />}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{event.title}</div>
                    <div className="text-sm text-muted-foreground">{tier.name} × {qty}</div>
                  </div>
                  <div className="font-display text-lg font-bold">{formatUGX(discountedUnitPrice * qty)}</div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {platformSettings?.refundPolicy?.trim() || "Tickets can't be refunded unless the event is cancelled."}
                </p>
                <Button onClick={() => setStep(2)} disabled={holdBlocked} size="lg" className="w-full rounded-full bg-cta font-semibold text-cta-foreground hover:bg-cta/90">
                  Continue
                </Button>
              </div>
            )}

            {step === 2 && (
              <form
                className="space-y-6"
                onSubmit={(e) => { e.preventDefault(); void continueToPayment(); }}
              >
                <div>
                  <h1 className="font-display text-3xl font-bold">Your details</h1>
                  <p className="mt-2 text-muted-foreground">No account needed. We’ll text your ticket link to this number once your payment is confirmed.</p>
                </div>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="name">Name on ticket</Label>
                    <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sarah Namubiru" className="h-11" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="phone">Phone number for SMS</Label>
                    <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0701 234 567" className="h-11" />
                    <p className="text-sm text-muted-foreground">Ugandan numbers can start with 07. Other countries need the +country code.</p>
                  </div>
                </div>
                {detailsError && <ErrorNote>{detailsError}</ErrorNote>}
                <div className="flex gap-3">
                  <Button type="button" variant="outline" onClick={() => setStep(1)} className="flex-1 rounded-full">Back</Button>
                  <Button type="submit" disabled={holdBlocked} className="flex-1 rounded-full bg-cta font-semibold text-cta-foreground hover:bg-cta/90">
                    Continue to payment
                  </Button>
                </div>
              </form>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <div>
                  <h1 className="font-display text-3xl font-bold">Pay with Mobile Money</h1>
                  <p className="mt-2 text-muted-foreground">Send the exact amount, then paste the transaction ID from your receipt SMS.</p>
                </div>

                <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Mobile Money network">
                  {(Object.keys(NETWORKS) as MobileMoneyNetwork[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={network === key}
                      onClick={() => void loadPaymentInfo(key)}
                      disabled={loadingPayment}
                      className={`flex items-center justify-center gap-2 rounded-2xl border-2 p-3.5 text-sm font-semibold transition-colors ${
                        network === key ? "bg-background" : "border-border bg-background text-muted-foreground hover:bg-lilac"
                      }`}
                      style={network === key ? { borderColor: NETWORKS[key].color } : undefined}
                    >
                      <span className="h-3 w-3 rounded-full" style={{ background: NETWORKS[key].color }} aria-hidden />
                      {NETWORKS[key].label}
                    </button>
                  ))}
                </div>

                {loadingPayment && !paymentInfo ? (
                  <div className="flex items-center gap-2 rounded-2xl border p-6 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading payment details…</div>
                ) : paymentInfo ? (
                  <div className="space-y-5 rounded-2xl border bg-lilac/50 p-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <CopyField label={network === "mtn" ? "Merchant code" : "Pay code"} value={paymentInfo.merchantCode} sub={`Name: ${paymentInfo.merchantName}`} copied={copied === "code"} onCopy={() => copy(paymentInfo.merchantCode, "code")} />
                      <CopyField label="Exact amount" value={formatUGX(paymentInfo.amount)} copied={copied === "amount"} onCopy={() => copy(String(paymentInfo.amount), "amount")} highlight />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold"><Smartphone className="h-4 w-4 text-primary" /> On your phone</div>
                      <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-foreground/80">
                        {paymentInfo.instructions.map((text, i) => <li key={i}>{text}</li>)}
                      </ol>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="tx">Transaction ID</Label>
                  <Input
                    id="tx"
                    value={transactionId}
                    onChange={(e) => { setTransactionId(e.target.value); setPayError(null); }}
                    placeholder={network === "mtn" ? "e.g. 1029384756" : "e.g. PP241012.1234.A12345"}
                    className="h-11 font-mono tracking-wide"
                    autoComplete="off"
                  />
                  <p className="text-sm text-muted-foreground">We check every payment by hand, usually within 15 minutes.</p>
                </div>

                {payError && <ErrorNote>{payError}</ErrorNote>}

                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setStep(2)} className="flex-1 rounded-full">Back</Button>
                  <Button
                    onClick={() => void submitPayment()}
                    disabled={paying || holdBlocked || !paymentInfo}
                    className="flex-1 rounded-full bg-cta font-semibold text-cta-foreground hover:bg-cta/90"
                  >
                    {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : "I've paid, submit"}
                  </Button>
                </div>
              </div>
            )}
          </section>

          {/* Order summary drawn as a ticket stub */}
          <aside className="overflow-hidden rounded-3xl border bg-card lg:sticky lg:top-24">
            <div className="p-6">
              <h2 className="font-display text-lg font-semibold">{event.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{formatDate(event.date)}</p>
              <p className="text-sm text-muted-foreground">{event.venue}, {event.city}</p>

              <div className="mt-5 flex gap-2">
                <Input
                  aria-label="Promo code"
                  placeholder="Promo code"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  disabled={step === 3 || Boolean(promo) || applyingPromo}
                  className="h-10"
                />
                <Button
                  variant="outline"
                  onClick={promo ? () => setPromo(null) : () => void applyPromo()}
                  disabled={step === 3 || applyingPromo || (!promoInput.trim() && !promo)}
                >
                  {promo ? "Remove" : applyingPromo ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
                </Button>
              </div>
              {promoError && <p className="mt-2 text-sm text-destructive">{promoError}</p>}
              {promo && <p className="mt-2 text-sm text-emerald-600">Code {promo.code.toUpperCase()} applied.</p>}
            </div>
            <div className="ticket-tear space-y-2 px-6 py-5 text-sm" style={{ ["--tear-bg" as string]: "color-mix(in oklch, var(--color-lilac) 60%, var(--color-background))" }}>
              <Row label={`${tier.name} × ${qty}`} value={formatUGX(unitPrice * qty)} />
              {promo && <Row label="Discount" value={`−${formatUGX((unitPrice - discountedUnitPrice) * qty)}`} accent />}
              <Row label="Ticket price" value={formatUGX(subtotal)} />
              <Row label={buyerPaysFee ? "Service fee" : "Service fee (paid by organiser)"} value={formatUGX(fees)} muted={!buyerPaysFee} />
              <div className="flex items-baseline justify-between border-t pt-3">
                <span className="font-semibold">Total to pay</span>
                <span className="font-display text-2xl font-extrabold text-primary">{formatUGX(total)}</span>
              </div>
              <p className="flex items-start gap-2 pt-2 text-muted-foreground">
                <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Your ticket link arrives by SMS after we confirm payment. Help on WhatsApp: <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noreferrer" className="font-medium text-foreground underline">{SUPPORT_PHONE_DISPLAY}</a></span>
              </p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

function HoldBanner({ eventId, reserveError, expired, reserved, remaining }: {
  eventId: string; reserveError: string | null; expired: boolean; reserved: boolean; remaining: number;
}) {
  if (reserveError || expired) {
    return (
      <div role="alert" className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
        <AlertCircle className="h-4 w-4" />
        <span>{reserveError ?? "Your 10-minute hold ran out, so the tickets were released."}</span>
        <Link to="/events/$eventId" params={{ eventId }} className="font-semibold underline">Start again</Link>
      </div>
    );
  }
  if (!reserved) {
    return (
      <div className="mb-6 flex items-center gap-2 rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Holding your tickets…
      </div>
    );
  }
  const mins = Math.floor(remaining / 60);
  const secs = String(remaining % 60).padStart(2, "0");
  return (
    <div className="mb-6 flex items-center gap-2 rounded-2xl border border-primary/25 bg-card p-4 text-sm">
      <Clock className="h-4 w-4 text-primary" />
      <span>Tickets held for you. Finish within <strong className="tabular-nums">{mins}:{secs}</strong>.</span>
    </div>
  );
}

function CopyField({ label, value, sub, copied, onCopy, highlight }: {
  label: string; value: string; sub?: string; copied: boolean; onCopy: () => void; highlight?: boolean;
}) {
  return (
    <div className="rounded-xl bg-background p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className={`font-display text-2xl font-extrabold ${highlight ? "text-primary" : ""}`}>{value}</span>
        <button type="button" onClick={onCopy} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium hover:bg-lilac" aria-label={`Copy ${label.toLowerCase()}`}>
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {sub && <div className="mt-1 text-sm text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Row({ label, value, accent, muted }: { label: string; value: string; accent?: boolean; muted?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${accent ? "text-emerald-600" : muted ? "text-muted-foreground" : ""}`}>
      <span className={accent ? "" : "text-muted-foreground"}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span>
    </div>
  );
}
