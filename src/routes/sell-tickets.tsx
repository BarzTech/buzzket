import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, MessageSquareText, ScanLine, Smartphone } from "lucide-react";

import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { getStoredUser } from "@/lib/auth/session";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP_URL } from "@/lib/support";

export const Route = createFileRoute("/sell-tickets")({
  head: () => ({ meta: [{ title: "Sell tickets — Buzzket" }] }),
  component: SellTickets,
});

const STEPS = [
  { title: "Create your organiser account", body: "Sign up with your email and verify a phone number. We review new organisers, usually within a day." },
  { title: "Publish your event", body: "Add the poster, date, venue and ticket types. Decide whether buyers or you cover the service fee." },
  { title: "We confirm payments", body: "Fans pay with MTN or Airtel Mobile Money. We verify each payment and text them their ticket link." },
  { title: "Scan at the gate", body: "Open the scanner on any smartphone. Each QR code works once, even with several scanners running." },
];

function SellTickets() {
  const user = typeof window === "undefined" ? null : getStoredUser();
  const isStaff = user && (user.role === "organizer" || user.role === "admin");

  return (
    <PageShell
      title="Sell tickets your fans can actually pay for"
      subtitle="Mobile Money checkout, SMS ticket delivery and a live sales dashboard, built for events in Uganda."
    >
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-2">
        <section aria-labelledby="steps-heading">
          <h2 id="steps-heading" className="font-display text-2xl font-bold">How it works</h2>
          <ol className="mt-6 space-y-6">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary font-display font-bold text-primary-foreground">{i + 1}</span>
                <div>
                  <h3 className="font-semibold">{step.title}</h3>
                  <p className="mt-1 leading-7 text-muted-foreground">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2" aria-label="What you get">
          {[
            { icon: Smartphone, title: "MTN & Airtel", body: "The payment methods your audience already uses." },
            { icon: MessageSquareText, title: "Tickets by SMS", body: "No app or account needed for your buyers." },
            { icon: BarChart3, title: "Live dashboard", body: "Sales, attendees and payouts per event." },
            { icon: ScanLine, title: "Gate scanner", body: "Check people in fast from any phone." },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-2xl border bg-card p-5">
              <Icon className="h-6 w-6 text-primary" />
              <h3 className="mt-3 font-display text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
            </div>
          ))}
          <div className="rounded-2xl bg-ink p-6 text-white sm:col-span-2">
            <p className="font-display text-2xl font-bold">5% + UGX 500 per ticket</p>
            <p className="mt-1 text-white/70">No setup or monthly fees. You choose who pays it.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              {isStaff ? (
                <Button asChild className="rounded-full bg-cta font-semibold text-cta-foreground hover:bg-cta/90"><Link to="/dashboard">Go to dashboard</Link></Button>
              ) : (
                <Button asChild className="rounded-full bg-cta font-semibold text-cta-foreground hover:bg-cta/90"><Link to="/organizer/register">Create organiser account</Link></Button>
              )}
              <Button asChild variant="outline" className="rounded-full border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
                <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noreferrer">WhatsApp {SUPPORT_PHONE_DISPLAY}</a>
              </Button>
            </div>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
