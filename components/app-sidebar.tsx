"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";
import {
  BarChart3,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  PiggyBank,
  Plus,
  Repeat,
  ReceiptText,
  ScanLine,
  Settings,
  Tags,
  Users,
  WalletCards,
} from "lucide-react";

const navigation = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Transactions", href: "/transactions", icon: ReceiptText },
  { label: "Add transaction", href: "/transactions/add", icon: Plus },
  { label: "Scan receipt", href: "/scan", icon: ScanLine },
  { label: "Contacts", href: "/contacts", icon: Users },
  { label: "Categories", href: "/categories", icon: Tags },
  { label: "Budgets", href: "/budgets", icon: PiggyBank },
  { label: "Recurring", href: "/recurring", icon: Repeat },
  { label: "Reports", href: "/reports", icon: BarChart3 },
  { label: "Settings", href: "/settings", icon: Settings },
];
const primaryMobileHrefs = new Set(["/dashboard", "/transactions", "/transactions/add", "/reports"]);
const primaryMobileNavigation = navigation.filter((item) => primaryMobileHrefs.has(item.href));
const moreMobileNavigation = navigation.filter((item) => !primaryMobileHrefs.has(item.href));

export default function AppSidebar() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  function isActive(href: string) {
    return pathname === href ||
      (href === "/transactions" && pathname.startsWith("/transactions/") && pathname !== "/transactions/add");
  }

  return (
    <aside className="sidebar">
      <Link href="/dashboard" className="brand">
        <WalletCards size={20} />
        Ledger
      </Link>
      <nav className="desktop-nav" aria-label="Main navigation">
        {navigation.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={active ? "sidebar-link active" : "sidebar-link"}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              title={item.label}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <nav className="mobile-nav" aria-label="Main navigation">
        {primaryMobileNavigation.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={active ? "sidebar-link active" : "sidebar-link"}
              aria-current={active ? "page" : undefined}
              title={item.label}
              onClick={() => setMoreOpen(false)}
            >
              <item.icon size={18} />
              <span>{item.label === "Add transaction" ? "Add" : item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={moreMobileNavigation.some((item) => isActive(item.href)) ? "sidebar-link active" : "sidebar-link"}
          aria-expanded={moreOpen}
          aria-controls="mobile-more-menu"
          onClick={() => setMoreOpen((open) => !open)}
        >
          <MoreHorizontal size={18} />
          <span>More</span>
        </button>
      </nav>
      {moreOpen && (
        <nav className="mobile-more" id="mobile-more-menu" aria-label="More navigation">
          {moreMobileNavigation.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={active ? "sidebar-link active" : "sidebar-link"}
                aria-current={active ? "page" : undefined}
                onClick={() => setMoreOpen(false)}
              >
                <item.icon size={18} />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button className="signout" onClick={() => signOut({ callbackUrl: "/" })}>
            <LogOut size={18} />
            Sign out
          </button>
        </nav>
      )}
      <button className="signout desktop-signout" onClick={() => signOut({ callbackUrl: "/" })}>
        <LogOut size={18} />
        Sign out
      </button>
    </aside>
  );
}
