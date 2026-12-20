import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { distKm } from "@shared/rules.ts";
import { repo } from "@/data";
import type { CasePublic, CaseType, DangerSpot, Facility, Loft } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { PRAGUE, getPosition, watchPosition, type LatLng } from "@/lib/geo";
import { DANGER_LABEL, TYPE_LABEL, URGENCY_LABEL, URGENCY_ORDER, URGENCY_VAR, fmtKm, timeAgo } from "@/lib/labels";
import { Avatar, Button, Chip, Icon, Section, Sheet, StatusBadge, Toggle, UrgencyBadge, cx, useAction, useAsync, useToast } from "@/ui";
import { MapView, type MapMarker } from "@/ui/MapView";
import { CaseThumb } from "@/components/CaseCard";

type Radius = 2 | 5 | 10 | 25;
interface Filters {
  radius: Radius | null;
  types: CaseType[];
  onlyUnassigned: boolean;
  layers: { cases: boolean; help: boolean; lofts: boolean; danger: boolean };
}
const DEFAULTS: Filters = { radius: null, types: [], onlyUnassigned: false, layers: { cases: true, help: false, lofts: false, danger: false } };
const KEY = "hs-map-filters";
const loadFilters = (): Filters => {
  try { const f = JSON.parse(localStorage.getItem(KEY) ?? "null"); return f ? { ...DEFAULTS, ...f, layers: { ...DEFAULTS.layers, ...f.layers } } : DEFAULTS; } catch { return DEFAULTS; }
};

type Selected =
  | { kind: "case"; c: CasePublic }
  | { kind: "facility"; f: Facility }
  | { kind: "loft"; l: Loft }
  | { kind: "danger"; d: DangerSpot };

export default function MapScreen() {
  const nav = useNavigate();
  const toast = useToast();
  const { user, profile, isHelper } = useAuth();
  const [filters, setFilters] = useState<Filters>(loadFilters);
  const [sheet, setSheet] = useState(false);
  const [me, setMe] = useState<LatLng | null>(null);
  const [center, setCenter] = useState<LatLng>(PRAGUE);
  const [recenter, setRecenter] = useState(0);
  const [sel, setSel] = useState<Selected | null>(null);
  const { busy, run } = useAction();

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(filters)); }, [filters]);

  // GPS: první poloha mapu vycentruje, pak už jen posouváme modrou tečku
  useEffect(() => {
    let first = true;
    return watchPosition((p) => {
      setMe(p);
      if (first) { first = false; setCenter(p); setRecenter((n) => n + 1); }
    });
  }, []);

  const cases = useAsync(() => repo.listCases({ onlyOpen: true }), []);
  const facilities = useAsync(() => (filters.layers.help ? repo.listFacilities() : Promise.resolve([] as Facility[])), [filters.layers.help]);
  const lofts = useAsync(() => (filters.layers.lofts ? repo.listLofts() : Promise.resolve([] as Loft[])), [filters.layers.lofts]);
  const danger = useAsync(() => (filters.layers.danger ? repo.listDangerSpots() : Promise.resolve([] as DangerSpot[])), [filters.layers.danger]);
  const unread = useAsync(async () => (user ? (await repo.listNotifications()).filter((n) => !n.read_at).length : 0), [user?.id]);

  useEffect(() => repo.subscribeCases(() => void cases.reload()), [cases.reload]);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") void cases.reload(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [cases.reload]);

  const visibleCases = useMemo(() => {
    let list = cases.data ?? [];
    if (!filters.layers.cases) return [];
    if (filters.types.length) list = list.filter((c) => filters.types.includes(c.type));
    if (filters.onlyUnassigned) list = list.filter((c) => !c.assigned_to);
    if (filters.radius && me) list = list.filter((c) => distKm(me.lat, me.lng, c.lat, c.lng) <= filters.radius!);
    return list;
  }, [cases.data, filters, me]);

  // otevřená karta případu se drží aktuální i po živé změně
  useEffect(() => {
    if (sel?.kind !== "case") return;
    const fresh = (cases.data ?? []).find((c) => c.id === sel.c.id);
    if (fresh && fresh !== sel.c) setSel({ kind: "case", c: fresh });
  }, [cases.data, sel]);

  const markers = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = [];
    // kritické kreslíme naposled, aby byly nahoře
    for (const c of [...visibleCases].sort((a, b) => URGENCY_ORDER.indexOf(b.urgency) - URGENCY_ORDER.indexOf(a.urgency))) {
      out.push({
        id: c.id, lat: c.lat, lng: c.lng, color: URGENCY_VAR[c.urgency], icon: "bird",
        pulse: c.urgency === "critical" && !c.assigned_to, title: `${TYPE_LABEL[c.type]} – ${URGENCY_LABEL[c.urgency]}`,
        onClick: () => setSel({ kind: "case", c }),
      });
    }
    for (const f of facilities.data ?? []) out.push({ id: f.id, lat: f.lat, lng: f.lng, color: f.not_recommended ? "var(--watch)" : "var(--primary)", icon: "cross", title: f.name, onClick: () => setSel({ kind: "facility", f }) });
    for (const l of lofts.data ?? []) out.push({ id: l.id, lat: l.lat, lng: l.lng, color: "var(--dove)", icon: "home", title: l.name, onClick: () => setSel({ kind: "loft", l }) });
    for (const d of danger.data ?? []) out.push({ id: d.id, lat: d.lat, lng: d.lng, color: "var(--accent)", icon: "alert", title: DANGER_LABEL[d.kind], onClick: () => setSel({ kind: "danger", d }) });
    return out;
  }, [visibleCases, facilities.data, lofts.data, danger.data]);

  const locate = async () => {
    try {
      const p = me ?? (await getPosition());
      setMe(p); setCenter(p); setRecenter((n) => n + 1);
    } catch (e) { toast.show((e as Error).message, "error"); }
  };

  const claim = (c: CasePublic) => run(async () => {
    await repo.caseAction(c.id, "claim");
    nav(`/pripad/${c.id}`);
  }, "Případ je váš. Díky!");

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const setLayer = (k: keyof Filters["layers"], v: boolean) => setFilters((f) => ({ ...f, layers: { ...f.layers, [k]: v } }));
  const activeCount = (filters.radius ? 1 : 0) + filters.types.length + (filters.onlyUnassigned ? 1 : 0);
  const critical = visibleCases.filter((c) => c.urgency === "critical" && !c.assigned_to).length;

  return (
    <div className="relative h-full">
      <MapView className="absolute inset-0" center={center} zoom={13} recenterKey={recenter} markers={markers} me={me} radiusKm={filters.radius} />

      {/* horní lišta */}
      <div className="safe-t pointer-events-none absolute inset-x-0 top-0 z-[500] space-y-2 p-3">
        <div className="pointer-events-auto mx-auto flex max-w-2xl items-center gap-1 rounded-full bg-surface/95 py-1 pr-1 pl-4 shadow-card backdrop-blur">
          <Icon name="bird" className="shrink-0 text-primary-strong" />
          <div className="min-w-0 flex-1 px-1">
            <p className="truncate leading-tight font-bold">Holubí strážci</p>
            <p className="truncate text-xs text-muted">
              {cases.loading && !cases.data ? "Načítám případy…" : cases.error && !cases.data ? "Případy se nepodařilo načíst" : `${visibleCases.length} ${visibleCases.length === 1 ? "otevřený" : visibleCases.length < 5 && visibleCases.length > 0 ? "otevřené" : "otevřených"}${critical ? ` · ${critical} ${critical === 1 ? "kritický čeká" : critical < 5 ? "kritické čekají" : "kritických čeká"}` : ""}`}
            </p>
          </div>
          {user && (
            <Link to="/oznameni" aria-label="Oznámení" className="relative grid size-11 place-items-center rounded-full active:bg-surface-2">
              <Icon name="bell" />
              {!!unread.data && <span className="absolute top-2 right-2 size-3 rounded-full border-2 border-surface bg-critical" />}
            </Link>
          )}
          <Link to={user ? "/profil" : "/prihlaseni"} aria-label={user ? "Můj profil" : "Přihlásit se"} className="grid size-11 place-items-center rounded-full active:bg-surface-2">
            {profile ? <Avatar name={profile.display_name} url={profile.avatar_url} size={38} /> : <Icon name="user" />}
          </Link>
        </div>
        {activeCount > 0 && (
          <div className="pointer-events-auto mx-auto flex max-w-2xl gap-2 overflow-x-auto pb-1">
            {filters.radius && <Chip active onClick={() => set({ radius: null })} icon="close">Do {filters.radius} km</Chip>}
            {filters.onlyUnassigned && <Chip active onClick={() => set({ onlyUnassigned: false })} icon="close">Jen nepřiřazené</Chip>}
            {filters.types.map((t) => <Chip key={t} active onClick={() => set({ types: filters.types.filter((x) => x !== t) })} icon="close">{TYPE_LABEL[t]}</Chip>)}
          </div>
        )}
      </div>

      {/* plovoucí tlačítka */}
      <div className={cx("absolute right-3 z-[500] grid gap-2 transition-[bottom]", sel ? "bottom-64" : "bottom-24")}>
        <button type="button" aria-label="Vrstvy a filtry" onClick={() => setSheet(true)} className="relative grid size-14 place-items-center rounded-full bg-surface text-ink shadow-card active:bg-surface-2">
          <Icon name="layers" />
          {activeCount > 0 && <span className="tabular absolute -top-1 -right-1 grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-on-primary">{activeCount}</span>}
        </button>
        <button type="button" aria-label="Moje poloha" onClick={locate} className="grid size-14 place-items-center rounded-full bg-surface text-normal shadow-card active:bg-surface-2">
          <Icon name="locate" />
        </button>
      </div>

      {/* hlavní výzva */}
      {!sel && (
        <div className="pointer-events-none absolute inset-x-0 bottom-9 z-[500] flex justify-center px-20">
          <Link to="/nahlasit" className="pointer-events-auto flex min-h-14 items-center gap-2 rounded-full bg-primary px-6 text-lg font-bold text-on-primary shadow-card active:scale-[0.98]">
            <Icon name="bird" />Našel jsem holuba
          </Link>
        </div>
      )}

      {/* karta vybraného pinu */}
      {sel && (
        <div className="anim-sheet absolute inset-x-0 bottom-0 z-[600] px-3 pb-10">
          <div className="mx-auto max-w-2xl space-y-3 rounded-3xl bg-surface p-4 shadow-card">
            {sel.kind === "case" && (
              <>
                <div className="flex gap-3">
                  <CaseThumb c={sel.c} size={72} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start gap-2">
                      <h2 className="min-w-0 flex-1 truncate text-lg leading-tight font-bold">{TYPE_LABEL[sel.c.type]}</h2>
                      <button type="button" aria-label="Zavřít" onClick={() => setSel(null)} className="-mt-2 -mr-2 grid size-11 place-items-center rounded-full active:bg-surface-2"><Icon name="close" /></button>
                    </div>
                    <p className="truncate text-[0.9375rem] text-muted">
                      {sel.c.public_address ?? "Přibližná poloha"} · {timeAgo(sel.c.created_at)}{me ? ` · ${fmtKm(distKm(me.lat, me.lng, sel.c.lat, sel.c.lng))}` : ""}
                    </p>
                    <div className="flex flex-wrap gap-1.5"><UrgencyBadge urgency={sel.c.urgency} /><StatusBadge status={sel.c.status} /></div>
                  </div>
                </div>
                {sel.c.assignee_name && <p className="text-[0.9375rem] text-muted">Má ho na starosti: <b className="text-ink">{sel.c.assignee_name}</b>{sel.c.eta_minutes ? ` · dorazí asi za ${sel.c.eta_minutes} min` : ""}</p>}
                <div className="flex gap-3">
                  <Button variant="secondary" className={isHelper && !sel.c.assigned_to ? "px-6" : "flex-1"} onClick={() => nav(`/pripad/${sel.c.id}`)}>Detail</Button>
                  {isHelper && !sel.c.assigned_to && (sel.c.status === "new" || sel.c.status === "verified") && (
                    <Button className="flex-1 whitespace-nowrap" icon="navigation" busy={busy} onClick={() => claim(sel.c)}>Jedu pro něj</Button>
                  )}
                </div>
              </>
            )}
            {sel.kind === "facility" && (
              <>
                <CardHead title={sel.f.name} sub={[sel.f.kind === "vet" ? "Veterinář" : "Záchranná stanice", sel.f.address].filter(Boolean).join(" · ")} onClose={() => setSel(null)} />
                {sel.f.not_recommended
                  ? <p className="rounded-2xl bg-critical-soft p-3 text-[0.9375rem] font-semibold">{sel.f.warning_note ?? "Komunita toto místo nedoporučuje."}</p>
                  : <p className="text-[0.9375rem] text-muted">{sel.f.accepts_pigeons ? "Přijímá holuby" : "Holuby nepřijímá"}{sel.f.opening_hours ? ` · ${sel.f.opening_hours}` : ""}</p>}
                <div className="flex gap-3">
                  <Button variant="secondary" className="flex-1" onClick={() => nav("/adresar")}>Adresář</Button>
                  {sel.f.phone && <a href={`tel:${sel.f.phone.replace(/\s/g, "")}`} className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary font-semibold text-on-primary shadow-card"><Icon name="phone" />Zavolat</a>}
                </div>
              </>
            )}
            {sel.kind === "loft" && (
              <>
                <CardHead title={sel.l.name} sub={sel.l.address ?? "Holubník"} onClose={() => setSel(null)} />
                <Button block variant="secondary" onClick={() => nav(`/holubniky/${sel.l.id}`)}>Otevřít holubník</Button>
              </>
            )}
            {sel.kind === "danger" && (
              <>
                <CardHead title={`Nebezpečné místo: ${DANGER_LABEL[sel.d.kind]}`} sub={sel.d.is_verified ? "Ověřeno koordinátorem" : "Čeká na ověření"} onClose={() => setSel(null)} />
                {sel.d.note && <p>{sel.d.note}</p>}
              </>
            )}
          </div>
        </div>
      )}

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Vrstvy a filtry"
        footer={<div className="flex gap-3"><Button variant="secondary" onClick={() => setFilters(DEFAULTS)}>Výchozí</Button><Button block onClick={() => setSheet(false)}>Zobrazit {visibleCases.length} případů</Button></div>}>
        <Section title="Co ukázat na mapě">
          <div className="divide-y divide-line rounded-3xl bg-surface px-4 shadow-card">
            <Toggle checked={filters.layers.cases} onChange={(v) => setLayer("cases", v)} label="Případy" hint="Holubi, kteří potřebují pomoc" />
            <Toggle checked={filters.layers.help} onChange={(v) => setLayer("help", v)} label="Veterináři a záchranné stanice" />
            <Toggle checked={filters.layers.lofts} onChange={(v) => setLayer("lofts", v)} label="Holubníky" />
            <Toggle checked={filters.layers.danger} onChange={(v) => setLayer("danger", v)} label="Nebezpečná místa" hint="Sítě, hroty, sklo" />
          </div>
        </Section>
        <Section title="Okruh kolem mě">
          <div className="flex flex-wrap gap-2">
            <Chip active={!filters.radius} onClick={() => set({ radius: null })}>Vše</Chip>
            {([2, 5, 10, 25] as Radius[]).map((r) => <Chip key={r} active={filters.radius === r} onClick={() => { set({ radius: r }); if (!me) void locate(); }}>{r} km</Chip>)}
          </div>
          {filters.radius && !me && <p className="px-1 text-sm text-muted">Pro okruh potřebujeme znát vaši polohu. Povolte ji prosím v prohlížeči.</p>}
        </Section>
        <Section title="Typ případu">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(TYPE_LABEL) as CaseType[]).map((t) => (
              <Chip key={t} active={filters.types.includes(t)} onClick={() => set({ types: filters.types.includes(t) ? filters.types.filter((x) => x !== t) : [...filters.types, t] })}>{TYPE_LABEL[t]}</Chip>
            ))}
          </div>
        </Section>
        <div className="rounded-3xl bg-surface px-4 shadow-card">
          <Toggle checked={filters.onlyUnassigned} onChange={(v) => set({ onlyUnassigned: v })} label="Jen nepřiřazené" hint="Případy, které ještě nikdo nepřevzal" />
        </div>
        <Section title="Barvy pinů">
          <div className="flex flex-wrap gap-x-4 gap-y-2 px-1">
            {URGENCY_ORDER.map((u) => <span key={u} className="flex items-center gap-2 text-[0.9375rem]"><span className="size-4 rounded-full" style={{ background: URGENCY_VAR[u] }} />{URGENCY_LABEL[u]}</span>)}
          </div>
          <p className="px-1 text-sm text-muted">Poloha případů je na veřejné mapě záměrně posunutá asi o 200 m. Přesné místo vidí jen ten, kdo případ převzal.</p>
        </Section>
      </Sheet>
    </div>
  );
}

function CardHead({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-tight font-bold">{title}</h2>
        {sub && <p className="text-[0.9375rem] text-muted">{sub}</p>}
      </div>
      <button type="button" aria-label="Zavřít" onClick={onClose} className="-mt-2 -mr-2 grid size-11 place-items-center rounded-full active:bg-surface-2"><Icon name="close" /></button>
    </div>
  );
}
