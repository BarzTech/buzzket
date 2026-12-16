import { Link } from "@tanstack/react-router";
import { Calendar, MapPin } from "lucide-react";

import { formatDate, formatUGX } from "@/lib/format";
import { type EventCard as EventCardData } from "@/lib/data/events";

/** Event card drawn as a ticket stub: poster on top, a perforated tear line, price below. */
export function EventCard({ event, className = "" }: { event: EventCardData; className?: string }) {
  return (
    <Link
      to="/events/$eventId"
      params={{ eventId: event.id }}
      className={`group block h-full rounded-2xl focus-visible:outline-offset-4 ${className}`}
    >
      <article className="flex h-full flex-col overflow-hidden rounded-2xl border bg-card transition-shadow duration-200 group-hover:shadow-[0_18px_40px_-20px_oklch(0.5_0.22_285/0.45)]">
        <div className="relative aspect-[4/3] overflow-hidden bg-lilac">
          {event.image && (
            <img
              src={event.image}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          )}
          <span className="absolute left-3 top-3 rounded-full bg-background/95 px-3 py-1 text-xs font-semibold text-primary">
            {event.category}
          </span>
        </div>
        <div className="flex-1 px-4 pb-4 pt-3.5">
          <h3 className="line-clamp-2 font-display text-lg font-semibold leading-snug">{event.title}</h3>
          <div className="mt-2 space-y-1 text-sm text-muted-foreground">
            <div className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 shrink-0" />{formatDate(event.date)}</div>
            <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{event.venue}, {event.city}</span></div>
          </div>
        </div>
        <div className="ticket-tear mx-0 flex items-center justify-between px-4 py-3" style={{ ["--tear-bg" as string]: "var(--color-background)" }}>
          <span className="text-sm text-muted-foreground">From</span>
          <span className="font-display text-lg font-bold text-primary">{formatUGX(event.priceFrom)}</span>
        </div>
      </article>
    </Link>
  );
}
