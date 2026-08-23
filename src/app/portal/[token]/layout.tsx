"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { OrgBadge } from "@/components/ui/Misc";

interface TenantProfile {
  tenant_id: string;
  full_name: string;
  phone: string;
  photo_url?: string | null;
  property_name: string | null;
  room_number: string | null;
  bed_label: string | null;
  agreed_rent_paise: number;
  deposit_paise: number;
  join_date: string;
  status: string;
  has_meals?: boolean;
  has_visitors?: boolean;
}

import { useState } from "react";

export default function TenantPortalLayout({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const pathname = usePathname();
  const token = params.token as string;
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data: profile, isLoading } = useQuery({
    queryKey: ["portal-me", token],
    queryFn: () => api<TenantProfile>(`/portal/${token}/me`),
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-ink-3">
        Loading Portal…
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-crit-text">
        Invalid Portal Link. Please contact your PG manager.
      </div>
    );
  }

  const nav = [
    { href: `/portal/${token}`, label: "Portal Home", icon: "🏠" },
    { href: `/portal/${token}/meals`, label: "Meals & Mess", icon: "🍽️" },
    { href: `/portal/${token}/visitors`, label: "Visitor Passes", icon: "👥" },
    { href: `/portal/${token}/history`, label: "Payment History", icon: "₹" },
    { href: `/portal/${token}/agreement`, label: "Rent Agreement", icon: "📄" },
    { href: `/portal/${token}/complaints`, label: "Complaints", icon: "🛠" },
    { href: `/portal/${token}/announcements`, label: "Announcements", icon: "📣" },
  ];

  return (
    <div className="flex min-h-screen bg-bg/30">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[212px] shrink-0 flex-col border-r border-line bg-surface md:flex">
        <div className="flex h-14 items-center border-b border-line px-4">
          <OrgBadge name={profile.property_name ?? "Resident Portal"} />
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {nav.map((n) => {
            const active = pathname === n.href;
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
        <div className="border-t border-line p-3.5 flex items-center gap-3 bg-bg/40">
          {profile.photo_url ? (
            <img
              src={profile.photo_url}
              alt={profile.full_name}
              className="h-8 w-8 rounded-full object-cover border border-line shrink-0"
            />
          ) : (
            <div className="h-8 w-8 rounded-full bg-accent-soft text-accent-deep font-bold flex items-center justify-center text-xs shrink-0">
              {profile.full_name.charAt(0)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-bold text-ink">{profile.full_name}</div>
            <div className="text-[10px] text-ink-3 truncate">
              {profile.room_number ? `Room ${profile.room_number}` : "Resident"} {profile.bed_label ? `· Bed ${profile.bed_label}` : ""}
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Unified Top Navigation Bar */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/95 px-4 md:px-6 backdrop-blur-md">
          {/* Left: Mobile Toggle / Desktop Breadcrumb */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-2 hover:bg-bg hover:text-ink focus:outline-none md:hidden"
              aria-label="Open menu"
            >
              ☰
            </button>
            <div className="md:hidden">
              <OrgBadge name={profile.property_name ?? "Resident Portal"} />
            </div>

            <div className="hidden md:flex items-center gap-2 text-xs font-semibold text-ink-2 bg-bg px-2.5 py-1 rounded-lg border border-line">
              <span>🏠</span>
              <span>{profile.property_name || "PG Accommodation"}</span>
              <span className="text-ink-3">/</span>
              <span className="font-bold text-ink">
                {profile.room_number ? `Room ${profile.room_number}` : "Resident Portal"} {profile.bed_label ? `· Bed ${profile.bed_label}` : ""}
              </span>
            </div>
          </div>

          {/* Right: Resident Badge */}
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-block text-xs font-medium text-ink-3">Resident:</span>
            <span className="text-xs font-bold text-ink bg-bg px-2.5 py-1 rounded-md border border-line">
              {profile.full_name}
            </span>
          </div>
        </header>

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
              <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
                <OrgBadge name={profile.property_name ?? "Resident Portal"} />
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
                  const active = pathname === n.href;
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
                <div className="truncate text-xs font-semibold text-ink-2">Resident</div>
                <div className="truncate text-sm font-bold text-ink">{profile.full_name}</div>
                <div className="text-[10px] text-ink-3 mt-1">Room {profile.room_number ?? "—"}</div>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 md:p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
