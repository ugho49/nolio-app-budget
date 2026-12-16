import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cloudflare(),
    VitePWA({
      // « prompt » : la nouvelle version attend que l'utilisateur touche « Mettre à jour » (UpdatePrompt),
      // au lieu d'être activée sans recharger la page, ce qui laissait l'app installée sur l'ancienne version.
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["favicon.png", "brand/apple-touch-icon.png"],
      manifest: {
        name: "Nolio",
        short_name: "Nolio",
        description: "Ton budget et ton patrimoine, simplement.",
        lang: "fr",
        // Même couleur que la meta theme-color d'index.html (barre d'état de l'app installée).
        theme_color: "#F4F4ED",
        background_color: "#F4F4ED",
        display: "standalone",
        id: "/",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        // Réception et clic des notifications push (public/push-sw.js).
        importScripts: ["/push-sw.js"],
        globPatterns: ["**/*.{js,css,html,png,webp,woff2,svg}"],
      },
    }),
  ],
});
