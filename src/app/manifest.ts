import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bib",
    short_name: "Bib",
    description: "Free citation generator. No ads, no account, no paywall.",
    start_url: "/",
    display: "standalone",
    background_color: "#e9e3da",
    theme_color: "#e9e3da",
    icons: [
      { src: "/icon1.png", sizes: "192x192", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
