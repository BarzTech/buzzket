import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { MessageCircle, Phone } from "lucide-react";

import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_TEL_URL, SUPPORT_WHATSAPP_URL } from "@/lib/support";

export const Route = createFileRoute("/contact")({
  head: () => ({ meta: [{ title: "Support — Buzzket" }] }),
  component: Contact,
});

function Contact() {
  const [name, setName] = useState("");
  const [orderRef, setOrderRef] = useState("");
  const [message, setMessage] = useState("");

  // Opens WhatsApp with the message filled in, so nothing is lost in a form inbox.
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = [
      name && `Name: ${name}`,
      orderRef && `Order or transaction ID: ${orderRef}`,
      message,
    ].filter(Boolean).join("\n");
    window.open(`${SUPPORT_WHATSAPP_URL}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  return (
    <PageShell
      title="Talk to a person"
      subtitle="Ticket didn't arrive, payment questions, or want to sell tickets for your event? Call or WhatsApp us."
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.1fr]">
        <div className="space-y-4">
          <a href={SUPPORT_TEL_URL} className="flex items-center gap-4 rounded-3xl border bg-card p-6 hover:bg-lilac">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground"><Phone className="h-5 w-5" /></span>
            <span>
              <span className="block text-sm text-muted-foreground">Call us</span>
              <span className="font-display text-2xl font-bold">{SUPPORT_PHONE_DISPLAY}</span>
            </span>
          </a>
          <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noreferrer" className="flex items-center gap-4 rounded-3xl border bg-card p-6 hover:bg-lilac">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-[#25D366] text-white"><MessageCircle className="h-5 w-5" /></span>
            <span>
              <span className="block text-sm text-muted-foreground">WhatsApp</span>
              <span className="font-display text-2xl font-bold">Chat with support</span>
            </span>
          </a>
          <p className="px-2 text-sm leading-6 text-muted-foreground">
            For payment questions, have your Mobile Money transaction ID ready. It’s in the SMS receipt from MTN or Airtel.
          </p>
        </div>

        <form className="space-y-4 rounded-3xl border bg-card p-6 sm:p-8" onSubmit={handleSubmit}>
          <h2 className="font-display text-xl font-semibold">Send us a WhatsApp message</h2>
          <div className="space-y-1.5">
            <Label htmlFor="name">Your name</Label>
            <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ref">Order or transaction ID (optional)</Label>
            <Input id="ref" value={orderRef} onChange={(e) => setOrderRef(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="message">How can we help?</Label>
            <Textarea id="message" required value={message} onChange={(e) => setMessage(e.target.value)} className="min-h-[140px]" />
          </div>
          <Button type="submit" className="w-full rounded-full">Open in WhatsApp</Button>
        </form>
      </div>
    </PageShell>
  );
}
