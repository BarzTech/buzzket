import { createFileRoute } from "@tanstack/react-router";
import {
  useState,
  useEffect,
  useCallback,
} from "react";
import {
  LayoutDashboard,
  Banknote,
  Users,
  Tag,
  Settings2,
  ShoppingBag,
  CheckCircle2,
  XCircle,
  Clock,
  BadgeCheck,
  TrendingUp,
  AlertTriangle,
  Plus,
  Trash2,
  ToggleLeft,
  ToggleRight,
  ChevronDown,
  ChevronUp,
  CalendarCheck,
  Wallet,
  PiggyBank,
  Smartphone,
  Copy,
  Check,
} from "lucide-react";

import { formatUGX } from "@/lib/format";
import {
  getAdminPayouts,
  updateAdminPayout,
  getAdminOrganizers,
  getAdminOrders,
  getAdminEvents,
  deleteAdminEvent,
  computeAdminStats,
  updateOrganizerStatus,
  getPlatformSettings,
  updatePlatformSettings,
  getAdminPaymentVerifications,
  approveAdminPayment,
  rejectAdminPayment,
  resendAdminTicketNotifications,
  type Payout,
  type PayoutStatus,
  type OrganizerRow,
  type PlatformOrder,
  type AdminStats,
  type AdminEvent,
  type PlatformSettings,
  type ManualVerificationItem,
} from "@/lib/data/admin";
import { COMMISSION_FLAT_UGX, COMMISSION_PERCENT } from "@/lib/fees";
import { SUPPORT_PHONE_DISPLAY } from "@/lib/support";
import {
  createPromoCode,
  deletePromoCode,
  getPromoEvents,
  getPromoCodes,
  updatePromoCode,
  type PromoCode,
  type PromoEvent,
} from "@/lib/admin/promo-store";
import { requireRoleOrRedirect } from "@/lib/auth/guard";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const Route = createFileRoute("/admin")({
  beforeLoad: ({ location }) => requireRoleOrRedirect("admin", location.href),
  component: AdminPage,
});

// ─── Shared helpers ────────────────────────────────────────────────────────────

const STATUS_META: Record<
  PayoutStatus,
  { label: string; color: string; icon: React.ReactNode }
> = {
  pending: {
    label: "Pending",
    color: "text-amber-600 bg-amber-500/10 border-amber-500/30",
    icon: <Clock className="h-3.5 w-3.5" />,
  },
  approved: {
    label: "Approved",
    color: "text-sky-600 bg-sky-400/10 border-sky-400/30",
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
  },
  rejected: {
    label: "Rejected",
    color: "text-red-600 bg-red-400/10 border-red-400/30",
    icon: <XCircle className="h-3.5 w-3.5" />,
  },
  paid: {
    label: "Paid",
    color: "text-emerald-600 bg-emerald-400/10 border-emerald-400/30",
    icon: <BadgeCheck className="h-3.5 w-3.5" />,
  },
};

function StatusBadge({ status }: { status: PayoutStatus }) {
  const m = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${m.color}`}
    >
      {m.icon}
      {m.label}
    </span>
  );
}

function StatCard({
  label,
  value,
  sub,
  icon,
  accent = false,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-6 transition-all hover:shadow-lg hover:-translate-y-0.5 ${
        accent
          ? "border-primary/30 bg-primary/5"
          : "border-border bg-lilac/50 hover:bg-lilac"
      }`}
    >
      <div className="mb-3 inline-flex rounded-xl bg-lilac p-2.5">{icon}</div>
      <div className="text-2xl font-bold tracking-tight">{value}</div>
      <div className="mt-0.5 text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</div>
      {sub && <div className="mt-1.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

// ─── Tab types ─────────────────────────────────────────────────────────────────

type Tab = "overview" | "payments" | "events" | "payouts" | "organizers" | "orders" | "promos" | "settings";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: "payments", label: "Payment Verification", icon: <Smartphone className="h-4 w-4" /> },
  { id: "events", label: "Events", icon: <CalendarCheck className="h-4 w-4" /> },
  { id: "payouts", label: "Payouts", icon: <Banknote className="h-4 w-4" /> },
  { id: "organizers", label: "Organizers", icon: <Users className="h-4 w-4" /> },
  { id: "orders", label: "Orders", icon: <ShoppingBag className="h-4 w-4" /> },
  { id: "promos", label: "Promo Codes", icon: <Tag className="h-4 w-4" /> },
  { id: "settings", label: "Settings", icon: <Settings2 className="h-4 w-4" /> },
];

// ─── Section: Overview ─────────────────────────────────────────────────────────

function OverviewSection({
  stats,
  payouts,
  pendingOrganizersCount,
  pendingPaymentsCount,
  onOpenPayments,
}: {
  stats: AdminStats;
  payouts: Payout[];
  pendingOrganizersCount: number;
  pendingPaymentsCount: number;
  onOpenPayments: () => void;
}) {
  const pending = payouts.filter((p) => p.status === "pending");

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold mb-1">Platform Overview</h2>
        <p className="text-sm text-muted-foreground">Live snapshot of platform financial health.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          accent
          label="Gross Revenue"
          value={formatUGX(stats.totalGrossRevenue)}
          sub="All confirmed orders"
          icon={<TrendingUp className="h-5 w-5 text-primary" />}
        />
        <StatCard
          label="Platform Earnings"
          value={formatUGX(stats.totalPlatformEarnings)}
          sub="Fees collected"
          icon={<PiggyBank className="h-5 w-5 text-emerald-600" />}
        />
        <StatCard
          label="Organizer Payouts"
          value={formatUGX(stats.totalOrganizerPayouts)}
          sub="Net owed to organisers"
          icon={<Wallet className="h-5 w-5 text-sky-600" />}
        />
        <StatCard
          label="Pending Payouts"
          value={formatUGX(stats.pendingPayoutsAmount)}
          sub={`${pending.length} request${pending.length !== 1 ? "s" : ""} awaiting review`}
          icon={<Clock className="h-5 w-5 text-amber-600" />}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-border bg-lilac/50 p-4 text-center">
          <div className="text-3xl font-bold">{stats.totalTicketsSold}</div>
          <div className="mt-1 text-xs text-muted-foreground">Tickets Sold</div>
        </div>
        <div className="rounded-2xl border border-border bg-lilac/50 p-4 text-center">
          <div className="text-3xl font-bold">{stats.totalOrders}</div>
          <div className="mt-1 text-xs text-muted-foreground">Total Orders</div>
        </div>
        <div className="rounded-2xl border border-border bg-lilac/50 p-4 text-center">
          <div className="text-3xl font-bold">{stats.totalOrganizers}</div>
          <div className="mt-1 text-xs text-muted-foreground">Organisers</div>
        </div>
        <div className="rounded-2xl border border-border bg-lilac/50 p-4 text-center">
          <div className="text-3xl font-bold">{stats.totalEvents}</div>
          <div className="mt-1 text-xs text-muted-foreground">Events Listed</div>
        </div>
      </div>

      {pendingPaymentsCount > 0 && (
        <button type="button" onClick={onOpenPayments} className="w-full rounded-2xl border border-primary/30 bg-primary/5 p-5 text-left hover:bg-primary/10">
          <div className="flex items-center gap-2 font-semibold text-primary">
            <Smartphone className="h-4 w-4" />
            {pendingPaymentsCount} payment{pendingPaymentsCount !== 1 ? "s" : ""} waiting for you to verify
          </div>
          <p className="mt-1 text-sm text-muted-foreground">Buyers get their ticket SMS as soon as you approve.</p>
        </button>
      )}

      {pendingOrganizersCount > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
          <div className="flex items-center gap-2 text-amber-600 font-semibold mb-1">
            <AlertTriangle className="h-4 w-4" />
            {pendingOrganizersCount} Organiser{pendingOrganizersCount !== 1 ? "s" : ""} Awaiting Approval
          </div>
          <p className="text-sm text-muted-foreground">
            Review pending organiser accounts in the Organisers tab before they can publish events.
          </p>
        </div>
      )}

      {pending.length > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
          <div className="flex items-center gap-2 text-amber-600 font-semibold mb-3">
            <AlertTriangle className="h-4 w-4" />
            {pending.length} Payout{pending.length !== 1 ? "s" : ""} Awaiting Approval
          </div>
          <div className="space-y-2">
            {pending.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl bg-lilac/50 px-4 py-2.5"
              >
                <div>
                  <div className="text-sm font-medium">{p.organizerName}</div>
                  <div className="text-xs text-muted-foreground">{p.eventTitle}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-amber-700">{formatUGX(p.netAmount)}</div>
                  <div className="text-xs text-muted-foreground">{p.paymentMethod}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Section: Payouts ──────────────────────────────────────────────────────────

function PayoutsSection({
  payouts,
  onUpdateStatus,
}: {
  payouts: Payout[];
  onUpdateStatus: (id: string, status: PayoutStatus) => void;
}) {
  const [filter, setFilter] = useState<PayoutStatus | "all">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = filter === "all" ? payouts : payouts.filter((p) => p.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold mb-0.5">Payout Requests</h2>
          <p className="text-sm text-muted-foreground">Approve or reject organiser payout requests.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {(["all", "pending", "approved", "paid", "rejected"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`rounded-full px-3 py-1 text-xs font-medium border transition-all ${
                filter === s
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:border-white/30"
              }`}
            >
              {s === "all" ? "All" : STATUS_META[s].label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {filtered.length === 0 && (
          <div className="rounded-2xl border border-border bg-lilac/50 p-8 text-center text-muted-foreground text-sm">
            No payouts match this filter.
          </div>
        )}
        {filtered.map((p) => {
          const expanded = expandedId === p.id;
          return (
            <div
              key={p.id}
              className="rounded-2xl border border-border bg-lilac/50 overflow-hidden transition-all hover:bg-lilac"
            >
              <button
                className="w-full flex items-center justify-between px-5 py-4 text-left"
                onClick={() => setExpandedId(expanded ? null : p.id)}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">{p.organizerName}</div>
                    <div className="text-xs text-muted-foreground truncate">{p.eventTitle}</div>
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <div className="text-sm font-bold">{formatUGX(p.netAmount)}</div>
                    <div className="text-xs text-muted-foreground">{new Date(p.requestedAt).toLocaleDateString()}</div>
                  </div>
                  <StatusBadge status={p.status} />
                  {expanded ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
              </button>

              {expanded && (
                <div className="border-t border-border px-5 py-4 space-y-4 bg-card">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {[
                      ["Gross Amount", formatUGX(p.grossAmount)],
                      ["Platform Fee", formatUGX(p.platformFee)],
                      ["Net Payout", formatUGX(p.netAmount)],
                      ["Tickets Sold", p.ticketsSold.toString()],
                      ["Payment Method", p.paymentMethod],
                      ["Account / Number", p.paymentAccount],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <div className="text-xs text-muted-foreground mb-0.5">{k}</div>
                        <div className="text-sm font-medium">{v}</div>
                      </div>
                    ))}
                  </div>

                  {p.status === "pending" && (
                    <div className="flex gap-3 pt-1">
                      <button
                        id={`approve-payout-${p.id}`}
                        onClick={() => onUpdateStatus(p.id, "approved")}
                        className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-400 transition-colors"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Approve
                      </button>
                      <button
                        id={`reject-payout-${p.id}`}
                        onClick={() => onUpdateStatus(p.id, "rejected")}
                        className="flex items-center gap-1.5 rounded-xl bg-red-500/20 border border-red-500/40 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/30 transition-colors"
                      >
                        <XCircle className="h-4 w-4" /> Reject
                      </button>
                    </div>
                  )}
                  {p.status === "approved" && (
                    <div className="flex gap-3 pt-1">
                      <button
                        id={`mark-paid-payout-${p.id}`}
                        onClick={() => onUpdateStatus(p.id, "paid")}
                        className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-400 transition-colors"
                      >
                        <BadgeCheck className="h-4 w-4" /> Mark as Paid
                      </button>
                    </div>
                  )}
                  {(p.status === "paid" || p.status === "rejected") && (
                    <div className="text-xs text-muted-foreground">
                      Resolved {p.resolvedAt ? new Date(p.resolvedAt).toLocaleString() : "—"}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Section: Organizers ───────────────────────────────────────────────────────

function OrganizersSection({ organizers, onUpdateStatus }: { organizers: OrganizerRow[], onUpdateStatus: (id: string, status: "pending" | "approved" | "rejected") => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-0.5">Organisers</h2>
        <p className="text-sm text-muted-foreground">Lifetime earnings and pending payouts per organiser.</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-lilac/50 text-xs text-muted-foreground uppercase tracking-wide">
              <th className="px-4 py-3 text-left">Organiser</th>
              <th className="px-4 py-3 text-right">Events</th>
              <th className="px-4 py-3 text-right">Tickets</th>
              <th className="px-4 py-3 text-right">Gross</th>
              <th className="px-4 py-3 text-right">Platform Fee</th>
              <th className="px-4 py-3 text-right">Net Payout</th>
              <th className="px-4 py-3 text-right">Pending</th>
              <th className="px-4 py-3 text-center">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {organizers.map((o, i) => (
              <tr
                key={o.id}
                className={`border-b border-border/60 transition-colors hover:bg-lilac ${
                  i % 2 === 0 ? "bg-transparent" : "bg-lilac/30"
                }`}
              >
                <td className="px-4 py-3">
                  <div className="font-medium">{o.name}</div>
                  <div className="text-xs text-muted-foreground">{o.email}</div>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{o.totalEvents}</td>
                <td className="px-4 py-3 text-right tabular-nums">{o.totalTicketsSold}</td>
                <td className="px-4 py-3 text-right tabular-nums font-medium">{formatUGX(o.totalGross)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-red-600">{formatUGX(o.totalFees)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-emerald-600 font-semibold">
                  {formatUGX(o.totalNet)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {o.pendingPayout > 0 ? (
                    <span className="text-amber-600 font-semibold">{formatUGX(o.pendingPayout)}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      o.approvalStatus === "approved"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
                        : o.approvalStatus === "rejected"
                        ? "border-red-500/30 bg-red-500/10 text-red-600"
                        : "border-yellow-500/30 bg-yellow-500/10 text-amber-600"
                    }`}
                  >
                    {o.approvalStatus}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {o.approvalStatus === "pending" && (
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => onUpdateStatus(o.id, "approved")}
                        className="rounded-lg bg-emerald-500/20 px-2 py-1 text-xs font-semibold text-emerald-600 hover:bg-emerald-500/30"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => onUpdateStatus(o.id, "rejected")}
                        className="rounded-lg bg-red-500/20 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-500/30"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                  {o.approvalStatus === "rejected" && (
                    <button
                      onClick={() => onUpdateStatus(o.id, "approved")}
                      className="rounded-lg bg-emerald-500/20 px-2 py-1 text-xs font-semibold text-emerald-600 hover:bg-emerald-500/30"
                    >
                      Approve
                    </button>
                  )}
                  {o.approvalStatus === "approved" && (
                    <button
                      onClick={() => onUpdateStatus(o.id, "rejected")}
                      className="rounded-lg bg-red-500/20 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-500/30"
                    >
                      Revoke
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Section: Orders ───────────────────────────────────────────────────────────

function OrdersSection({ orders }: { orders: PlatformOrder[] }) {
  const ORDER_STATUS_COLOR: Record<string, string> = {
    confirmed: "text-emerald-700 bg-emerald-500/10 border-emerald-500/30",
    pending: "text-amber-700 bg-amber-500/10 border-amber-500/30",
    rejected: "text-red-700 bg-red-500/10 border-red-500/30",
    cancelled: "text-muted-foreground bg-muted border-border",
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-0.5">Platform Orders</h2>
        <p className="text-sm text-muted-foreground">All ticket purchases across the platform.</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-lilac/50 text-xs text-muted-foreground uppercase tracking-wide">
              <th className="px-4 py-3 text-left">Order</th>
              <th className="px-4 py-3 text-left">Event / Organiser</th>
              <th className="px-4 py-3 text-right">Tier</th>
              <th className="px-4 py-3 text-right">Qty</th>
              <th className="px-4 py-3 text-right">Gross</th>
              <th className="px-4 py-3 text-right">Platform Fee</th>
              <th className="px-4 py-3 text-right">Net</th>
              <th className="px-4 py-3 text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o, i) => (
              <tr
                key={o.id}
                className={`border-b border-border/60 transition-colors hover:bg-lilac ${
                  i % 2 === 0 ? "bg-transparent" : "bg-lilac/30"
                }`}
              >
                <td className="px-4 py-3">
                  <div className="font-medium text-xs font-mono text-muted-foreground">{o.id.slice(0, 8).toUpperCase()}</div>
                  <div className="text-xs text-muted-foreground">{o.buyerName} {o.buyerPhone ? `(${o.buyerPhone})` : ""}</div>
                  <div className="text-xs text-muted-foreground/60">{new Date(o.purchasedAt).toLocaleDateString()}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium">{o.eventTitle}</div>
                  <div className="text-xs text-muted-foreground">{o.organizerName}</div>
                </td>
                <td className="px-4 py-3 text-right">{o.ticketTier}</td>
                <td className="px-4 py-3 text-right tabular-nums">{o.qty}</td>
                <td className="px-4 py-3 text-right tabular-nums font-medium">{formatUGX(o.totalGross)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-primary">{formatUGX(o.platformFee)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-emerald-600 font-semibold">
                  {formatUGX(o.organizerNet)}
                </td>
                <td className="px-4 py-3 text-center">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${ORDER_STATUS_COLOR[o.status]}`}
                  >
                    {o.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Section: Promo Codes ─────────────────────────────────────────────────────

function PromoCodesSection() {
  const [codes, setCodes] = useState<PromoCode[]>([]);
  const [events, setEvents] = useState<PromoEvent[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    eventId: "",
    code: "",
    type: "percent" as "percent" | "flat",
    value: "",
    maxUses: "",
    expiresAt: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([getPromoCodes(), getPromoEvents()])
      .then(([promoCodes, promoEvents]) => {
        setCodes(promoCodes);
        setEvents(promoEvents);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load promo codes."))
      .finally(() => setLoading(false));
  }, []);

  const refreshCodes = async () => {
    setCodes(await getPromoCodes());
  };

  const toggleActive = async (id: string) => {
    const code = codes.find((c) => c.id === id);
    if (!code) return;
    await updatePromoCode(id, { active: !code.active });
    await refreshCodes();
  };

  const deleteCode = async (id: string) => {
    await deletePromoCode(id);
    await refreshCodes();
  };

  const handleCreate = async () => {
    setError("");
    if (!form.eventId) return setError("Select an event for this promo code.");
    if (!form.code.trim()) return setError("Code is required.");
    if (!form.value || isNaN(Number(form.value))) return setError("Value must be a number.");
    if (form.type === "percent" && (Number(form.value) <= 0 || Number(form.value) > 100))
      return setError("Percentage must be 1–100.");

    const exists = codes.some((c) =>
      c.eventId === form.eventId && c.code.toLowerCase() === form.code.trim().toLowerCase()
    );
    if (exists) return setError("This event already has a promo code with that name.");

    await createPromoCode({
      eventId: form.eventId,
      code: form.code.trim().toUpperCase(),
      type: form.type,
      value: Number(form.value),
      maxUses: form.maxUses ? Number(form.maxUses) : null,
      expiresAt: form.expiresAt || null,
    });

    await refreshCodes();
    setForm({ eventId: "", code: "", type: "percent", value: "", maxUses: "", expiresAt: "" });
    setShowForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-xl font-bold mb-0.5">Promo Codes</h2>
          <p className="text-sm text-muted-foreground">Create event-specific discount codes for buyers.</p>
        </div>
        <button
          id="create-promo-code-btn"
          onClick={() => setShowForm((v) => !v)}
          className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <Plus className="h-4 w-4" />
          New Code
        </button>
      </div>

      {showForm && (
        <div className="rounded-2xl border border-violet-500/40 bg-violet-500/5 p-5 space-y-4">
          <div className="font-semibold text-sm text-violet-300">Create Promo Code</div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">Event *</label>
              <select
                id="promo-event-select"
                value={form.eventId}
                onChange={(e) => setForm((f) => ({ ...f, eventId: e.target.value }))}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:border-primary"
              >
                <option value="">Select event</option>
                {events.map((event) => (
                  <option key={event.id} value={event.id}>{event.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">Code *</label>
              <input
                id="promo-code-input"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                placeholder="e.g. SUMMER20"
                className="w-full rounded-xl border border-border bg-lilac/50 px-3 py-2 text-sm focus:outline-none focus:border-primary uppercase font-mono tracking-wider"
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">Discount Type</label>
              <select
                id="promo-type-select"
                value={form.type}
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as "percent" | "flat" }))}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:border-primary"
              >
                <option value="percent">Percentage (%)</option>
                <option value="flat">Flat Amount (UGX)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                {form.type === "percent" ? "Discount %" : "Discount (UGX)"} *
              </label>
              <input
                id="promo-value-input"
                type="number"
                value={form.value}
                onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
                placeholder={form.type === "percent" ? "10" : "5000"}
                min="1"
                className="w-full rounded-xl border border-border bg-lilac/50 px-3 py-2 text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">Max Uses (blank = unlimited)</label>
              <input
                id="promo-maxuses-input"
                type="number"
                value={form.maxUses}
                onChange={(e) => setForm((f) => ({ ...f, maxUses: e.target.value }))}
                placeholder="100"
                min="1"
                className="w-full rounded-xl border border-border bg-lilac/50 px-3 py-2 text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">Expiry Date (optional)</label>
              <input
                id="promo-expires-input"
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                className="w-full rounded-xl border border-border bg-lilac/50 px-3 py-2 text-sm focus:outline-none focus:border-primary"
              />
            </div>
          </div>
          {error && <div className="text-xs text-red-600">{error}</div>}
          <div className="flex gap-3">
            <button
              id="save-promo-btn"
              onClick={handleCreate}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Create Code
            </button>
            <button
              onClick={() => { setShowForm(false); setError(""); }}
              className="rounded-xl border border-border px-4 py-2 text-sm hover:bg-lilac transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {loading && (
          <div className="rounded-2xl border border-border bg-lilac/50 p-8 text-center text-muted-foreground text-sm">
            Loading promo codes...
          </div>
        )}
        {!loading && codes.length === 0 && (
          <div className="rounded-2xl border border-border bg-lilac/50 p-8 text-center text-muted-foreground text-sm">
            No promo codes yet. Create one above.
          </div>
        )}
        {codes.map((c) => {
          const exhausted = c.maxUses !== null && c.usedCount >= c.maxUses;
          const expired = c.expiresAt ? new Date(c.expiresAt) < new Date() : false;
          const effective = c.active && !exhausted && !expired;

          return (
            <div
              key={c.id}
              className={`flex items-center justify-between rounded-2xl border px-5 py-4 transition-all ${
                effective
                  ? "border-border bg-lilac/50"
                  : "border-border/60 bg-lilac/30 opacity-60"
              }`}
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="font-mono font-bold tracking-widest text-sm text-violet-300 bg-violet-500/10 border border-violet-500/30 rounded-lg px-2.5 py-1">
                  {c.code}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium">
                    {c.type === "percent" ? `${c.value}% off` : `${formatUGX(c.value)} off`}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {c.eventTitle} ·{" "}
                    {c.usedCount} used
                    {c.maxUses !== null ? ` / ${c.maxUses} max` : " · unlimited"}
                    {c.expiresAt ? ` · expires ${c.expiresAt}` : ""}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {(exhausted || expired) && (
                  <span className="text-xs text-muted-foreground">{exhausted ? "Exhausted" : "Expired"}</span>
                )}
                <button
                  id={`toggle-promo-${c.id}`}
                  onClick={() => toggleActive(c.id)}
                  title={c.active ? "Disable" : "Enable"}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  {c.active ? (
                    <ToggleRight className="h-6 w-6 text-emerald-600" />
                  ) : (
                    <ToggleLeft className="h-6 w-6" />
                  )}
                </button>
                <button
                  id={`delete-promo-${c.id}`}
                  onClick={() => deleteCode(c.id)}
                  title="Delete"
                  className="text-muted-foreground hover:text-red-600 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Section: Events ───────────────────────────────────────────────────────────

function EventsSection({ events, onDeleteEvent }: { events: AdminEvent[], onDeleteEvent: (id: string) => void }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-0.5">Platform Events</h2>
        <p className="text-sm text-muted-foreground">Manage all events listed on the platform.</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-lilac/50 text-xs text-muted-foreground uppercase tracking-wide">
              <th className="px-4 py-3 text-left">Event</th>
              <th className="px-4 py-3 text-left">Organiser</th>
              <th className="px-4 py-3 text-left">Date</th>
              <th className="px-4 py-3 text-left">Created At</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e, i) => (
              <tr
                key={e.id}
                className={`border-b border-border/60 transition-colors hover:bg-lilac ${
                  i % 2 === 0 ? "bg-transparent" : "bg-lilac/30"
                }`}
              >
                <td className="px-4 py-3 font-medium">{e.title}</td>
                <td className="px-4 py-3 text-muted-foreground">{e.organizerName}</td>
                <td className="px-4 py-3 text-muted-foreground">{new Date(e.date).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-muted-foreground">{new Date(e.createdAt).toLocaleDateString()}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => {
                      if (confirm("Are you sure you want to delete this event? This action cannot be undone.")) {
                        onDeleteEvent(e.id);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/20 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {events.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  No events found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Section: Settings ─────────────────────────────────────────────────────────

function SettingsSection({
  initialSettings,
  onSettingsUpdated,
}: {
  initialSettings: PlatformSettings | null;
  onSettingsUpdated: (s: PlatformSettings) => void;
}) {
  const [platSettings, setPlatSettings] = useState<PlatformSettings | null>(initialSettings);
  const [platSaved, setPlatSaved] = useState(false);
  const [platSaving, setPlatSaving] = useState(false);

  useEffect(() => {
    setPlatSettings(initialSettings);
  }, [initialSettings]);

  // Fees are fixed in the database pricing functions (5% + UGX 500 per ticket).
  const samplePrice = 100_000;
  const sampleFee = Math.ceil((samplePrice + COMMISSION_FLAT_UGX) / (1 - COMMISSION_PERCENT)) - samplePrice;

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold mb-0.5">Settings</h2>
        <p className="text-sm text-muted-foreground">Fees, maintenance mode and the ticket SMS.</p>
      </div>

      <div className="rounded-2xl border border-border bg-lilac/50 p-6">
        <h3 className="font-semibold text-lg">Platform fee</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {Math.round(COMMISSION_PERCENT * 100)}% + {formatUGX(COMMISSION_FLAT_UGX)} per ticket. Each event chooses whether the buyer or the organiser pays it.
        </p>
        <div className="mt-4 space-y-2 rounded-xl border border-border p-4 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">Ticket price</span><span className="tabular-nums">{formatUGX(samplePrice)}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Service fee</span><span className="tabular-nums">{formatUGX(sampleFee)}</span></div>
          <div className="flex justify-between font-semibold"><span>Buyer pays (if buyer covers fee)</span><span className="tabular-nums">{formatUGX(samplePrice + sampleFee)}</span></div>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-lilac/50 p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-lg">Additional Platform Settings</h3>
            <p className="text-sm text-muted-foreground mt-0.5">Manage global platform behaviour and notifications.</p>
          </div>
        </div>
        
        {platSettings ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between rounded-xl border border-border bg-lilac/50 p-4">
              <div>
                <label className="font-medium text-sm">Maintenance Mode</label>
                <p className="text-xs text-muted-foreground mt-0.5">When active, the public site is disabled for all users except admins.</p>
              </div>
              <button
                onClick={() => setPlatSettings(s => s ? { ...s, maintenanceMode: !s.maintenanceMode } : s)}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                {platSettings.maintenanceMode ? (
                  <ToggleRight className="h-8 w-8 text-red-500" />
                ) : (
                  <ToggleLeft className="h-8 w-8" />
                )}
              </button>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Global Refund Policy</label>
              <p className="text-xs text-muted-foreground mb-3">Displayed to buyers during checkout and on their tickets.</p>
              <textarea
                value={platSettings.refundPolicy}
                onChange={(e) => setPlatSettings(s => s ? { ...s, refundPolicy: e.target.value } : s)}
                placeholder="e.g. All sales are final. No refunds unless the event is cancelled."
                className="w-full rounded-xl border border-border bg-lilac/50 px-4 py-3 text-sm focus:outline-none focus:border-primary min-h-[80px] resize-y"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Support SLA (Hours)</label>
              <p className="text-xs text-muted-foreground mb-3">The expected maximum response time for organiser support queries.</p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  value={platSettings.slaHours}
                  onChange={(e) => setPlatSettings(s => s ? { ...s, slaHours: parseInt(e.target.value) || 24 } : s)}
                  className="w-24 rounded-xl border border-border bg-lilac/50 px-3 py-2 text-sm focus:outline-none focus:border-primary"
                />
                <span className="text-sm text-muted-foreground">hours</span>
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t border-border">
              <h4 className="font-medium text-sm">Ticket SMS</h4>
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">Message sent when a payment is approved. The download link and order reference are added automatically.</label>
                <textarea
                  value={platSettings.smsTemplate}
                  onChange={(e) => setPlatSettings(s => s ? { ...s, smsTemplate: e.target.value } : s)}
                  className="w-full rounded-xl border border-border bg-lilac/50 px-4 py-3 text-sm focus:outline-none focus:border-primary min-h-[60px] resize-y"
                />
                <p className="text-xs text-muted-foreground mt-1.5">You can use {'{{eventName}}'}, {'{{userName}}'} and {'{{ticketTier}}'}. Keep it short: SMS is charged per 160 characters.</p>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-4">
              <button
                onClick={async () => {
                  if (!platSettings) return;
                  setPlatSaving(true);
                  try {
                    const supabase = getSupabaseBrowserClient();
                    const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
                    const accessToken = data.session?.access_token;
                    if (accessToken) {
                      await updatePlatformSettings({ data: { accessToken, settings: platSettings } });
                      onSettingsUpdated(platSettings);
                      setPlatSaved(true);
                      setTimeout(() => setPlatSaved(false), 3000);
                    }
                  } catch (e) {
                    alert(e instanceof Error ? e.message : "Settings couldn't be saved.");
                  } finally {
                    setPlatSaving(false);
                  }
                }}
                disabled={platSaving}
                className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                {platSaving ? "Saving..." : "Save Platform Settings"}
              </button>
              {platSaved && (
                <span className="text-xs text-emerald-600 font-medium animate-fade-in">
                  ✓ Saved successfully
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">Loading settings...</div>
        )}
      </div>
    </div>
  );
}

// ─── Main AdminPage ────────────────────────────────────────────────────────────

function PaymentVerificationSection({ onChanged }: { onChanged: () => void }) {
  const [items, setItems] = useState<ManualVerificationItem[]>([]);
  const [status, setStatus] = useState("pending");
  const [provider, setProvider] = useState("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedTransactionId, setCopiedTransactionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
    const accessToken = data.session?.access_token;
    if (!accessToken) throw new Error("Admin session missing. Please sign in again.");
    const result = await getAdminPaymentVerifications({ data: { accessToken, status, provider, search } });
    setItems(result);
    setError(null);
  }, [status, provider, search]);

  useEffect(() => {
    load().catch((e) => setError(e instanceof Error ? e.message : "Could not load payment submissions."));
  }, [load]);

  const perform = async (item: ManualVerificationItem, action: "approve" | "reject" | "resend") => {
    let reason = "";
    if (action === "approve" && !window.confirm(`Approve UGX ${item.total.toLocaleString()} from ${item.buyerName}? Tickets will be issued and the download link texted to ${item.buyerPhone}.`)) return;
    if (action === "reject") {
      reason = window.prompt("Enter the reason for rejecting this payment:", "Transaction could not be verified")?.trim() || "";
      if (!reason) return;
    }
    setBusyId(item.id);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      const accessToken = data.session?.access_token;
      if (!accessToken) throw new Error("Admin session missing. Please sign in again.");
      if (action === "approve") {
        const res = await approveAdminPayment({ data: { accessToken, orderId: item.id } });
        setNotice(res.smsStatus.sent ? `Approved. ${res.smsStatus.message}` : `Approved, but the SMS failed: ${res.smsStatus.message} Use "Resend ticket SMS" to retry.`);
      }
      if (action === "reject") {
        await rejectAdminPayment({ data: { accessToken, orderId: item.id, reason, notifyCustomer: true } });
        setNotice("Payment rejected and the buyer notified by SMS.");
      }
      if (action === "resend") {
        const res = await resendAdminTicketNotifications({ data: { accessToken, orderId: item.id } });
        setNotice(res.sms.sent ? "Ticket SMS sent again." : `SMS failed: ${res.sms.message}`);
      }
      await load();
      // Keep Orders, Overview and the badge counts in step with the decision just made.
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not ${action} payment.`);
    } finally {
      setBusyId(null);
    }
  };

  const copyTransactionId = async (transactionId: string) => {
    try {
      await navigator.clipboard.writeText(transactionId);
      setCopiedTransactionId(transactionId);
      window.setTimeout(() => setCopiedTransactionId((current) => current === transactionId ? null : current), 1800);
    } catch {
      setError("Could not copy the transaction ID. Please select and copy it manually.");
    }
  };

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Payment Verification</h1>
        <p className="mt-1 text-sm text-muted-foreground">Match the submitted transaction ID against your MTN or Airtel statement before approving.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_180px_180px]">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search transaction ID, order, name, phone or event" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option value="pending">Awaiting verification</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All statuses</option>
        </select>
        <select value={provider} onChange={(e) => setProvider(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option value="all">All networks</option><option value="mtn">MTN MoMo</option><option value="airtel">Airtel Money</option>
        </select>
      </div>
      {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">{notice}</div>}
      {items.length === 0 ? <div className="rounded-xl border border-border p-8 text-center text-sm text-muted-foreground">No payment submissions match these filters.</div> : (
        <div className="space-y-3">
          {items.map((item) => {
            const pending = ["payment_submitted", "pending", "pending_payment"].includes(item.status);
            return <article key={item.id} className="rounded-xl border border-border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><div className="font-semibold">{item.eventTitle}</div><div className="mt-1 text-sm text-muted-foreground">{item.buyerName} <span aria-hidden>|</span> <a href={`tel:${item.buyerPhone}`} className="underline">{item.buyerPhone}</a></div></div>
                <div className="text-right"><div className="font-bold">{formatUGX(item.total)}</div><div className="text-xs text-muted-foreground">{item.paymentMethod} · {new Date(item.createdAt).toLocaleString()}</div></div>
              </div>
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 sm:col-span-2 lg:col-span-4"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Transaction ID / Reference — match against mobile money receipt</div><div className="mt-1 flex flex-wrap items-center justify-between gap-2"><span className="break-all font-mono text-lg font-bold tracking-wide">{item.transactionId || "—"}</span>{item.transactionId && <button type="button" onClick={() => copyTransactionId(item.transactionId)} className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted" aria-label="Copy transaction ID">{copiedTransactionId === item.transactionId ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}{copiedTransactionId === item.transactionId ? "Copied" : "Copy ID"}</button>}</div></div>
                <div><div className="text-xs text-muted-foreground">Merchant Code</div><div>{item.merchantCode || "—"}</div></div>
                <div><div className="text-xs text-muted-foreground">Tickets</div><div>{item.ticketTier} × {item.qty}</div></div>
                <div><div className="text-xs text-muted-foreground">Status</div><div className="capitalize">{item.status.replaceAll("_", " ")}</div></div>
              </div>
              {item.isDuplicateTx && <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0" />Duplicate transaction ID appears on another order. Verify carefully before approving.</div>}
              {item.rejectionReason && <div className="mt-3 text-sm text-destructive">Rejection reason: {item.rejectionReason}</div>}
              <div className="mt-4 flex flex-wrap gap-2">
                {pending && <>
                  <button disabled={busyId === item.id} onClick={() => perform(item, "approve")} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve & issue tickets</button>
                  <button disabled={busyId === item.id} onClick={() => perform(item, "reject")} className="rounded-lg border border-destructive/40 px-3 py-2 text-sm font-semibold text-destructive disabled:opacity-50">Reject</button>
                </>}
                {!pending && ["paid", "payment_approved"].includes(item.status) && <button disabled={busyId === item.id} onClick={() => perform(item, "resend")} className="rounded-lg border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50">Resend ticket SMS</button>}
                <div className="mt-3 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                  <div>Ticket PDF: <span className="font-medium text-foreground">{item.ticketGenerationStatus}</span>{item.ticketGenerationError ? ` · ${item.ticketGenerationError}` : ""}</div>
                  <div>Ticket SMS: <span className="font-medium text-foreground">{item.smsSentAt ? `sent ${new Date(item.smsSentAt).toLocaleString()}` : item.smsDeliveryStatus}</span></div>
                  {item.smsError && <div className="text-destructive sm:col-span-2">SMS error: {item.smsError}</div>}
                  {item.verifiedAt && <div>Approved: {new Date(item.verifiedAt).toLocaleString()}</div>}
                  <div>Order number: <span className="font-mono">{item.id.slice(0, 8).toUpperCase()}</span></div>
                  {item.ticketNumbers.length > 0 && <div className="sm:col-span-2">Ticket number(s): <span className="font-mono">{item.ticketNumbers.join(", ")}</span></div>}
                </div>
              </div>
            </article>;
          })}
        </div>
      )}
    </section>
  );
}

function AdminPage() {
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [organizers, setOrganizers] = useState<OrganizerRow[]>([]);
  const [orders, setOrders] = useState<PlatformOrder[]>([]);
  const [adminEvents, setAdminEvents] = useState<AdminEvent[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reloadAll = useCallback(() => {
    const load = async () => {
      const supabase = getSupabaseBrowserClient();
      const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      const accessToken = data.session?.access_token;
      if (!accessToken) throw new Error("Admin session is missing. Please sign in again.");

      return Promise.all([
        getAdminPayouts({ data: { accessToken } }),
        getAdminOrganizers({ data: { accessToken } }),
        getAdminOrders({ data: { accessToken } }),
        getAdminEvents({ data: { accessToken } }),
        getPlatformSettings({ data: { accessToken } }),
      ]);
    };

    load()
      .then(([payoutsRes, organizersRes, ordersRes, eventsRes, settingsRes]) => {
        setPayouts(payoutsRes);
        setOrganizers(organizersRes);
        setOrders(ordersRes);
        setAdminEvents(eventsRes);
        setPlatformSettings(settingsRes);
      })
      .catch((err) => {
        console.error("Failed to load admin data", err);
        setLoadError(err instanceof Error ? err.message : "Failed to load admin data.");
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  const stats: AdminStats = {
    ...computeAdminStats(payouts, orders),
    totalOrganizers: organizers.length,
    totalEvents: adminEvents.length,
  };
  const pendingPaymentsCount = orders.filter((o) => o.status === "pending").length;

  const handleUpdatePayoutStatus = useCallback(
    async (id: string, status: PayoutStatus) => {
      try {
        const supabase = getSupabaseBrowserClient();
        const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
        const accessToken = data.session?.access_token;
        if (!accessToken) throw new Error("Admin session missing.");

        await updateAdminPayout({ data: { accessToken, payoutId: id, status } });
        setPayouts((prev) =>
          prev.map((p) =>
            p.id === id
              ? { ...p, status, resolvedAt: status !== "pending" ? new Date().toISOString() : null }
              : p,
          )
        );
      } catch (err) {
        console.error("Failed to update payout", err);
        alert("Failed to update payout status.");
      }
    },
    [],
  );

  const handleOrganizerStatusUpdate = useCallback(
    async (id: string, status: "pending" | "approved" | "rejected") => {
      try {
        const supabase = getSupabaseBrowserClient();
        const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
        const accessToken = data.session?.access_token;
        if (!accessToken) throw new Error("Admin session missing.");

        await updateOrganizerStatus({ data: { accessToken, organizerId: id, status } });
        setOrganizers((prev) =>
          prev.map((o) => (o.id === id ? { ...o, approvalStatus: status } : o))
        );
      } catch (err) {
        console.error("Failed to update organizer status", err);
        alert("Failed to update organizer status.");
      }
    },
    [],
  );

  const handleDeleteEvent = useCallback(
    async (id: string) => {
      try {
        const supabase = getSupabaseBrowserClient();
        const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
        const accessToken = data.session?.access_token;
        if (!accessToken) throw new Error("Admin session missing.");

        let result = await deleteAdminEvent({ data: { accessToken, eventId: id } });
        if (!result.ok) {
          const ordersText = `${result.orders} order${result.orders === 1 ? "" : "s"}`;
          const ticketsText = `${result.tickets} ticket${result.tickets === 1 ? "" : "s"}`;
          const confirmed = window.confirm(
            `This event has ${ordersText} and ${ticketsText}.\n\n` +
            `Deleting it also permanently deletes those orders, tickets and payment records. ` +
            `Anyone holding these tickets won't be able to get in.\n\nDelete the event and its orders?`,
          );
          if (!confirmed) return;
          result = await deleteAdminEvent({ data: { accessToken, eventId: id, force: true } });
        }
        if (result.ok) setAdminEvents((prev) => prev.filter((e) => e.id !== id));
      } catch (err) {
        console.error("Failed to delete event", err);
        alert(err instanceof Error ? `Couldn't delete the event: ${err.message}` : "Couldn't delete the event.");
      }
    },
    [],
  );

  const pendingCount = payouts.filter((p) => p.status === "pending").length;
  const pendingOrganizersCount = organizers.filter((o) => o.approvalStatus === "pending").length;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground text-sm">
        Loading admin console...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-center">
        <div>
          <h1 className="text-xl font-semibold">Admin console locked</h1>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">{loadError}</p>
          <a href="/admin/login" className="mt-5 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Sign in again
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Admin header */}
      <div className="border-b border-border bg-card backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="" className="h-9 w-9 rounded-xl" />
            <div>
              <div className="font-bold text-sm leading-none">Buzzket Admin</div>
              <div className="text-xs text-muted-foreground mt-0.5">Support WhatsApp {SUPPORT_PHONE_DISPLAY}</div>
            </div>
          </div>
          <a
            href="/"
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            ← Back to site
          </a>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8">
        <div className="flex flex-col gap-8 lg:flex-row">
          {/* Sidebar */}
          <aside className="lg:w-56 shrink-0">
            <nav className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible pb-2 lg:pb-0">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  id={`admin-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all whitespace-nowrap relative ${
                    activeTab === tab.id
                      ? "bg-primary/15 text-primary border border-primary/30"
                      : "text-muted-foreground hover:bg-lilac hover:text-foreground"
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                  {tab.id === "payments" && pendingPaymentsCount > 0 && (
                    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-cta text-[10px] font-bold text-cta-foreground px-1">
                      {pendingPaymentsCount}
                    </span>
                  )}
                  {tab.id === "payouts" && pendingCount > 0 && (
                    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 text-[10px] font-bold text-black px-1">
                      {pendingCount}
                    </span>
                  )}
                  {tab.id === "organizers" && pendingOrganizersCount > 0 && (
                    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 text-[10px] font-bold text-black px-1">
                      {pendingOrganizersCount}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </aside>

          {/* Main content */}
          <main className="flex-1 min-w-0">
            {activeTab === "overview" && (
              <OverviewSection
                stats={stats}
                payouts={payouts}
                pendingOrganizersCount={pendingOrganizersCount}
                pendingPaymentsCount={pendingPaymentsCount}
                onOpenPayments={() => setActiveTab("payments")}
              />
            )}
            {activeTab === "payments" && <PaymentVerificationSection onChanged={reloadAll} />}
            {activeTab === "events" && (
              <EventsSection events={adminEvents} onDeleteEvent={handleDeleteEvent} />
            )}
            {activeTab === "payouts" && (
              <PayoutsSection payouts={payouts} onUpdateStatus={handleUpdatePayoutStatus} />
            )}
            {activeTab === "organizers" && <OrganizersSection organizers={organizers} onUpdateStatus={handleOrganizerStatusUpdate} />}
            {activeTab === "orders" && <OrdersSection orders={orders} />}
            {activeTab === "promos" && <PromoCodesSection />}
            {activeTab === "settings" && <SettingsSection initialSettings={platformSettings} onSettingsUpdated={setPlatformSettings} />}
          </main>
        </div>
      </div>
    </div>
  );
}
