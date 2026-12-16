import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AlertCircle, Calendar, Check, MapPin, MessageSquareText, Minus, Plus, Share2, Smartphone } from "lucide-react";

import { type Event, eventQueryOptions } from "@/lib/data/events";
import { formatDate, formatUGX } from "@/lib/format";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/events/$eventId")({
  head: ({ loaderData }) => {
    const event = (loaderData as Event | null | undefined) ?? undefined;
    return {
      meta: [
        { title: event ? `${event.title} — Buzzket` : "Event — Buzzket" },
        { name: "description", content: event?.description.slice(0, 160) || "" },
        { property: "og:title", content: event?.title || "" },
        { property: "og:description", content: event?.description.slice(0, 160) || "" },
        { property: "og:image", content: event?.image || "" },
      ],
    };
  },
  loader: ({ context, params }) => context.queryClient.fetchQuery(eventQueryOptions(params.eventId)),
  component: EventDetail,
});

function EventDetail() {
  const { eventId } = Route.useParams();
  const { data: event, isLoading, isError } = useQuery(eventQueryOptions(eventId));
  const [qty, setQty] = useState(1);
  const [tierId, setTierId] = useState<string | null>(null);
  const [shared, setShared] = useState(false);

  const tiers = event?.tiers ?? [];
  const tier = tiers.find((t) => t.id === tierId) ?? null;

  useEffect(() => {
    if (!tiers.length) return;
    if (!tierId || !tiers.some((t) => t.id === tierId)) {
      setTierId((tiers.find((t) => t.available > 0) ?? tiers[0]).id);
    }
  }, [tiers, tierId]);

  if (isLoading) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-10">
          <Skeleton className="h-72 w-full rounded-3xl" />
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  if (isError || !event) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="mx-auto max-w-lg px-4 py-24 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-muted-foreground" />
          <h1 className="mt-4 font-display text-3xl font-bold">We couldn&apos;t find this event</h1>
          <p className="mt-3 text-muted-foreground">It may have ended or been removed by the organiser.</p>
          <Button asChild className="mt-6 rounded-full"><Link to="/browse" search={{ q: "" }}>See all events</Link></Button>
        </div>
      </div>
    );
  }

  const isPastEvent = new Date(event.date) < new Date();
  const soldOut = !tier || tier.available <= 0;
  const maxQty = Math.min(20, tier?.available ?? 1);
  const canBuy = !isPastEvent && !soldOut;

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: event.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      }
    } catch {
      // The person closed the share sheet; nothing to do.
    }
  };

  return (
    <div className="min-h-screen">
      <Navbar />

      <section className="relative overflow-hidden bg-ink text-white">
        {event.image && (
          <img src={event.image} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl" />
        )}
        <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.1fr_1fr] md:items-center md:py-14">
          <div className="overflow-hidden rounded-3xl bg-black/20 md:order-2">
            {event.image && <img src={event.image} alt={event.title} className="aspect-[4/3] h-full w-full object-cover" />}
          </div>
          <div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">{event.category}</span>
              {isPastEvent && <span className="rounded-full bg-white/10 px-3 py-1 text-sm">This event has ended</span>}
            </div>
            <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.05] sm:text-5xl">{event.title}</h1>
            <div className="mt-6 space-y-2 text-white/85">
              <div className="flex items-center gap-3"><Calendar className="h-5 w-5 text-cta" />{formatDate(event.date)}</div>
              <div className="flex items-center gap-3"><MapPin className="h-5 w-5 text-cta" />{event.venue}, {event.city}</div>
            </div>
            <div className="mt-6 flex items-center gap-3">
              {canBuy && (
                <Button asChild size="lg" className="rounded-full bg-cta px-7 font-semibold text-cta-foreground hover:bg-cta/90">
                  <a href="#tickets">Get tickets</a>
                </Button>
              )}
              <Button variant="outline" size="lg" onClick={() => void share()} className="rounded-full border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
                {shared ? <Check className="mr-2 h-4 w-4" /> : <Share2 className="mr-2 h-4 w-4" />}{shared ? "Link copied" : "Share"}
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-10">
          <section>
            <h2 className="font-display text-2xl font-bold">About this event</h2>
            <p className="mt-3 max-w-prose whitespace-pre-line leading-8 text-foreground/80">{event.description}</p>
          </section>

          <section className="flex items-center gap-4 rounded-2xl border p-5">
            <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-lilac font-display text-lg font-bold text-primary">
              {event.organizer.avatar
                ? <img src={event.organizer.avatar} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                : event.organizer.name.slice(0, 1)}
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Organised by</div>
              <div className="font-semibold">{event.organizer.name}</div>
            </div>
          </section>

          <section>
            <h2 className="font-display text-2xl font-bold">Getting there</h2>
            <p className="mt-2 text-muted-foreground">{event.venue}, {event.city}</p>
            <div className="mt-4 h-64 overflow-hidden rounded-2xl border bg-lilac">
              <iframe
                title={`Map of ${event.venue}`}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                loading="lazy"
                src={`https://maps.google.com/maps?q=${encodeURIComponent(`${event.venue}, ${event.city}`)}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
              />
            </div>
          </section>
        </div>

        <aside id="tickets" className="scroll-mt-24">
          <div className="overflow-hidden rounded-3xl border bg-card lg:sticky lg:top-24">
            <div className="p-6">
              <h2 className="font-display text-2xl font-bold">Tickets</h2>
              {tiers.length === 0 ? (
                <p className="mt-3 text-muted-foreground">Tickets aren&apos;t on sale yet.</p>
              ) : (
                <fieldset className="mt-4 space-y-2" disabled={isPastEvent}>
                  <legend className="sr-only">Ticket type</legend>
                  {tiers.map((t) => {
                    const out = t.available <= 0;
                    const selected = t.id === tierId;
                    return (
                      <label
                        key={t.id}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-2 p-4 transition-colors ${
                          selected ? "border-primary bg-primary/5" : "border-border hover:bg-lilac"
                        } ${out ? "cursor-not-allowed opacity-50" : ""}`}
                      >
                        <input
                          type="radio"
                          name="tier"
                          className="sr-only"
                          checked={selected}
                          disabled={out}
                          onChange={() => { setTierId(t.id); setQty(1); }}
                        />
                        <div>
                          <div className="font-semibold">{t.name}</div>
                          <div className="text-sm text-muted-foreground">{out ? "Sold out" : t.available <= 20 ? `Only ${t.available} left` : "Available"}</div>
                        </div>
                        <div className="font-display text-lg font-bold">{formatUGX(t.price)}</div>
                      </label>
                    );
                  })}
                </fieldset>
              )}

              {canBuy && (
                <div className="mt-5 flex items-center justify-between">
                  <span className="text-sm font-medium">How many?</span>
                  <div className="flex items-center gap-3">
                    <button aria-label="One less" className="grid h-10 w-10 place-items-center rounded-full border disabled:opacity-40" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))}>
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-6 text-center font-display text-lg font-bold tabular-nums" aria-live="polite">{qty}</span>
                    <button aria-label="One more" className="grid h-10 w-10 place-items-center rounded-full border disabled:opacity-40" disabled={qty >= maxQty} onClick={() => setQty((q) => Math.min(maxQty, q + 1))}>
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="ticket-tear space-y-4 px-6 py-5">
              {tier && canBuy && (
                <div className="flex items-baseline justify-between">
                  <span className="text-muted-foreground">Tickets</span>
                  <span className="font-display text-2xl font-extrabold text-primary">{formatUGX(tier.price * qty)}</span>
                </div>
              )}
              {canBuy && tier ? (
                <Button asChild size="lg" className="w-full rounded-full bg-cta font-semibold text-cta-foreground hover:bg-cta/90">
                  <Link to="/checkout/$eventId" params={{ eventId: event.id }} search={{ tierId: tier.id, qty: String(qty) }}>
                    Continue to checkout
                  </Link>
                </Button>
              ) : (
                <Button size="lg" disabled className="w-full rounded-full">
                  {isPastEvent ? "This event has ended" : "Sold out"}
                </Button>
              )}
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                <li className="flex items-center gap-2"><Smartphone className="h-4 w-4" /> Pay with MTN or Airtel Mobile Money</li>
                <li className="flex items-center gap-2"><MessageSquareText className="h-4 w-4" /> Ticket link sent to you by SMS</li>
              </ul>
            </div>
          </div>
        </aside>
      </div>

      <Footer />
    </div>
  );
}
