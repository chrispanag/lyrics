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

/*
 * Every route renders per request. The shell reads the search string through
 * `useSearchParams`, and on a route Next prerenders that hands the whole tree
 * up to the nearest Suspense boundary to the browser — the server HTML would be
 * an empty shell again. Per request, it renders with the real search params.
 */
export const dynamic = "force-dynamic";

// Self-hosted at build time; `--font-sans` in styles/index.css reads the
// variable. Greek because most of the catalog is.
const inter = Inter({ subsets: ["latin", "greek"], variable: "--font-inter", preload: false });

export async function generateMetadata(): Promise<Metadata> {
  const t = await requestMessages();
  return {
    // No `title` here or in any route: `PageTitle` names every screen, and a
    // second mechanism means two <title>s racing for `document.title`. See
    // CLAUDE.md, Head assets.
    description: t.siteDescription,
    // manifest.json rather than .webmanifest: every server knows the .json type.
    manifest: "/manifest.json",
    // .ico first: a browser takes the last entry it supports, so SVG wins where read.
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "32x32" },
        { url: "/favicon.svg", type: "image/svg+xml" },
      ],
      apple: "/apple-touch-icon.png",
    },
    // Resolves metadata's relative URLs (scrapers need absolute ones) and nothing
    // else. A route's openGraph replaces this block, hence the shared `OG_BASE`.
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
  // Lets the layout extend under the notch and home indicator; the safe-area
  // insets in styles/index.css keep content clear of them.
  viewportFit: "cover",
  // Read before any CSS arrives, so the first canvas can already be dark. Both,
  // because the theme is the reader's; html's color-scheme decides from there.
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await requestLocale();
  return (
    // The document follows the interface. SongDetailPage marks the lyrics separately.
    // suppressHydrationWarning: the boot scripts edit this element.
    <html lang={locale} className={inter.variable} suppressHydrationWarning>
      <body>
        {/* Must run before anything with a background color paints, the
            lyrics at their default size, or a signed-in reader's Sign in.
            Each boot script has its own try so storage failures stay isolated. */}
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: constants written here, with no input in them.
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
