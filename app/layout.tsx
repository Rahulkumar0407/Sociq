import type { Metadata, Viewport } from "next";
import {
  Geist,
  Geist_Mono,
  Instrument_Serif,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { ThemeProvider } from "./components/ThemeProvider";
import GaTracker from "@/components/analytics/GaTracker";
import { Suspense } from "react";
import { landingMeta } from "@/content/landing";
import { ogAlt, ogImagePath, ogSize } from "@/lib/og/meta";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.sociq.live"),
  title: landingMeta.title,
  description: landingMeta.description,
  openGraph: {
    title: landingMeta.title,
    description: landingMeta.description,
    siteName: landingMeta.siteName,
    locale: landingMeta.locale,
    type: "website",
    images: [
      {
        url: ogImagePath,
        width: ogSize.width,
        height: ogSize.height,
        alt: ogAlt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: landingMeta.title,
    description: landingMeta.description,
    images: [
      {
        url: ogImagePath,
        width: ogSize.width,
        height: ogSize.height,
        alt: ogAlt,
      },
    ],
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: landingMeta.themeColor,
};

const geist = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
  preload: false,
});

/* Sunset Bands landing faces (scoped to the landing page via
   `app/sunset.css`; the dashboard keeps Geist). */
const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
  preload: false,
});

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geist.variable} ${geistMono.variable} ${instrumentSerif.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground transition-colors duration-200">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          {children}
          <Suspense fallback={null}>
            <GaTracker />
          </Suspense>
        </ThemeProvider>
      </body>
    </html>
  );
}
