"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { useAuth } from "@/lib/auth";
import { WhatsAppIcon, BrandLogo } from "@/components/ui/Icons";
import {
  LayoutDashboard,
  Building2,
  Users,
  Target,
  CreditCard,
  Receipt,
  TrendingUp,
  Utensils,
  UserCheck,
  Wrench,
  Settings,
  LogOut,
  Search,
  Plus,
  Bell,
  ChevronDown,
  Sparkles,
  Command,
  ArrowRight,
  ShieldCheck,
  X,
  Menu,
  FileText,
  UserPlus,
  Send,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property } from "@/lib/types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
  ownerOnly?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  const { me, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickActionOpen, setQuickActionOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const quickActionRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Fetch properties for switcher
  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
    enabled: !!me,
  });

  // Handle keyboard shortcut for search (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setQuickActionOpen(false);
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (quickActionRef.current && !quickActionRef.current.contains(e.target as Node)) {
        setQuickActionOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace("/login");
    else if (me.role === "super_admin") router.replace("/admin");
  }, [me, loading, router]);

  if (loading || !me) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-sm text-ink-3">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-3 border-accent border-t-transparent" />
          <span className="font-medium">Loading Workspace...</span>
        </div>
      </div>
    );
  }

  const isManager = me.role === "property_manager";

  const NAV_SECTIONS: NavSection[] = [
    {
      title: "Overview",
      items: [
        {
          href: "/dashboard",
          label: "Dashboard",
          icon: <LayoutDashboard className="w-4 h-4" />,
        },
      ],
    },
    {
      title: "PG & Tenants",
      items: [
        {
          href: "/properties",
          label: "Rooms & Beds",
          icon: <Building2 className="w-4 h-4" />,
        },
        {
          href: "/tenants",
          label: "Tenants",
          icon: <Users className="w-4 h-4" />,
        },
        {
          href: "/leads",
          label: "Inquiries & Bookings",
          icon: <Target className="w-4 h-4" />,
        },
      ],
    },
    {
      title: "Money & Bills",
      items: [
        {
          href: "/billing",
          label: "Rent Bills",
          icon: <CreditCard className="w-4 h-4" />,
        },
        {
          href: "/expenses",
          label: "Expenses",
          icon: <Receipt className="w-4 h-4" />,
        },
        {
          href: "/reports",
          label: "Income & Reports",
          icon: <TrendingUp className="w-4 h-4" />,
        },
      ],
    },
    {
      title: "Daily Services",
      items: [
        {
          href: "/mess",
          label: "Food & Meals",
          icon: <Utensils className="w-4 h-4" />,
        },
        {
          href: "/visitors",
          label: "Visitors",
          icon: <UserCheck className="w-4 h-4" />,
        },
        {
          href: "/complaints",
          label: "Complaints & Repairs",
          icon: <Wrench className="w-4 h-4" />,
        },
        {
          href: "/whatsapp",
          label: "WhatsApp Messages",
          icon: <WhatsAppIcon className="w-4 h-4 text-emerald-600" />,
          badge: "Live",
        },
      ],
    },
    {
      title: "Settings",
      items: [
        {
          href: "/settings",
          label: "Settings & Team",
          icon: <Settings className="w-4 h-4" />,
          ownerOnly: true,
        },
      ],
    },
  ];

  // Search shortcuts list
  const SEARCH_ITEMS = [
    { title: "Dashboard Overview", href: "/dashboard", section: "Navigation", icon: <LayoutDashboard className="w-4 h-4" /> },
    { title: "Tenants List", href: "/tenants", section: "Navigation", icon: <Users className="w-4 h-4" /> },
    { title: "Add New Tenant", href: "/tenants/onboard", section: "Quick Action", icon: <UserPlus className="w-4 h-4 text-accent" /> },
    { title: "Rooms & Beds Plan", href: "/properties", section: "Navigation", icon: <Building2 className="w-4 h-4" /> },
    { title: "Rent Bills & Invoices", href: "/billing", section: "Navigation", icon: <CreditCard className="w-4 h-4" /> },
    { title: "Add Expense", href: "/expenses", section: "Quick Action", icon: <Receipt className="w-4 h-4 text-amber-600" /> },
    { title: "WhatsApp Messages", href: "/whatsapp", section: "Navigation", icon: <WhatsAppIcon className="w-4 h-4 text-emerald-600" /> },
    { title: "Food & Meal Menu", href: "/mess", section: "Navigation", icon: <Utensils className="w-4 h-4" /> },
    { title: "Visitor Entries", href: "/visitors", section: "Navigation", icon: <UserCheck className="w-4 h-4" /> },
    { title: "Complaints & Repairs", href: "/complaints", section: "Navigation", icon: <Wrench className="w-4 h-4" /> },
    { title: "Income & Financial Reports", href: "/reports", section: "Navigation", icon: <TrendingUp className="w-4 h-4" /> },
    { title: "Settings & Team Access", href: "/settings", section: "Admin", icon: <Settings className="w-4 h-4" /> },
  ];

  const filteredSearch = SEARCH_ITEMS.filter(
    (item) =>
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.section.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex h-screen overflow-hidden bg-bg text-ink">
      {/* Sidebar (240px) */}
      <aside className="hidden w-[240px] shrink-0 flex-col border-r border-line bg-surface md:flex select-none">
        {/* Brand Header */}
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <BrandLogo className="h-9 w-9 text-xs" />
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-extrabold tracking-tight text-ink truncate leading-snug">
              Co-Living OS
            </h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-emerald-100 shrink-0" />
              <span className="text-[11px] font-semibold text-ink-3 truncate">
                {isManager ? "Manager Console" : "Owner HQ"}
              </span>
            </div>
          </div>
        </div>

        {/* Grouped Navigation Links */}
        <nav className="flex-1 space-y-5 px-3 py-4 overflow-y-auto">
          {NAV_SECTIONS.map((sec) => {
            const visibleItems = sec.items.filter((item) => !(item.ownerOnly && isManager));
            if (visibleItems.length === 0) return null;

            return (
              <div key={sec.title} className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-extrabold tracking-wider text-ink-3/80 uppercase">
                  {sec.title}
                </div>
                {visibleItems.map((n) => {
                  const active =
                    n.href === "/dashboard"
                      ? pathname === "/dashboard"
                      : pathname.startsWith(n.href);

                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      className={`group flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition-all duration-150 ${
                        active
                          ? "bg-accent-soft text-accent-deep shadow-2xs font-bold"
                          : "text-ink-2 hover:bg-surface-hover hover:text-ink"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`transition-colors ${
                            active
                              ? "text-accent-deep"
                              : "text-ink-3 group-hover:text-ink"
                          }`}
                        >
                          {n.icon}
                        </span>
                        <span className="truncate">{n.label}</span>
                      </div>

                      {n.badge && (
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-1.5 py-0.2 text-[9px] font-bold">
                          {n.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Sidebar Footer User Card */}
        <div className="border-t border-line p-3 bg-bg/40">
          <div className="flex items-center justify-between rounded-xl bg-surface p-2.5 border border-line shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-indigo-500 to-violet-500 text-white flex items-center justify-center text-xs font-bold shrink-0">
                {me.full_name?.charAt(0).toUpperCase() || "U"}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-ink truncate leading-tight">
                  {me.full_name}
                </div>
                <div className="text-[10px] text-ink-3 truncate capitalize">
                  {me.role.replace(/_/g, " ")}
                </div>
              </div>
            </div>

            <button
              onClick={logout}
              title="Sign Out"
              className="h-7 w-7 rounded-lg text-ink-3 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Global Top Navigation Bar */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/90 px-4 md:px-6 backdrop-blur-md">
          {/* Left: Mobile Toggle & Breadcrumb/Branch Switcher */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-line text-ink-2 hover:bg-surface-hover hover:text-ink md:hidden focus:outline-none shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Mobile Search Button */}
            <button
              onClick={() => setSearchOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-line text-ink-3 hover:bg-bg hover:text-ink sm:hidden shrink-0"
              aria-label="Search"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Quick Property Filter Indicator */}
            <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-ink-2 bg-bg px-2.5 py-1 rounded-lg border border-line">
              <Building2 className="w-3.5 h-3.5 text-accent" />
              <span>{properties?.length ? `${properties.length} Properties Active` : "All Properties"}</span>
            </div>
          </div>

          {/* Center: Global Search Bar */}
          <div className="flex-1 max-w-md mx-4 hidden sm:block">
            <button
              onClick={() => setSearchOpen(true)}
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl border border-line bg-bg/70 hover:bg-bg hover:border-line-strong text-xs text-ink-3 transition group"
            >
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-ink-3 group-hover:text-ink" />
                <span className="truncate">Search residents, rooms, invoices...</span>
              </div>
              <kbd className="hidden lg:inline-flex items-center gap-0.5 rounded bg-surface px-1.5 py-0.5 text-[10px] font-mono text-ink-3 border border-line shadow-2xs">
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2.5">
            {/* Quick Action Trigger Button */}
            <div className="relative" ref={quickActionRef}>
              <button
                onClick={() => setQuickActionOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white px-3 py-1.5 text-xs font-bold shadow-sm shadow-indigo-500/20 transition active:scale-[0.98]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Quick Action</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>

              {/* Quick Action Dropdown Menu */}
              {quickActionOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-surface border border-line shadow-xl py-1.5 z-50 animate-fade-in text-xs">
                  <div className="px-3 py-1.5 text-[10px] font-bold text-ink-3 uppercase tracking-wider border-b border-line">
                    Quick Actions
                  </div>
                  <Link
                    href="/tenants/onboard"
                    onClick={() => setQuickActionOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-hover text-ink font-semibold"
                  >
                    <div className="h-7 w-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <UserPlus className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div>Add New Tenant</div>
                      <div className="text-[10px] text-ink-3 font-normal">Add details &amp; assign room</div>
                    </div>
                  </Link>

                  <Link
                    href="/billing"
                    onClick={() => setQuickActionOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-hover text-ink font-semibold"
                  >
                    <div className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <CreditCard className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div>Create Rent Bills</div>
                      <div className="text-[10px] text-ink-3 font-normal">Generate monthly bills</div>
                    </div>
                  </Link>

                  <Link
                    href="/expenses"
                    onClick={() => setQuickActionOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-hover text-ink font-semibold"
                  >
                    <div className="h-7 w-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                      <Receipt className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div>Add Expense</div>
                      <div className="text-[10px] text-ink-3 font-normal">Save repairs or daily costs</div>
                    </div>
                  </Link>

                  <Link
                    href="/visitors"
                    onClick={() => setQuickActionOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-hover text-ink font-semibold"
                  >
                    <div className="h-7 w-7 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center">
                      <UserCheck className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div>Add Visitor</div>
                      <div className="text-[10px] text-ink-3 font-normal">Create entry pass for guest</div>
                    </div>
                  </Link>

                  <div className="border-t border-line my-1"></div>

                  <Link
                    href="/whatsapp"
                    onClick={() => setQuickActionOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-hover text-ink font-semibold"
                  >
                    <div className="h-7 w-7 rounded-lg bg-[#E6F9ED] text-[#25D366] flex items-center justify-center">
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div>WhatsApp Message</div>
                      <div className="text-[10px] text-ink-3 font-normal">Send message to tenants</div>
                    </div>
                  </Link>
                </div>
              )}
            </div>

            {/* Direct WhatsApp Engine Shortcut */}
            <Link
              href="/whatsapp"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-800 px-2.5 py-1.5 text-xs font-bold transition shadow-2xs"
              title="Open WhatsApp Messages"
            >
              <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
              <span className="hidden md:inline text-[11px]">WhatsApp</span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            </Link>

            {/* User Profile Menu */}
            <div className="relative" ref={profileMenuRef}>
              <button
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 rounded-xl p-1 hover:bg-bg transition border border-transparent hover:border-line"
              >
                <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center text-xs font-bold shadow-2xs">
                  {me.full_name?.charAt(0).toUpperCase() || "U"}
                </div>
                <ChevronDown className="w-3 h-3 text-ink-3 hidden sm:block" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-52 rounded-2xl bg-surface border border-line shadow-xl py-1.5 z-50 animate-fade-in text-xs">
                  <div className="px-3 py-2 border-b border-line">
                    <div className="font-bold text-ink truncate">{me.full_name}</div>
                    <div className="text-[10px] text-ink-3 truncate">{me.email}</div>
                    <span className="inline-block mt-1 text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-accent-soft text-accent-deep">
                      {me.role.replace(/_/g, " ")}
                    </span>
                  </div>

                  {!isManager && (
                    <Link
                      href="/settings"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 hover:bg-surface-hover text-ink font-semibold"
                    >
                      <Settings className="w-3.5 h-3.5 text-ink-3" />
                      Settings &amp; Team
                    </Link>
                  )}

                  <button
                    onClick={() => {
                      setProfileMenuOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-50 font-semibold transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content Viewport with mobile bottom bar clearance */}
        <main className="flex-1 overflow-y-auto p-3.5 sm:p-6 md:p-8 pb-24 md:pb-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>

        {/* Mobile Sticky Bottom App Navigation Bar (Visible only on mobile/tablet) */}
        <nav
          aria-label="Mobile Bottom App Bar"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-surface/95 backdrop-blur-lg border-t border-line px-2 pt-1.5 pb-[max(0.6rem,env(safe-area-inset-bottom))] flex items-center justify-around shadow-lg"
        >
          <Link
            href="/dashboard"
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl transition active:scale-95 ${
              pathname === "/dashboard" ? "text-accent font-bold" : "text-ink-3 hover:text-ink"
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px]">Home</span>
          </Link>

          <Link
            href="/tenants"
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl transition active:scale-95 ${
              pathname.startsWith("/tenants") ? "text-accent font-bold" : "text-ink-3 hover:text-ink"
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[10px]">Tenants</span>
          </Link>

          <Link
            href="/billing"
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl transition active:scale-95 ${
              pathname.startsWith("/billing") ? "text-accent font-bold" : "text-ink-3 hover:text-ink"
            }`}
          >
            <CreditCard className="w-5 h-5" />
            <span className="text-[10px]">Bills</span>
          </Link>

          <Link
            href="/whatsapp"
            className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl transition active:scale-95 ${
              pathname.startsWith("/whatsapp") ? "text-emerald-600 font-bold" : "text-ink-3 hover:text-ink"
            }`}
          >
            <WhatsAppIcon className="w-5 h-5" />
            <span className="text-[10px]">WhatsApp</span>
          </Link>

          <button
            onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-ink-3 hover:text-ink transition active:scale-95"
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px]">More</span>
          </button>
        </nav>
      </div>

      {/* Global Command / Quick Search Modal (⌘K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-start justify-center pt-16 px-4 animate-fade-in"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-surface border border-line shadow-2xl overflow-hidden animate-slide-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Search Input */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-line">
              <Search className="w-4 h-4 text-accent" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type a command or search (e.g. Onboard, Invoices, WhatsApp)..."
                className="flex-1 text-sm bg-transparent outline-none text-ink placeholder:text-ink-3"
              />
              <button
                onClick={() => setSearchOpen(false)}
                className="h-6 w-6 rounded-md text-ink-3 hover:text-ink hover:bg-bg flex items-center justify-center text-xs"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Filtered Search Results */}
            <div className="max-h-80 overflow-y-auto p-2 divide-y divide-line/40 text-xs">
              {filteredSearch.length === 0 ? (
                <div className="py-8 text-center text-ink-3">
                  No matching shortcuts found for &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                filteredSearch.map((item) => (
                  <Link
                    key={item.href + item.title}
                    href={item.href}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between p-2.5 hover:bg-surface-hover rounded-xl transition group text-ink font-semibold"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-lg bg-bg text-ink-2 group-hover:bg-accent-soft group-hover:text-accent-deep flex items-center justify-center transition">
                        {item.icon}
                      </div>
                      <div>
                        <div>{item.title}</div>
                        <span className="text-[10px] font-normal text-ink-3">{item.section}</span>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-ink-3 group-hover:text-accent group-hover:translate-x-0.5 transition" />
                  </Link>
                ))
              )}
            </div>

            <div className="px-4 py-2 bg-bg/50 border-t border-line text-[11px] text-ink-3 flex items-center justify-between">
              <span>Press <kbd className="font-mono bg-surface px-1.5 py-0.5 rounded border border-line">ESC</kbd> to exit</span>
              <span className="flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-accent" /> Co-Living Smart Navigation
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm md:hidden animate-fade-in"
          onClick={() => setMobileOpen(false)}
        >
          <div
            className="w-[260px] h-full bg-surface border-r border-line flex flex-col animate-slide-in shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-4">
              <div className="flex items-center gap-2.5">
                <BrandLogo className="h-8 w-8 text-xs" />
                <span className="font-extrabold text-sm text-ink">Co-Living OS</span>
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink-3 hover:text-ink"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-4 p-3 overflow-y-auto">
              {NAV_SECTIONS.map((sec) => {
                const visibleItems = sec.items.filter((item) => !(item.ownerOnly && isManager));
                if (visibleItems.length === 0) return null;

                return (
                  <div key={sec.title} className="space-y-1">
                    <div className="px-3 pb-1 text-[10px] font-extrabold tracking-wider text-ink-3 uppercase">
                      {sec.title}
                    </div>
                    {visibleItems.map((n) => {
                      const active =
                        n.href === "/dashboard"
                          ? pathname === "/dashboard"
                          : pathname.startsWith(n.href);

                      return (
                        <Link
                          key={n.href}
                          href={n.href}
                          onClick={() => setMobileOpen(false)}
                          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                            active
                              ? "bg-accent-soft text-accent-deep font-bold"
                              : "text-ink-2 hover:bg-bg hover:text-ink"
                          }`}
                        >
                          <span className="w-4 text-center">{n.icon}</span>
                          <span className="flex-1 truncate">{n.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            <div className="border-t border-line p-4 bg-bg/50">
              <div className="mb-2 truncate text-xs font-bold text-ink">{me.full_name}</div>
              <button
                onClick={logout}
                className="text-xs font-semibold text-rose-600 hover:underline flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
