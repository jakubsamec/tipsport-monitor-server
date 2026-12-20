// Mapa: Leaflet + dlaždice OpenStreetMap (s povinnou atribucí).
import { useEffect, useRef } from "react";
import L from "leaflet";
import { iconSvg, type IconName } from "./icons";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  /** CSS barva pinu, např. "var(--critical)" */
  color: string;
  icon?: IconName;
  pulse?: boolean;
  title?: string;
  onClick?: () => void;
}

interface Props {
  center: { lat: number; lng: number };
  zoom?: number;
  markers?: MapMarker[];
  /** modrá tečka „jsem tady" */
  me?: { lat: number; lng: number } | null;
  /** kruh okruhu kolem `me` (km) */
  radiusKm?: number | null;
  /** posuvný pin pro výběr místa */
  picker?: { lat: number; lng: number; onChange: (p: { lat: number; lng: number }) => void } | null;
  /** změna `recenterKey` mapu znovu vycentruje na `center` */
  recenterKey?: unknown;
  /** přizpůsobit výřez všem značkám */
  fit?: boolean;
  interactive?: boolean;
  className?: string;
}

const pin = (m: Pick<MapMarker, "color" | "icon" | "pulse">) =>
  L.divIcon({
    className: `hs-pin${m.pulse ? " pulse" : ""}`,
    html: `<span style="--pin:${m.color}">${iconSvg(m.icon ?? "bird")}</span>`,
    iconSize: [38, 38],
    iconAnchor: [19, 36],
  });

export function MapView({ center, zoom = 14, markers = [], me, radiusKm, picker, recenterKey, fit, interactive = true, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const meLayer = useRef<L.LayerGroup | null>(null);
  const pickerMarker = useRef<L.Marker | null>(null);
  const pickerCb = useRef(picker?.onChange);
  pickerCb.current = picker?.onChange;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, {
      center: [center.lat, center.lng], zoom, zoomControl: false, attributionControl: true,
      dragging: interactive, touchZoom: interactive, scrollWheelZoom: interactive, doubleClickZoom: interactive, boxZoom: false, keyboard: interactive,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">přispěvatelé OpenStreetMap</a>',
    }).addTo(m);
    m.attributionControl.setPrefix(false);
    layer.current = L.layerGroup().addTo(m);
    meLayer.current = L.layerGroup().addTo(m);
    map.current = m;
    // mapa v listu / po změně rozvržení potřebuje přepočítat velikost
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; pickerMarker.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    map.current?.setView([center.lat, center.lng], map.current.getZoom(), { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterKey]);

  useEffect(() => {
    const g = layer.current;
    if (!g || !map.current) return;
    g.clearLayers();
    for (const mk of markers) {
      const marker = L.marker([mk.lat, mk.lng], { icon: pin(mk), title: mk.title, keyboard: !!mk.onClick, zIndexOffset: mk.pulse ? 500 : 0 });
      if (mk.onClick) marker.on("click", mk.onClick);
      marker.addTo(g);
    }
    if (fit && markers.length) {
      map.current.fitBounds(L.latLngBounds(markers.map((x) => [x.lat, x.lng] as [number, number])).pad(0.25), { maxZoom: 15 });
    }
  }, [markers, fit]);

  useEffect(() => {
    const g = meLayer.current;
    if (!g) return;
    g.clearLayers();
    if (!me) return;
    if (radiusKm) L.circle([me.lat, me.lng], { radius: radiusKm * 1000, color: "#2a6fae", weight: 1.5, fillOpacity: 0.05, interactive: false }).addTo(g);
    L.marker([me.lat, me.lng], { icon: L.divIcon({ className: "", html: '<div class="hs-me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1000 }).addTo(g);
  }, [me?.lat, me?.lng, radiusKm]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!picker) { pickerMarker.current?.remove(); pickerMarker.current = null; return; }
    if (!pickerMarker.current) {
      const mk = L.marker([picker.lat, picker.lng], { draggable: true, icon: pin({ color: "var(--primary)", icon: "bird" }), zIndexOffset: 2000 }).addTo(m);
      mk.on("dragend", () => { const p = mk.getLatLng(); pickerCb.current?.({ lat: p.lat, lng: p.lng }); });
      m.on("click", (e) => { mk.setLatLng(e.latlng); pickerCb.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }); });
      pickerMarker.current = mk;
    } else {
      pickerMarker.current.setLatLng([picker.lat, picker.lng]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picker?.lat, picker?.lng, !!picker]);

  return <div ref={el} className={className} style={{ isolation: "isolate" }} />;
}
