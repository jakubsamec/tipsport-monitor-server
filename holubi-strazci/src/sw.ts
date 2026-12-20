/// <reference lib="webworker" />
// Service worker: offline (precache celé aplikace včetně první pomoci), cache mapových dlaždic a fotek, Web Push.
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst, StaleWhileRevalidate } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";

declare const self: ServiceWorkerGlobalScope;

self.skipWaiting();
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
// SPA: všechny navigace vrací index.html z cache → aplikace se otevře i bez signálu
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html")));

// mapové dlaždice OSM – šetříme jejich servery i data uživatele
registerRoute(
  ({ url }) => url.hostname.endsWith("tile.openstreetmap.org"),
  new CacheFirst({ cacheName: "osm-tiles", plugins: [new ExpirationPlugin({ maxEntries: 600, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true })] }),
);
// veřejné fotky případů
registerRoute(
  ({ url }) => url.pathname.includes("/storage/v1/object/public/"),
  new StaleWhileRevalidate({ cacheName: "photos", plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 14 * 86400, purgeOnQuotaError: true })] }),
);

interface PushPayload { title: string; body?: string; url?: string; tag?: string; critical?: boolean; case_id?: string; actions?: { action: string; title: string }[] }

self.addEventListener("push", (event) => {
  let data: PushPayload = { title: "Holubí strážci" };
  try { data = { ...data, ...(event.data?.json() as PushPayload) }; } catch { /* prázdný push */ }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.tag,
      icon: "/icon-192.png",
      badge: "/badge-72.png",
      lang: "cs",
      data: { url: data.url ?? "/", case_id: data.case_id },
      requireInteraction: !!data.critical,
      // tlačítko „Jedu pro něj" přímo v oznámení
      ...(data.actions ? { actions: data.actions } : {}),
    } as NotificationOptions),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const d = event.notification.data as { url: string; case_id?: string };
  const url = event.action === "claim" && d.case_id ? `/pripad/${d.case_id}?prevzit=1` : d.url;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = all.find((c) => "focus" in c);
      if (open) {
        await open.focus();
        if ("navigate" in open) await (open as WindowClient).navigate(url).catch(() => {});
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
