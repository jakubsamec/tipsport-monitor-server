import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { repo } from "@/data";
import type { LoftLog, LoftLogType, LoftStats } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { PRAGUE, navUrl } from "@/lib/geo";
import { LOFT_LOG_LABEL, fmtDateTime } from "@/lib/labels";
import { Button, Card, Chip, Empty, Field, Icon, Input, Loading, Notice, Page, Row, RowGroup, Section, Sheet, Textarea, cx, useAction, useAsync, type IconName } from "@/ui";
import { MapView } from "@/ui/MapView";

const LOG_ICON: Record<LoftLogType, IconName> = { feeding: "bird", cleaning: "trash", egg_swap: "egg", count: "list", health: "cross" };
const day = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric" });

function exportCsv(name: string, logs: LoftLog[]) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["Datum", "Čas", "Typ", "Kdo", "Vyměněná vejce", "Počet holubů", "Poznámka"].map(esc).join(";")];
  for (const l of logs) {
    const d = new Date(l.created_at);
    rows.push([d.toLocaleDateString("cs-CZ"), d.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" }), LOFT_LOG_LABEL[l.log_type], l.user_name, l.eggs_swapped, l.pigeon_count, l.note].map(esc).join(";"));
  }
  // BOM + středník = český Excel otevře soubor správně na první pokus
  const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.toLowerCase().replace(/[^a-z0-9áčďéěíňóřšťúůýž]+/gi, "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function CountChart({ counts }: { counts: LoftStats["counts"] }) {
  const pts = counts.slice(-12);
  if (pts.length < 2) return <p className="text-sm text-muted">Graf se ukáže po dvou sčítáních.</p>;
  const max = Math.max(...pts.map((p) => p.count)), min = Math.min(...pts.map((p) => p.count));
  const span = Math.max(1, max - min);
  const xy = pts.map((p, i) => [4 + (i / (pts.length - 1)) * 92, 30 - ((p.count - min) / span) * 22] as const);
  return (
    <svg viewBox="0 0 100 40" className="w-full" role="img" aria-label={`Počty holubů: od ${pts[0].count} do ${pts[pts.length - 1].count}`}>
      <polyline points={xy.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--primary)" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.5" fill="var(--primary)" />)}
      <text x={xy[0][0]} y="38" fontSize="3.6" fill="var(--muted)">{new Date(pts[0].date).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" })}</text>
      <text x={xy[xy.length - 1][0]} y="38" fontSize="3.6" textAnchor="end" fill="var(--muted)">{new Date(pts[pts.length - 1].date).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" })}</text>
      <text x={xy[xy.length - 1][0]} y={xy[xy.length - 1][1] - 3} fontSize="4" fontWeight="700" textAnchor="end" fill="var(--ink)">{pts[pts.length - 1].count}</text>
    </svg>
  );
}

function LoftList() {
  const q = useAsync(() => repo.listLofts(), []);
  const lofts = q.data ?? [];
  return (
    <Page title="Holubníky" back subtitle="Humánní regulace: krmení, úklid, výměna vajec" flush>
      {lofts.length > 0 && (
        <MapView center={PRAGUE} zoom={11} fit className="h-52 w-full"
          markers={lofts.map((l) => ({ id: l.id, lat: l.lat, lng: l.lng, color: "var(--accent)", icon: "home" as const, title: l.name }))} />
      )}
      <div className="space-y-4 px-4 py-4">
        {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <Notice tone="warn" title="Nepodařilo se načíst">{q.error}</Notice>
          : lofts.length === 0 ? <Empty icon="home" title="Zatím žádný holubník">Holubníky přidává koordinátor regionu.</Empty> : (
            <RowGroup>{lofts.map((l) => <Row key={l.id} icon="home" title={l.name} subtitle={l.address} to={`/holubniky/${l.id}`} />)}</RowGroup>
          )}
        <Notice tone="info" title="Proč holubníky?">V městském holubníku mají holubi krmení a klid, dobrovolníci jim vyměňují vejce za atrapy. Hejno se tak drží zdravé a nepřerůstá – bez sítí a hrotů.</Notice>
      </div>
    </Page>
  );
}

function LoftDetail({ id }: { id: string }) {
  const { user, isHelper, isStaff } = useAuth();
  const act = useAction();
  const q = useAsync(async () => {
    const lofts = await repo.listLofts();
    const loft = lofts.find((l) => l.id === id) ?? null;
    if (!loft) return null;
    const stats = await repo.loftStats(id);
    const [logs, shifts] = isHelper ? await Promise.all([repo.listLoftLogs(id, 200), repo.listShifts(id)]) : [[], []];
    return { loft, stats, logs, shifts };
  }, [id, isHelper]);

  const [logOpen, setLogOpen] = useState(false);
  const [type, setType] = useState<LoftLogType>("feeding");
  const [eggs, setEggs] = useState("");
  const [count, setCount] = useState("");
  const [note, setNote] = useState("");
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftDate, setShiftDate] = useState(new Date().toISOString().slice(0, 10));
  const [shiftType, setShiftType] = useState<"feeding" | "cleaning">("feeding");

  const d = q.data;
  const canManage = !!d && (isStaff || d.loft.manager_id === user?.id);
  const byDay = useMemo(() => {
    const m = new Map<string, NonNullable<typeof d>["shifts"]>();
    for (const s of d?.shifts ?? []) m.set(s.shift_date, [...(m.get(s.shift_date) ?? []), s]);
    return [...m.entries()].slice(0, 10);
  }, [d?.shifts]);

  if (q.loading && !d) return <Page title="Holubník" back="/holubniky"><Loading /></Page>;
  if (!d) return <Page title="Holubník" back="/holubniky"><Empty icon="home" title="Holubník jsme nenašli">{q.error}</Empty></Page>;
  const { loft, stats, logs } = d;

  const saveLog = async () => {
    if (type === "egg_swap" && !(Number(eggs) > 0)) throw new Error("Zadejte, kolik vajec jste vyměnili.");
    if (type === "count" && !(Number(count) >= 0 && count !== "")) throw new Error("Zadejte počet holubů.");
    if (type === "health" && !note.trim()) throw new Error("Popište, co jste pozorovali.");
    await repo.addLoftLog({ loft_id: id, log_type: type, eggs_swapped: type === "egg_swap" ? Number(eggs) : null, pigeon_count: type === "count" ? Number(count) : null, note: note.trim() || null });
    setEggs(""); setCount(""); setNote("");
    await q.reload();
  };

  return (
    <Page title={loft.name} back="/holubniky" subtitle={loft.address}
      action={<a href={navUrl(loft)} target="_blank" rel="noreferrer" aria-label="Navigovat" className="grid size-12 place-items-center rounded-full"><Icon name="navigation" /></a>}>
      {isHelper && <Button block icon="plus" onClick={() => setLogOpen(true)}>Zapsat do deníku</Button>}
      <Section title="Statistiky pro město">
        <div className="grid grid-cols-2 gap-3">
          {([[stats.eggs_swapped_year, "vajec vyměněno letos"], [stats.eggs_swapped_total, "vajec vyměněno celkem"], [stats.last_count ?? "–", "holubů při posledním sčítání"], [`${stats.feedings_30d} / ${stats.cleanings_30d}`, "krmení / úklidů za 30 dní"]] as const).map(([v, l]) => (
            <div key={l} className="rounded-3xl bg-surface p-4 shadow-card">
              <p className="tabular text-2xl leading-none font-bold">{v}</p>
              <p className="mt-1.5 text-sm leading-tight text-muted">{l}</p>
            </div>
          ))}
        </div>
        <Card className="space-y-1"><p className="text-sm font-semibold text-muted">Vývoj počtu holubů</p><CountChart counts={stats.counts} /></Card>
      </Section>

      {!isHelper ? (
        <Notice tone="info" title="Směny a deník vidí ověření členové">Chcete pomáhat v holubníku? Vyplňte profil a koordinátor vás ověří.</Notice>
      ) : (
        <>
          <Section title="Směny" action={canManage ? <Button variant="ghost" size="sm" icon="plus" onClick={() => setShiftOpen(true)}>Přidat</Button> : undefined}>
            {byDay.length === 0 ? <Card><p className="text-muted">Žádné vypsané směny. {canManage ? "Přidejte první." : "Vypisuje je správce holubníku."}</p></Card> : (
              <Card className="divide-y divide-line py-1">
                {byDay.map(([date, shifts]) => (
                  <div key={date} className="space-y-2 py-3">
                    <p className="text-sm font-bold text-muted">{day(date)}</p>
                    {shifts.map((s) => {
                      const mine = s.user_id === user?.id;
                      return (
                        <div key={s.id} className="flex items-center gap-3">
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold">{s.shift_type === "feeding" ? "Krmení" : "Úklid"}</span>
                            <span className={cx("block truncate text-sm", s.user_id ? "text-muted" : "font-semibold text-urgent")}>{s.user_id ? (mine ? "Jdu já" : s.user_name ?? "Obsazeno") : "Volná směna"}</span>
                          </span>
                          {!s.user_id && <Button size="sm" variant="soft" disabled={act.busy} onClick={() => act.run(async () => { await repo.setShift(s.id, true); await q.reload(); }, "Jste zapsáni. Díky!")}>Vezmu si</Button>}
                          {mine && <Button size="sm" variant="secondary" disabled={act.busy} onClick={() => act.run(async () => { await repo.setShift(s.id, false); await q.reload(); }, "Směna je zase volná")}>Odepsat</Button>}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </Card>
            )}
          </Section>

          <Section title={`Deník · ${logs.length}`} action={logs.length > 0 ? <Button variant="ghost" size="sm" icon="download" onClick={() => exportCsv(loft.name, logs)}>Export CSV</Button> : undefined}>
            {logs.length === 0 ? <Card><p className="text-muted">Deník je zatím prázdný.</p></Card> : (
              <Card className="divide-y divide-line py-1">
                {logs.slice(0, 30).map((l) => (
                  <div key={l.id} className="flex gap-3 py-2.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-surface-2 text-dove"><Icon name={LOG_ICON[l.log_type]} size={20} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {LOFT_LOG_LABEL[l.log_type]}
                        {l.eggs_swapped != null && <span className="tabular"> · {l.eggs_swapped} vajec</span>}
                        {l.pigeon_count != null && <span className="tabular"> · {l.pigeon_count} holubů</span>}
                      </p>
                      {l.note && <p className="text-[0.9375rem]">{l.note}</p>}
                      <p className="text-sm text-muted">{l.user_name ?? "Dobrovolník"} · {fmtDateTime(l.created_at)}</p>
                    </div>
                  </div>
                ))}
                {logs.length > 30 && <p className="py-3 text-center text-sm text-muted">Starší záznamy najdete v exportu CSV.</p>}
              </Card>
            )}
          </Section>
        </>
      )}

      <Sheet open={logOpen} onClose={() => setLogOpen(false)} title="Zápis do deníku"
        footer={<Button block busy={act.busy} onClick={async () => { if (await act.run(saveLog, "Zapsáno. Díky za směnu!")) setLogOpen(false); }}>Uložit zápis</Button>}>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(LOFT_LOG_LABEL) as LoftLogType[]).map((t) => <Chip key={t} active={type === t} onClick={() => setType(t)} icon={LOG_ICON[t]}>{LOFT_LOG_LABEL[t]}</Chip>)}
        </div>
        {type === "egg_swap" && <Field label="Kolik vajec jste vyměnili za atrapy?"><Input type="number" inputMode="numeric" min={0} value={eggs} onChange={(e) => setEggs(e.target.value)} /></Field>}
        {type === "count" && <Field label="Kolik holubů jste napočítali?"><Input type="number" inputMode="numeric" min={0} value={count} onChange={(e) => setCount(e.target.value)} /></Field>}
        <Field label={type === "health" ? "Co jste pozorovali?" : "Poznámka (nepovinné)"} hint={type === "health" ? "Popisujte, co vidíte – např. „kulhá“, „načepýřený“. Diagnózu nechte veterináři." : undefined}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
      </Sheet>

      <Sheet open={shiftOpen} onClose={() => setShiftOpen(false)} title="Nová směna"
        footer={<Button block busy={act.busy} onClick={async () => { if (await act.run(async () => { await repo.addShift(id, shiftDate, shiftType); await q.reload(); }, "Směna vypsána")) setShiftOpen(false); }}>Vypsat směnu</Button>}>
        <Field label="Den"><Input type="date" value={shiftDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setShiftDate(e.target.value)} /></Field>
        <div className="flex gap-2">
          <Chip active={shiftType === "feeding"} onClick={() => setShiftType("feeding")}>Krmení</Chip>
          <Chip active={shiftType === "cleaning"} onClick={() => setShiftType("cleaning")}>Úklid</Chip>
        </div>
      </Sheet>
    </Page>
  );
}

export default function LoftsScreen() {
  const { id } = useParams();
  return id ? <LoftDetail key={id} id={id} /> : <LoftList />;
}
