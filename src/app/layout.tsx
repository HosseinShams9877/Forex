import type { Metadata } from "next";
import { Geist, Geist_Mono, Vazirmatn } from "next/font/google";
import { getLocale, getTranslator } from "@/core/i18n/server";

import { themeBootstrapScript } from "@/core/providers";
import { env, publicConfig } from "@/core/config";
import { Providers } from "./providers";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

const vazirmatn = Vazirmatn({ variable: "--font-persian", subsets: ["arabic"], display: "swap", preload: false });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  const brand = t(publicConfig.appName);
  return {
    metadataBase: new URL(env.APP_URL),
    title: { default: `${brand} — ${t("Forex Education & Market Analysis")}`, template: `%s — ${brand}` },
    description: t("Daily forex market analysis, trade ideas, trading courses and a professional trading community."),
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      dir={locale === "fa" ? "rtl" : "ltr"}
      // data-theme is set by the inline script below before paint; React never
      // controls this attribute, so it must not warn about the mismatch.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${vazirmatn.variable} h-full antialiased`}
    >
      <head>
        <script
          // No-FOUC theme bootstrap: runs synchronously in the initial HTML,
          // before React hydration, so the correct palette paints first.
          dangerouslySetInnerHTML={{ __html: themeBootstrapScript }}
        />
      </head>
      <body className="min-h-full">
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}
