import "@/app/globals.css";
import { Geist, Geist_Mono } from "next/font/google";

/**
 * Dashboard-scoped fonts. The marketing site loads Clash Display + Satoshi
 * only; Geist Sans / Mono are product-UI voices and live on this subtree so
 * landing visitors never download them.
 */
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className={`${geistSans.variable} ${geistMono.variable} contents`}>
      {children}
    </div>
  );
}
