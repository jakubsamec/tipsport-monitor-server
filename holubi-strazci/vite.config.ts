import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "supabase/functions/_shared"),
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      injectManifest: { globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2}"] },
      manifest: {
        name: "Holubí strážci",
        short_name: "Strážci",
        description: "Pomáháme městským holubům v nouzi. Nahlaste nález, najděte pomoc, zachraňujte s hejnem.",
        lang: "cs",
        start_url: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#F7F5F0",
        theme_color: "#2F6B4F",
        categories: ["lifestyle", "social"],
        icons: [
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
        shortcuts: [
          { name: "Našel jsem holuba", url: "/nahlasit", description: "Nahlásit holuba v nouzi" },
          { name: "První pomoc", url: "/prvni-pomoc" },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { port: 5173, host: true },
});
