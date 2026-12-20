// GPS poloha a reverzní geokódování přes Nominatim (OpenStreetMap).
// Respektujeme pravidla Nominatim: max 1 dotaz/s, cache výsledků, žádné hromadné dotazy.
import { get, set } from "idb-keyval";

export interface LatLng { lat: number; lng: number }
export const PRAGUE: LatLng = { lat: 50.0755, lng: 14.4378 };

export function getPosition(timeoutMs = 10000): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Zařízení neumí zjistit polohu."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? "Poloha není povolená. Posuňte pin na mapě ručně." : "Polohu se nepodařilo zjistit. Posuňte pin ručně.")),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    );
  });
}

export function watchPosition(cb: (p: LatLng) => void): () => void {
  if (!("geolocation" in navigator)) return () => {};
  const id = navigator.geolocation.watchPosition((p) => cb({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: true, maximumAge: 15000 });
  return () => navigator.geolocation.clearWatch(id);
}

export interface Address { full: string; /** bez čísla domu – pro veřejné zobrazení */ public: string }

let lastCall = 0;
/** Adresa pro souřadnice. Cache v IndexedDB po ~50 m; mezi dotazy držíme ≥ 1,1 s. Offline vrací null. */
export async function reverseGeocode(p: LatLng): Promise<Address | null> {
  const key = `geo:${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
  try {
    const cached = await get<Address>(key);
    if (cached) return cached;
    if (!navigator.onLine) return null;
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${p.lat}&lon=${p.lng}&zoom=18&addressdetails=1&accept-language=cs`, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const j = await res.json();
    const a = j.address ?? {};
    const street = a.road ?? a.pedestrian ?? a.square ?? a.footway ?? a.park ?? a.neighbourhood ?? "";
    const city = a.city_district ?? a.suburb ?? a.city ?? a.town ?? a.village ?? "";
    const full = [[street, a.house_number].filter(Boolean).join(" "), city].filter(Boolean).join(", ");
    const out: Address = { full: full || j.display_name || "", public: [street, city].filter(Boolean).join(", ") };
    await set(key, out);
    return out;
  } catch {
    return null;
  }
}

/** Odkaz do navigace v telefonu. */
export const navUrl = (p: LatLng) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
