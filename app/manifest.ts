import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ledger Personal Finance",
    short_name: "Ledger",
    description: "Private personal finance and transaction management",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#111827",
    icons: [
      { src: "/icons/ledger-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/ledger-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/ledger-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
