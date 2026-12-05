import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import BackButton from "@/components/back-button";
import PwaRegister from "@/components/pwa-register";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ledger",
  description: "Personal finance and transaction management",
  applicationName: "Ledger",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Ledger" },
  icons: {
    icon: [
      { url: "/icons/ledger-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/ledger-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/ledger-180.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#111827",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Suspense fallback={null}>
          <BackButton />
        </Suspense>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
