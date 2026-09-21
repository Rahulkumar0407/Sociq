import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "./components/ThemeProvider";
import { landingMeta } from "@/content/landing";
import "./globals.css";

export const metadata: Metadata = {
  title: landingMeta.title,
  description: landingMeta.description,
  openGraph: {
    title: landingMeta.title,
    description: landingMeta.description,
    siteName: landingMeta.siteName,
    locale: landingMeta.locale,
    type: "website",
  },
  twitter: {
    card: "summary",
    title: landingMeta.title,
    description: landingMeta.description,
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: landingMeta.themeColor,
};

export default function RootLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="h-full antialiased"
    >
      <head>
        {/* Brand fonts load via early-discovered stylesheet links instead of
            a render-blocking CSS @import; display=swap avoids invisible text. */}
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link
          rel="preconnect"
          href="https://cdn.fontshare.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://api.fontshare.com/v2/css?f[]=clash-display@700&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://api.fontshare.com/v2/css?f[]=satoshi@400,700&display=swap"
        />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground transition-colors duration-200">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
