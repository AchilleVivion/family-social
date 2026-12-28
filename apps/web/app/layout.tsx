import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { PreferencesProvider } from "@/components/preferences";
import { PwaRegister } from "@/components/pwa-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "FamilySocial",
  description: "Private family moments and messages on Atmosphere Groups",
  applicationName: "FamilySocial",
  appleWebApp: {
    capable: true,
    title: "FamilySocial",
    statusBarStyle: "default",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
    "mobile-web-app-capable": "yes",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#9B4D9B",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <PwaRegister />
        <PreferencesProvider>{children}</PreferencesProvider>
        <Analytics />
      </body>
    </html>
  );
}
