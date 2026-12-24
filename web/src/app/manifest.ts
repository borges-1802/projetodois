import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nossa Sala",
    short_name: "Nossa Sala",
    description: "Cada um no seu ritmo. Sempre juntos.",
    lang: "pt-BR",
    start_url: "/",
    display: "standalone",
    background_color: "#0F1028",
    theme_color: "#0F1028",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
