import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FamilySocial",
    short_name: "FamilySocial",
    description: "Private family moments and messages on Atmosphere Groups",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f4eaf4",
    theme_color: "#9B4D9B",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
