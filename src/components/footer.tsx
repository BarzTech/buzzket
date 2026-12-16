import { Link } from "@tanstack/react-router";
import { MessageCircle, Phone } from "lucide-react";

import { Logo } from "@/components/logo";
import { SUPPORT_PHONE_DISPLAY, SUPPORT_TEL_URL, SUPPORT_WHATSAPP_URL } from "@/lib/support";

export function Footer() {
  return (
    <footer className="mt-24 bg-ink text-white/80">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2 font-display text-xl font-bold text-white">
            <Logo className="h-9 w-9" />
          </div>
          <p className="mt-4 max-w-xs text-sm leading-6">
            Tickets for concerts, comedy, festivals and sports across Uganda. Pay with Mobile Money, get your ticket by SMS.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <a href={SUPPORT_TEL_URL} className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20">
              <Phone className="h-4 w-4" /> {SUPPORT_PHONE_DISPLAY}
            </a>
            <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20">
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          </div>
        </div>
        <FooterColumn title="Go out">
          <Link to="/browse" search={{ q: "" }} className="hover:text-white">All events</Link>
          <Link to="/categories" className="hover:text-white">Categories</Link>
          <Link to="/cities" className="hover:text-white">Cities</Link>
        </FooterColumn>
        <FooterColumn title="Host">
          <Link to="/sell-tickets" className="hover:text-white">Sell tickets</Link>
          <Link to="/organizer/register" className="hover:text-white">Create organiser account</Link>
          <Link to="/pricing" className="hover:text-white">Pricing</Link>
          <Link to="/resources" className="hover:text-white">Resources</Link>
        </FooterColumn>
        <FooterColumn title="Buzzket">
          <Link to="/about" className="hover:text-white">About</Link>
          <Link to="/contact" className="hover:text-white">Support</Link>
          <Link to="/privacy" className="hover:text-white">Privacy</Link>
        </FooterColumn>
      </div>
      <div className="border-t border-white/10 py-6 text-center text-xs text-white/50">
        © {new Date().getFullYear()} Buzzket. Made in Kampala.
      </div>
    </footer>
  );
}

function FooterColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="font-display text-base font-semibold text-white">{title}</h4>
      <div className="mt-4 flex flex-col gap-2.5 text-sm">{children}</div>
    </div>
  );
}
