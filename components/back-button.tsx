"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";

const sectionRoutes = [
  "/dashboard",
  "/transactions",
  "/scan",
  "/contacts",
  "/categories",
  "/budgets",
  "/recurring",
  "/reports",
  "/settings",
];

const fallbackRoutes: Record<string, string> = {
  "/dashboard": "/",
  "/transactions": "/dashboard",
  "/scan": "/transactions",
  "/contacts": "/dashboard",
  "/categories": "/dashboard",
  "/budgets": "/dashboard",
  "/recurring": "/dashboard",
  "/reports": "/dashboard",
  "/settings": "/dashboard",
  "/login": "/",
  "/register": "/login",
  "/forgot-password": "/login",
  "/reset-password": "/login",
  "/demo": "/",
  "/offline": "/",
};

function getBackTarget(pathname: string) {
  if (pathname === "/") return null;
  if (pathname.startsWith("/contacts/")) return "/contacts";
  if (pathname.startsWith("/transactions/")) return "/transactions";
  return fallbackRoutes[pathname] ?? "/";
}

export default function BackButton() {
  const pathname = usePathname();
  const target = getBackTarget(pathname);

  if (!target || pathname === "/login" || pathname === "/register" || pathname === "/dashboard") {
    return null;
  }

  const isSectionPage = sectionRoutes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  return (
    <Link
      href={target}
      className={`page-back-button${isSectionPage ? " page-back-button-section" : ""}`}
      aria-label="Go back"
      title="Go back"
    >
      <ArrowLeft size={17} aria-hidden="true" />
      <span>Back</span>
    </Link>
  );
}
