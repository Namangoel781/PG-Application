"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { OrgBadge } from "@/components/ui/Misc";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "▦" },
  { href: "/properties", label: "Properties", icon: "▤" },
  { href: "/tenants", label: "Tenants", icon: "◍" },
  { href: "/leads", label: "Lead Center", icon: "◈" },
  { href: "/agreements", label: "Agreements", icon: "▤" },
  { href: "/billing", label: "Billing", icon: "₹" },
  { href: "/expenses", label: "Expenses", icon: "❖" },
  { href: "/complaints", label: "Complaints", icon: "!" },
  { href: "/announcements", label: "Announcements", icon: "✦" },
  { href: "/reports", label: "Reports", icon: "▪" },
  { href: "/settings", label: "Settings", icon: "⚙", ownerOnly: true },
];

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  const { me, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace("/login");
    else if (me.role === "super_admin") router.replace("/admin");
  }, [me, loading, router]);

  if (loading || !me) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-ink-3">Loading…</div>;
  }

  const isManager = me.role === "property_manager";
  const nav = NAV.filter((n) => !(n.ownerOnly && isManager));

  return (
    <div className="flex min-h-screen bg-bg/40">
      {/* Sidebar (212px) */}
      <aside className="hidden w-[212px] shrink-0 flex-col border-r border-line bg-surface md:flex">
        <div className="border-b border-line px-5 py-4">
          <OrgBadge name={me.role === "property_manager" ? "Manager view" : "My PG"} />
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {nav.map((n) => {
            const active = pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition-all duration-200 ${
                  active
                    ? "bg-accent-soft text-accent-deep shadow-sm"
                    : "text-ink-2 hover:bg-bg hover:text-ink"
                }`}
              >
                <span className="w-4 text-center text-base">{n.icon}</span>
                <span className="flex-1">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-line p-4 bg-bg/20">
          <div className="mb-2 truncate text-xs font-semibold text-ink-2">{me.full_name}</div>
          <button
            onClick={logout}
            className="text-xs font-semibold text-crit-text hover:underline transition-colors"
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 md:hidden">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-2 hover:bg-bg hover:text-ink focus:outline-none"
              aria-label="Open menu"
            >
              ☰
            </button>
            <OrgBadge name={me.role === "property_manager" ? "Manager view" : "My PG"} />
          </div>
          <button onClick={logout} className="text-xs font-semibold text-crit-text">
            Sign out
          </button>
        </div>

        {/* Mobile drawer overlay */}
        {mobileOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm md:hidden animate-fade-in"
            onClick={() => setMobileOpen(false)}
          >
            <div
              className="w-[240px] h-full bg-surface border-r border-line flex flex-col animate-slide-in shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-line px-4 py-4">
                <OrgBadge name={me.role === "property_manager" ? "Manager view" : "My PG"} />
                <button
                  onClick={() => setMobileOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink-3 hover:text-ink"
                  aria-label="Close menu"
                >
                  ✕
                </button>
              </div>
              <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
                {nav.map((n) => {
                  const active = pathname.startsWith(n.href);
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition-all duration-200 ${
                        active
                          ? "bg-accent-soft text-accent-deep shadow-sm"
                          : "text-ink-2 hover:bg-bg hover:text-ink"
                      }`}
                    >
                      <span className="w-4 text-center text-base">{n.icon}</span>
                      <span className="flex-1">{n.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="border-t border-line p-4 bg-bg/50">
                <div className="mb-2 truncate text-xs font-semibold text-ink-2">{me.full_name}</div>
                <button
                  onClick={logout}
                  className="text-xs font-semibold text-crit-text hover:underline"
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 md:p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
