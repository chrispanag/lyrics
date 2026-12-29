import { requestLocale, requestMessages } from "@/i18n/server";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";

import { SESSION_BOOT_SCRIPT } from "@/auth/storedUser";
import { FONT_SIZE_BOOT_SCRIPT } from "@/lib/fontSize";
import { OG_BASE, SITE_NAME, SITE_ORIGIN } from "@/lib/site";
import { THEME_BOOT_SCRIPT, THEME_COLORS } from "@/lib/theme";
import "@/styles/index.css";

import { sampleDocument } from "./web-vitals/sample";
import { Providers } from "./Providers";
import { STARTUP_BOOT_SCRIPT } from "./startup";

export const dynamic = "force-dynamic";

const inter = Inter({ subsets: ["latin", "greek"], variable: "--font-inter", preload: false });

export async function generateMetadata(): Promise<Metadata> {
  const t = await requestMessages();
  return {
    description: t.siteDescription,
    manifest: "/manifest.json",
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "32x32" },
        { url: "/favicon.svg", type: "image/svg+xml" },
      ],
      apple: "/apple-touch-icon.png",
    },
    metadataBase: new URL(SITE_ORIGIN),
    openGraph: {
      ...OG_BASE,
      locale: t.locale === "el" ? "el_GR" : "en_US",
      type: "website",
      url: "/",
      title: SITE_NAME,
      description: t.siteSummary,
    },
    twitter: { card: "summary_large_image" },
  };
}
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale} className={inter.variable} suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              THEME_BOOT_SCRIPT + FONT_SIZE_BOOT_SCRIPT + SESSION_BOOT_SCRIPT + STARTUP_BOOT_SCRIPT,
          }}
        />
        <Providers locale={locale} reportVitals={sampleDocument()}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
