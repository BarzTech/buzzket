import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, MessageCircle, MessageSquareText, ScanLine, Smartphone } from "lucide-react";

import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { Button } from "@/components/ui/button";
import { getStoredUser } from "@/lib/auth/session";
import { COMMISSION_FLAT_UGX, COMMISSION_PERCENT, feePerTicket, grossUpPerTicket } from "@/lib/fees";
import { formatUGX } from "@/lib/format";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP_URL } from "@/lib/support";

export const Route = createFileRoute("/sell-tickets")({
  head: () => ({
    meta: [
      { title: "Sell tickets with Buzzket — organisers and pricing" },
      { name: "description", content: `Sell tickets in Uganda with Mobile Money checkout, SMS ticket delivery and a live sales dashboard. ${Math.round(COMMISSION_PERCENT * 100)}% + UGX ${COMMISSION_FLAT_UGX} per ticket, no setup or monthly fees.` },
    ],
  }),
  component: SellTickets,
});

const percent = Math.round(COMMISSION_PERCENT * 100);

const STEPS = [
  { title: "Create your organiser account", body: "Sign up with your email and verify a phone number. We review new organisers, usually within a day." },
  { title: "Publish your event", body: "Add the poster, date, venue and ticket types. Decide whether buyers or you cover the service fee." },
  { title: "We confirm payments", body: "Fans pay with MTN or Airtel Mobile Money. We verify each payment and text them their ticket link." },
  { title: "Scan at the gate", body: "Open the scanner on any smartphone. Each QR code works once, even with several scanners running." },
];

const FEATURES = [
  { icon: Smartphone, title: "MTN & Airtel", body: "The payment methods your audience already uses." },
  { icon: MessageSquareText, title: "Tickets by SMS", body: "No app or account needed for your buyers." },
  { icon: BarChart3, title: "Live dashboard", body: "Sales, attendees and payouts for every event." },
  { icon: ScanLine, title: "Gate scanner", body: "Check people in fast from any phone." },
];

const EXAMPLES = [20_000, 50_000, 100_000].map((price) => ({
  price,
  fee: feePerTicket(price),
  buyerPays: grossUpPerTicket(price),
  youReceive: price - feePerTicket(price),
}));

function SellTickets() {
  const user = typeof window === "undefined" ? null : getStoredUser();
  const isStaff = user && (user.role === "organizer" || user.role === "admin");

  const primaryCta = isStaff ? (
    <Button asChild size="lg" className="rounded-full bg-cta px-7 font-semibold text-cta-foreground hover:bg-cta/90">
      <Link to="/dashboard">Go to your dashboard</Link>
    </Button>
  ) : (
    <Button asChild size="lg" className="rounded-full bg-cta px-7 font-semibold text-cta-foreground hover:bg-cta/90">
      <Link to="/organizer/register">Sign up as an organiser</Link>
    </Button>
  );

  return (
    <div className="min-h-screen">
      <Navbar />

      <header className="bg-ink text-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-20">
          <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-[1.05] sm:text-6xl">
            Sell tickets your fans can actually pay for.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-white/75">
            Mobile Money checkout, tickets delivered by SMS and a live sales dashboard, built for events in Uganda.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {primaryCta}
            <Button asChild size="lg" variant="outline" className="rounded-full border-white/30 bg-transparent px-7 text-white hover:bg-white/10 hover:text-white">
              <a href="#pricing">See pricing</a>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* How it works */}
        <section className="grid grid-cols-1 gap-12 py-16 lg:grid-cols-2" aria-labelledby="steps-heading">
          <div>
            <h2 id="steps-heading" className="font-display text-3xl font-bold">How it works</h2>
            <ol className="mt-8 space-y-7">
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
          </div>
          <div className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2" aria-label="What you get">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-2xl border bg-card p-5">
                <Icon className="h-6 w-6 text-primary" />
                <h3 className="mt-3 font-display text-lg font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-24 border-t py-16" aria-labelledby="pricing-heading">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <h2 id="pricing-heading" className="font-display text-3xl font-bold">Pricing</h2>
              <p className="mt-4 font-display text-5xl font-extrabold text-primary">
                {percent}% + {formatUGX(COMMISSION_FLAT_UGX)}
              </p>
              <p className="mt-1 text-muted-foreground">per paid ticket</p>
              <ul className="mt-6 space-y-2 text-foreground/80">
                <li>No setup fee</li>
                <li>No monthly subscription</li>
              </ul>
              <p className="mt-6 leading-7 text-muted-foreground">
                For each event you choose who covers the service fee. If buyers cover it, you receive your full ticket price.
                If you cover it, buyers pay exactly the ticket price and the fee comes out of your payout.
              </p>
            </div>

            <div className="overflow-hidden rounded-2xl border bg-card">
              <table className="w-full text-sm">
                <caption className="px-5 pt-5 text-left font-display text-lg font-semibold">What each ticket price works out to</caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="px-5 py-3 font-medium">Ticket price</th>
                    <th scope="col" className="px-5 py-3 font-medium">Service fee</th>
                    <th scope="col" className="px-5 py-3 font-medium">Buyer pays<span className="block text-xs font-normal">if buyers cover the fee</span></th>
                    <th scope="col" className="px-5 py-3 font-medium">You receive<span className="block text-xs font-normal">if you cover the fee</span></th>
                  </tr>
                </thead>
                <tbody>
                  {EXAMPLES.map((row) => (
                    <tr key={row.price} className="border-b last:border-0">
                      <td className="px-5 py-4 font-semibold tabular-nums">{formatUGX(row.price)}</td>
                      <td className="px-5 py-4 tabular-nums text-muted-foreground">{formatUGX(row.fee)}</td>
                      <td className="px-5 py-4 tabular-nums">{formatUGX(row.buyerPays)}</td>
                      <td className="px-5 py-4 tabular-nums">{formatUGX(row.youReceive)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t bg-lilac/50 px-5 py-4 text-xs leading-5 text-muted-foreground">
                The fee is set so that, after Buzzket takes {percent}% + {formatUGX(COMMISSION_FLAT_UGX)} from what the buyer pays,
                the ticket price is left over. Buyers always see the fee as its own line before they pay.
              </p>
            </div>
          </div>
        </section>

        {/* Sign up */}
        <section className="mb-4 rounded-3xl bg-lilac p-8 md:flex md:items-center md:justify-between md:p-10" aria-labelledby="signup-heading">
          <div>
            <h2 id="signup-heading" className="font-display text-2xl font-bold sm:text-3xl">Ready to sell tickets?</h2>
            <p className="mt-2 text-muted-foreground">Questions first? WhatsApp us on {SUPPORT_PHONE_DISPLAY}.</p>
          </div>
          <div className="mt-6 flex flex-wrap gap-3 md:mt-0">
            {primaryCta}
            <Button asChild size="lg" variant="outline" className="rounded-full bg-background px-6">
              <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noreferrer"><MessageCircle className="mr-2 h-4 w-4" />WhatsApp us</a>
            </Button>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
