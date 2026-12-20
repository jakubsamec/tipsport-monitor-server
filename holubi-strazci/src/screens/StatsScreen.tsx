import { useMemo, useState } from "react";
import { repo } from "@/data";
import type { CaseType } from "@/data/types";
import { PRAGUE } from "@/lib/geo";
import { TYPE_LABEL, plural } from "@/lib/labels";
import { Card, Loading, Notice, Page, Section, Tabs, useAsync } from "@/ui";
import { MapView, type MapMarker } from "@/ui/MapView";

function Tile({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="rounded-3xl bg-surface p-4 shadow-card">
      <p className="tabular text-3xl leading-none font-bold">{value}</p>
      <p className="mt-1.5 text-sm leading-tight text-muted">{label}</p>
    </div>
  );
}

/** Prstenec úspěšnosti. */
function Ring({ pct }: { pct: number }) {
  const r = 42, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" width={116} height={116} role="img" aria-label={`Úspěšnost ${pct} %`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="11" />
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--primary)" strokeWidth="11" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
      <text x="50" y="56" textAnchor="middle" fontSize="22" fontWeight="800" fill="var(--ink)">{pct} %</text>
    </svg>
  );
}

const monthName = (m: string) => new Date(m + "-15").toLocaleDateString("cs-CZ", { month: "short" }).replace(".", "");

export default function StatsScreen() {
  const q = useAsync(() => repo.publicStats(), []);
  const [layer, setLayer] = useState<"releases" | "string" | "trapped">("releases");
  const s = q.data;

  const markers: MapMarker[] = useMemo(() => {
    if (!s) return [];
    if (layer === "releases") return s.releases.map((r, i) => ({ id: `r${i}`, lat: r.lat, lng: r.lng, color: "var(--primary)", icon: "feather" as const, title: r.name }));
    const src = layer === "string" ? s.string_hotspots : s.trapped_hotspots;
    return src.map((h, i) => ({ id: `h${i}`, lat: Number(h.lat), lng: Number(h.lng), color: h.count >= 3 ? "var(--critical)" : "var(--urgent)", icon: layer === "string" ? "scissors" as const : "alert" as const, title: `${h.count}× v okolí` }));
  }, [s, layer]);

  if (q.loading && !s) return <Page title="Statistiky" back><Loading /></Page>;
  if (!s) return <Page title="Statistiky" back><Notice tone="warn" title="Statistiky se nepodařilo načíst">{q.error}</Notice></Page>;

  const types = (Object.entries(s.by_type) as [CaseType, number][]).sort((a, b) => b[1] - a[1]);
  const maxType = Math.max(1, ...types.map((t) => t[1]));
  const months = s.by_month.slice(-8);
  const maxMonth = Math.max(1, ...months.map((m) => m.cases));
  const bw = 100 / Math.max(1, months.length);

  return (
    <Page title="Statistiky" back subtitle="Co hejno dokázalo">
      <div className="grid grid-cols-2 gap-3">
        <Tile value={s.cases_total} label="nahlášených případů" />
        <Tile value={s.released} label="holubů zpátky na obloze" />
        <Tile value={s.cases_open} label={`otevřených, z toho ${s.cases_unassigned} čeká na převzetí`} />
        <Tile value={s.volunteers} label="ověřených členů hejna" />
      </div>

      <Section title="Úspěšnost vypuštění">
        <Card className="flex items-center gap-4">
          <Ring pct={s.release_rate ?? 0} />
          <p className="min-w-0 flex-1 text-[0.9375rem]">
            {s.release_rate == null ? "Zatím nemáme uzavřené případy." : <>Z uzavřených případů se <strong>{s.release_rate} %</strong> holubů vrátilo na svobodu – vypuštěním po péči nebo ošetřením přímo na místě.</>}
          </p>
        </Card>
      </Section>

      <Section title="Případy podle typu">
        <Card className="space-y-3">
          {types.length === 0 && <p className="text-muted">Zatím žádná data.</p>}
          {types.map(([t, n]) => (
            <div key={t} className="space-y-1">
              <div className="flex justify-between gap-2 text-[0.9375rem]"><span className="truncate">{TYPE_LABEL[t] ?? t}</span><span className="tabular font-bold">{n}</span></div>
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-dove" style={{ width: `${(n / maxType) * 100}%` }} /></div>
            </div>
          ))}
        </Card>
      </Section>

      <Section title="Vývoj po měsících">
        <Card className="space-y-2">
          <svg viewBox="0 0 100 46" className="w-full" role="img" aria-label="Sloupcový graf případů a vypuštění po měsících">
            {months.map((m, i) => {
              const h = (m.cases / maxMonth) * 36, hr = (m.released / maxMonth) * 36, x = i * bw + bw * 0.18, w = bw * 0.64;
              return (
                <g key={m.month}>
                  <rect x={x} y={40 - h} width={w} height={Math.max(h, 0.6)} rx="1.2" fill="var(--dove)" opacity="0.45" />
                  <rect x={x} y={40 - hr} width={w} height={hr} rx="1.2" fill="var(--primary)" />
                  <text x={x + w / 2} y="45.500" textAnchor="middle" fontSize="3.4" fill="var(--muted)">{monthName(m.month)}</text>
                  <text x={x + w / 2} y={40 - h - 1.2} textAnchor="middle" fontSize="3.4" fontWeight="700" fill="var(--ink)">{m.cases}</text>
                </g>
              );
            })}
          </svg>
          <div className="flex gap-4 text-sm text-muted">
            <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-dove opacity-45" />nahlášeno</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-primary" />vypuštěno</span>
          </div>
          <table className="sr-only">
            <caption>Případy po měsících</caption>
            <tbody>{months.map((m) => <tr key={m.month}><th>{m.month}</th><td>{m.cases} nahlášeno</td><td>{m.released} vypuštěno</td></tr>)}</tbody>
          </table>
        </Card>
      </Section>

      <Section title="Mapy">
        <Tabs value={layer} onChange={setLayer} tabs={[{ value: "releases", label: "Šťastné návraty" }, { value: "string", label: "Šňůrkáči" }, { value: "trapped", label: "Uvěznění" }]} />
        <div className="overflow-hidden rounded-3xl shadow-card">
          <MapView key={layer} center={PRAGUE} zoom={11} markers={markers} fit className="h-72 w-full" />
        </div>
        <p className="px-1 text-sm text-muted">
          {layer === "releases" ? `${s.releases.length} ${plural(s.releases.length, "místo", "místa", "míst")}, kde se holub vrátil k hejnu.`
            : layer === "string" ? "Místa, kde se opakovaně objevují šňůrkáči – tam má smysl úklid nití a osvěta."
            : "Místa se sítěmi a budovami, kde holubi uvíznou – podklad pro jednání s majiteli a městem."}
          {" "}Polohy jsou záměrně zaokrouhlené.
        </p>
      </Section>

      <Card><p className="text-[0.9375rem]">V holubnících jsme vyměnili <strong className="tabular">{s.eggs_swapped}</strong> vajec za atrapy – humánní cesta, jak držet počty holubů ve městě pod kontrolou.</p></Card>
    </Page>
  );
}
