import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { PreferencesProvider } from "@/components/preferences";
import "./globals.css";

export const metadata: Metadata = {
  title: "FamilySocial",
  description: "Private family moments and messages on Atmosphere Groups",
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
        <PreferencesProvider>{children}</PreferencesProvider>
        <Analytics />
      </body>
    </html>
  );
}
