import { Link, useNavigate } from "@tanstack/react-router";
import { Menu, X, LogOut, ScanLine, ShieldCheck, LayoutDashboard, Ticket as TicketIcon } from "lucide-react";
import { useState } from "react";

import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/context";

const linkClass = "rounded-full px-3 py-1.5 text-sm font-medium text-foreground/75 transition-colors hover:bg-lilac hover:text-foreground";
const activeProps = { className: "bg-lilac text-foreground" };

export function Navbar() {
  const [open, setOpen] = useState(false);
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const isStaff = user?.role === "organizer" || user?.role === "admin";

  const handleSignOut = async () => {
    await signOut();
    setOpen(false);
    navigate({ to: "/" });
  };

  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 font-display text-xl font-bold" aria-label="Buzzket home">
          <Logo className="h-9 w-9" />
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          <Link to="/browse" search={{ q: "" }} className={linkClass} activeProps={activeProps}>Events</Link>
          <Link to="/sell-tickets" className={linkClass} activeProps={activeProps}>Sell tickets</Link>
          <Link to="/pricing" className={linkClass} activeProps={activeProps}>Pricing</Link>
          <Link to="/contact" className={linkClass} activeProps={activeProps}>Support</Link>
          {user && <Link to="/tickets" className={linkClass} activeProps={activeProps}>My tickets</Link>}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          {user ? (
            <>
              {isStaff && (
                <Button asChild variant="ghost" size="sm" className="rounded-full">
                  <Link to="/dashboard"><LayoutDashboard className="mr-1.5 h-4 w-4" />Dashboard</Link>
                </Button>
              )}
              {isStaff && (
                <Button asChild variant="ghost" size="sm" className="rounded-full">
                  <Link to="/scan"><ScanLine className="mr-1.5 h-4 w-4" />Scan</Link>
                </Button>
              )}
              {user.role === "admin" && (
                <Button asChild variant="ghost" size="sm" className="rounded-full">
                  <Link to="/admin"><ShieldCheck className="mr-1.5 h-4 w-4" />Admin</Link>
                </Button>
              )}
              <Button variant="outline" size="sm" className="rounded-full" onClick={handleSignOut}>
                <LogOut className="mr-1.5 h-4 w-4" /> Sign out
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="rounded-full font-medium">
                <Link to="/admin/login" search={{ redirect: "/dashboard" }}>Organiser sign in</Link>
              </Button>
              <Button asChild size="sm" className="rounded-full bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary/90">
                <Link to="/browse" search={{ q: "" }}>Get tickets</Link>
              </Button>
            </>
          )}
        </div>

        <button
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border md:hidden"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t bg-background md:hidden">
          <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-3 text-sm font-medium" aria-label="Mobile">
            <Link to="/browse" search={{ q: "" }} onClick={close} className="rounded-lg px-3 py-2.5 hover:bg-lilac">Events</Link>
            <Link to="/sell-tickets" onClick={close} className="rounded-lg px-3 py-2.5 hover:bg-lilac">Sell tickets</Link>
            <Link to="/pricing" onClick={close} className="rounded-lg px-3 py-2.5 hover:bg-lilac">Pricing</Link>
            <Link to="/contact" onClick={close} className="rounded-lg px-3 py-2.5 hover:bg-lilac">Support</Link>
            {user && (
              <Link to="/tickets" onClick={close} className="flex items-center gap-2 rounded-lg px-3 py-2.5 hover:bg-lilac">
                <TicketIcon className="h-4 w-4" /> My tickets
              </Link>
            )}
            {isStaff && <Link to="/dashboard" onClick={close} className="rounded-lg px-3 py-2.5 hover:bg-lilac">Dashboard</Link>}
            {isStaff && <Link to="/scan" onClick={close} className="rounded-lg px-3 py-2.5 hover:bg-lilac">Scan tickets</Link>}
            {isStaff && <Link to="/admin/security" onClick={close} className="rounded-lg px-3 py-2.5 hover:bg-lilac">Account security</Link>}
            {user?.role === "admin" && <Link to="/admin" onClick={close} className="rounded-lg px-3 py-2.5 hover:bg-lilac">Admin</Link>}
            {user ? (
              <Button className="mt-2 rounded-full" variant="outline" onClick={handleSignOut}>
                <LogOut className="mr-1.5 h-4 w-4" /> Sign out
              </Button>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button asChild variant="outline" className="rounded-full">
                  <Link to="/admin/login" search={{ redirect: "/dashboard" }} onClick={close}>Organiser sign in</Link>
                </Button>
                <Button asChild className="rounded-full">
                  <Link to="/browse" search={{ q: "" }} onClick={close}>Get tickets</Link>
                </Button>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
