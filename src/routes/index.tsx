import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  BarChart3,
  Calendar,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Phone,
  ScanLine,
  Search,
  Smartphone,
  Ticket as TicketIcon,
  Wallet,
} from "lucide-react";

import { CATEGORIES, formatDate, formatUGX } from "@/lib/format";
import { eventsQueryOptions, type EventCard as EventCardData } from "@/lib/data/events";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_TEL_URL, SUPPORT_WHATSAPP_URL } from "@/lib/support";
import { EventCard } from "@/components/event-card";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Buzzket — Event tickets in Uganda, paid with Mobile Money" },
      { name: "description", content: "Buy tickets for concerts, comedy, festivals and sports across Uganda. No account needed: pay with MTN or Airtel Mobile Money and get your ticket by SMS." },
      { property: "og:title", content: "Buzzket — Event tickets in Uganda" },
      { property: "og:description", content: "Pay with MTN or Airtel Mobile Money and get your ticket by SMS. Organisers sell, track and scan in one place." },
    ],
  }),
  // Prefetch without throwing: the landing page still renders if events are unavailable.
  loader: ({ context }) => context.queryClient.prefetchQuery(eventsQueryOptions()),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [activeCat, setActiveCat] = useState("All");
  const { data: events = [], isLoading, isError } = useQuery(eventsQueryOptions());

  const upcoming = useMemo(
    () => [...events].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)),
    [events],
  );
  const heroEvent = upcoming.find((e) => e.featured) ?? upcoming[0];
  const shown = useMemo(
    () => upcoming.filter((e) => activeCat === "All" || e.category === activeCat).slice(0, 8),
    [upcoming, activeCat],
  );

  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Hero: the headline and search on the left, the next big event drawn as a ticket on the right */}
      <section className="relative overflow-hidden border-b bg-lilac">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <h1 className="font-display text-5xl font-extrabold leading-[1.02] text-ink sm:text-6xl lg:text-7xl">
              Your next night out, ticketed in minutes.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-foreground/75">
              Concerts, comedy, festivals and match days across Uganda. Pay with MTN or Airtel Mobile Money.
              Your ticket arrives by SMS. No account needed.
            </p>
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                navigate({ to: "/browse", search: { q: search } });
              }}
              className="mt-8 flex max-w-xl items-center gap-2 rounded-full border bg-background p-1.5 pl-5 shadow-sm focus-within:ring-2 focus-within:ring-ring"
            >
              <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              <label htmlFor="hero-search" className="sr-only">Search events</label>
              <input
                id="hero-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search an artist, event or venue"
                className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-muted-foreground"
              />
              <Button type="submit" className="rounded-full bg-cta px-6 font-semibold text-cta-foreground hover:bg-cta/90">
                Find tickets
              </Button>
            </form>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-foreground/70">
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#FFCC00]" aria-hidden /> MTN MoMo</span>
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#ED1B24]" aria-hidden /> Airtel Money</span>
              <span className="inline-flex items-center gap-2"><MessageSquareText className="h-4 w-4 text-primary" aria-hidden /> Ticket link by SMS</span>
            </div>
          </div>

          <HeroTicket event={heroEvent} loading={isLoading} />
        </div>
      </section>

      {/* How buying works: a real sequence, so it's numbered */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6" aria-labelledby="how-it-works">
        <h2 id="how-it-works" className="font-display text-3xl font-bold sm:text-4xl">Three steps to the gate</h2>
        <ol className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
          <Step n={1} icon={TicketIcon} title="Pick your tickets">
            Choose the event and ticket type. We hold your tickets for 10 minutes while you pay.
          </Step>
          <Step n={2} icon={Smartphone} title="Pay with Mobile Money">
            Send the exact amount to our MTN or Airtel merchant code, then paste the transaction ID.
          </Step>
          <Step n={3} icon={MessageSquareText} title="Get your ticket by SMS">
            Once we confirm your payment, we text you a link to download your QR ticket. Show it at the gate.
          </Step>
        </ol>
      </section>

      {/* Events */}
      <section id="happening-soon" className="mx-auto max-w-7xl px-4 sm:px-6" aria-labelledby="events-heading">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="events-heading" className="font-display text-3xl font-bold sm:text-4xl">Happening soon</h2>
          <Link to="/browse" search={{ q: "" }} className="text-sm font-semibold text-primary hover:underline">
            See all events
          </Link>
        </div>
        <div className="mt-6 flex gap-2 overflow-x-auto pb-2" role="tablist" aria-label="Filter by category">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              role="tab"
              aria-selected={activeCat === c}
              onClick={() => setActiveCat(c)}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                activeCat === c ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-lilac"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="mt-8">
          {isLoading ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-3">
                  <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ))}
            </div>
          ) : isError ? (
            <EmptyEvents text="Events couldn't load right now. Refresh the page in a moment." />
          ) : shown.length === 0 ? (
            <EmptyEvents
              text={activeCat === "All" ? "No upcoming events yet. Check back soon, or list your own event." : `No ${activeCat.toLowerCase()} events right now. Try another category.`}
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shown.map((event) => <EventCard key={event.id} event={event} />)}
            </div>
          )}
        </div>
      </section>

      {/* Organisers */}
      <section className="mt-24 bg-ink text-white" aria-labelledby="organisers-heading">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-14 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <h2 id="organisers-heading" className="font-display text-4xl font-bold leading-tight sm:text-5xl">
              Hosting an event? Sell out without the spreadsheet.
            </h2>
            <p className="mt-6 max-w-lg text-lg leading-8 text-white/75">
              List your event, take Mobile Money payments your fans already use, watch sales come in live, and scan
              tickets at the gate with any smartphone.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="rounded-full bg-cta px-7 font-semibold text-cta-foreground hover:bg-cta/90">
                <Link to="/organizer/register">Create organiser account</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-full border-white/30 bg-transparent px-7 text-white hover:bg-white/10 hover:text-white">
                <Link to="/pricing">See pricing</Link>
              </Button>
            </div>
            <p className="mt-8 text-sm text-white/60">
              One simple fee: 5% + UGX 500 per ticket. You choose whether buyers or you cover it.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Feature icon={BarChart3} title="Live sales dashboard">
              Revenue, tickets sold and attendee lists for every event, updated as orders are approved.
            </Feature>
            <Feature icon={Wallet} title="Mobile Money built in">
              Buyers pay MTN or Airtel. We verify each payment before a ticket is issued.
            </Feature>
            <Feature icon={ScanLine} title="Scan at the gate">
              Every ticket has a unique QR code. Scanning on several phones at once never lets one in twice.
            </Feature>
            <Feature icon={MessageSquareText} title="Tickets delivered by SMS">
              No apps or accounts for your fans. They get a download link on their phone.
            </Feature>
          </div>
        </div>
      </section>

      {/* Support */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6" aria-labelledby="support-heading">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border bg-lilac p-8 md:flex-row md:items-center md:p-10">
          <div>
            <h2 id="support-heading" className="font-display text-2xl font-bold sm:text-3xl">Questions about a ticket or payment?</h2>
            <p className="mt-2 text-muted-foreground">Our team answers calls and WhatsApp messages every day.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="rounded-full px-6">
              <a href={SUPPORT_TEL_URL}><Phone className="mr-2 h-4 w-4" />Call {SUPPORT_PHONE_DISPLAY}</a>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full bg-background px-6">
              <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noreferrer"><MessageCircle className="mr-2 h-4 w-4" />WhatsApp us</a>
            </Button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

/** The hero's signature element: the next event rendered as an admit-one ticket. */
function HeroTicket({ event, loading }: { event?: EventCardData; loading: boolean }) {
  if (loading) return <Skeleton className="mx-auto aspect-[4/5] w-full max-w-md rounded-[28px]" />;

  const body = (
    <div className="relative mx-auto w-full max-w-md rotate-[1.5deg] transition-transform duration-300 hover:rotate-0">
      <div className="overflow-hidden rounded-[28px] border bg-card shadow-[0_40px_80px_-40px_oklch(0.5_0.22_285/0.55)]">
        <div className="relative aspect-[16/11] bg-primary">
          {event?.image ? (
            <img src={event.image} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full place-items-center">
              <img src="/logo.png" alt="" className="h-24 w-24 rounded-2xl" />
            </div>
          )}
          <span className="absolute left-4 top-4 rounded-full bg-background px-3 py-1 text-xs font-semibold text-primary">
            {event ? (event.featured ? "Featured" : "Up next") : "Buzzket"}
          </span>
        </div>
        <div className="p-6">
          <p className="font-display text-2xl font-bold leading-tight">
            {event?.title ?? "Uganda's best nights out, in one place"}
          </p>
          {event ? (
            <div className="mt-3 space-y-1.5 text-sm text-muted-foreground">
              <div className="flex items-center gap-2"><Calendar className="h-4 w-4" />{formatDate(event.date)}</div>
              <div className="flex items-center gap-2"><MapPin className="h-4 w-4" />{event.venue}, {event.city}</div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">New events are added every week.</p>
          )}
        </div>
        <div className="ticket-tear flex items-center justify-between px-6 py-5" style={{ ["--tear-bg" as string]: "var(--color-lilac)" }}>
          <div>
            <div className="text-xs text-muted-foreground">{event ? "Tickets from" : "Pay with"}</div>
            <div className="font-display text-2xl font-extrabold text-primary">
              {event ? formatUGX(event.priceFrom) : "Mobile Money"}
            </div>
          </div>
          <span className="rounded-full bg-cta px-5 py-2.5 text-sm font-bold text-cta-foreground">
            {event ? "Get tickets" : "Browse"}
          </span>
        </div>
      </div>
    </div>
  );

  return event ? (
    <Link to="/events/$eventId" params={{ eventId: event.id }} className="block rounded-[28px]" aria-label={`Get tickets for ${event.title}`}>
      {body}
    </Link>
  ) : (
    <Link to="/browse" search={{ q: "" }} className="block rounded-[28px]">{body}</Link>
  );
}

function Step({ n, icon: Icon, title, children }: { n: number; icon: typeof TicketIcon; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-5">
      <div className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
        <Icon className="h-6 w-6" aria-hidden />
        <span className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-cta text-xs font-bold text-cta-foreground">{n}</span>
      </div>
      <div>
        <h3 className="font-display text-xl font-semibold">{title}</h3>
        <p className="mt-2 leading-7 text-muted-foreground">{children}</p>
      </div>
    </li>
  );
}

function Feature({ icon: Icon, title, children }: { icon: typeof TicketIcon; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-6">
      <Icon className="h-6 w-6 text-cta" aria-hidden />
      <h3 className="mt-4 font-display text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-white/70">{children}</p>
    </div>
  );
}

function EmptyEvents({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed p-12 text-center">
      <p className="text-muted-foreground">{text}</p>
      <Button asChild variant="outline" className="mt-5 rounded-full">
        <Link to="/organizer/register">List your event</Link>
      </Button>
    </div>
  );
}
