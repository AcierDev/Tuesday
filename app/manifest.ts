import type { MetadataRoute } from "next";

const BACKGROUND = "#111827";

/** Lets Chrome, Edge and Safari install Tuesday as an app on Mac and Windows. It updates with the site. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Everwood Dashboard",
    short_name: "Dashboard",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: BACKGROUND,
    theme_color: BACKGROUND,
    icons: [
      { src: "/app-icon/192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon/512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
