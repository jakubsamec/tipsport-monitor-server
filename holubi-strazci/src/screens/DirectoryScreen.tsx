import { useEffect, useMemo, useState } from "react";
import { repo } from "@/data";
import type { Facility } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { PRAGUE, getPosition, navUrl, type LatLng } from "@/lib/geo";
import { fmtKm } from "@/lib/labels";
import { distKm } from "@shared/rules.ts";
import { Button, Card, Chip, Empty, Field, Icon, Loading, Notice, Page, Sheet, Textarea, cx, useAction, useAsync } from "@/ui";
import { MapView, type MapMarker } from "@/ui/MapView";

type Kind = "all" | "vet" | "rescue";

function Stars({ value, onChange, size = 20 }: { value: number; onChange?: (v: number) => void; size?: number }) {
  return (
    <span className="inline-flex" role={onChange ? "radiogroup" : "img"} aria-label={`Hodnocení ${value} z 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = <Icon name="star" size={size} className={n <= Math.round(value) ? "text-gold" : "text-line"} fill={n <= Math.round(value) ? "currentColor" : "none"} />;
        return onChange
          ? <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} z 5`} onClick={() => onChange(n)} className="grid size-12 place-items-center">{star}</button>
          : <span key={n}>{star}</span>;
      })}
    </span>
  );
}

export default function DirectoryScreen() {
  const { isHelper } = useAuth();
  const act = useAction();
  const q = useAsync(() => repo.listFacilities(), []);
  const [me, setMe] = useState<LatLng | null>(null);
  const [kind, setKind] = useState<Kind>("all");
  const [onlyPigeons, setOnlyPigeons] = useState(false);
  const [focus, setFocus] = useState<Facility | null>(null);
  const [rate, setRate] = useState<Facility | null>(null);
  const [stars, setStars] = useState(0);
  const [note, setNote] = useState("");

  useEffect(() => { getPosition(6000).then(setMe).catch(() => {}); }, []);

  const list = useMemo(() => {
    let l = (q.data ?? []).filter((f) => (kind === "all" || f.kind === kind) && (!onlyPigeons || (f.accepts_pigeons && !f.not_recommended)));
    const d = (f: Facility) => (me ? distKm(me.lat, me.lng, f.lat, f.lng) : 0);
    l = [...l].sort((a, b) => Number(a.not_recommended) - Number(b.not_recommended) || d(a) - d(b) || a.name.localeCompare(b.name, "cs"));
    return l;
  }, [q.data, kind, onlyPigeons, me]);

  const markers: MapMarker[] = useMemo(() => list.map((f) => ({
    id: f.id, lat: f.lat, lng: f.lng, title: f.name,
    color: f.not_recommended ? "var(--watch)" : f.kind === "vet" ? "var(--normal)" : "var(--primary)",
    icon: f.not_recommended ? "alert" : f.kind === "vet" ? "cross" : "home",
    onClick: () => { setFocus(f); document.getElementById(`fac-${f.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); },
  })), [list]);

  const center = focus ?? me ?? (list[0] ? { lat: list[0].lat, lng: list[0].lng } : PRAGUE);

  return (
    <Page title="Adresář pomoci" back subtitle="Veterináři a záchranné stanice" flush>
      <MapView center={center} zoom={12} markers={markers} me={me} recenterKey={focus?.id ?? (me ? "me" : "init")} fit={!focus && !me} className="h-56 w-full" />
      <div className="space-y-4 px-4 py-4">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <Chip active={kind === "all"} onClick={() => setKind("all")}>Vše</Chip>
          <Chip active={kind === "vet"} onClick={() => setKind("vet")} icon="cross">Veterináři</Chip>
          <Chip active={kind === "rescue"} onClick={() => setKind("rescue")} icon="home">Záchranné stanice</Chip>
          <Chip active={onlyPigeons} onClick={() => setOnlyPigeons(!onlyPigeons)} icon="bird">Berou holuby</Chip>
        </div>
        <Notice tone="info">Před cestou vždy zavolejte – ověříte si, že mají otevřeno a holuba přijmou.</Notice>

        {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <Notice tone="warn" title="Adresář se nepodařilo načíst">{q.error}</Notice>
          : list.length === 0 ? <Empty icon="cross" title="Nic jsme nenašli">Zkuste zrušit filtr.</Empty> : list.map((f) => (
            <div key={f.id} id={`fac-${f.id}`}>
              <Card className={cx("space-y-3", focus?.id === f.id && "ring-2 ring-primary")}>
                <div className="flex items-start gap-3">
                  <span className={cx("grid size-11 shrink-0 place-items-center rounded-2xl", f.kind === "vet" ? "bg-normal-soft text-normal" : "bg-primary-soft text-primary-strong")}>
                    <Icon name={f.kind === "vet" ? "cross" : "home"} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold leading-tight">{f.name}</h3>
                    <p className="text-sm text-muted">
                      {f.kind === "vet" ? "Veterinář" : "Záchranná stanice"}{f.address ? ` · ${f.address}` : ""}{me ? ` · ${fmtKm(distKm(me.lat, me.lng, f.lat, f.lng))}` : ""}
                    </p>
                  </div>
                </div>
                {f.not_recommended && (
                  <Notice tone="danger" title="Komunita toto místo nedoporučuje">{f.warning_note ?? "Podle zkušeností dobrovolníků tu holubům nepomohou."}</Notice>
                )}
                <dl className="space-y-1.5 text-[0.9375rem]">
                  <div className="flex gap-2"><Icon name="clock" size={20} className="mt-0.5 shrink-0 text-muted" /><dd>{f.opening_hours ?? "Otvírací dobu neznáme"}</dd></div>
                  <div className="flex gap-2">
                    <Icon name={f.accepts_pigeons ? "check" : "close"} size={20} className={cx("mt-0.5 shrink-0", f.accepts_pigeons ? "text-primary-strong" : "text-critical")} />
                    <dd className="font-semibold">{f.accepts_pigeons ? "Přijímá holuby" : "Holuby nepřijímá"}</dd>
                  </div>
                  <div className="flex items-center gap-2">
                    {f.community_rating != null ? (
                      <>
                        <Stars value={f.community_rating} />
                        <dd className="tabular text-sm text-muted">{f.community_rating.toFixed(1).replace(".", ",")} · {f.rating_count}× ověření členové</dd>
                      </>
                    ) : <dd className="text-sm text-muted">Zatím bez hodnocení komunity</dd>}
                  </div>
                </dl>
                <div className="grid grid-cols-2 gap-2">
                  {f.phone
                    ? <a href={`tel:${f.phone.replace(/\s/g, "")}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-3 font-semibold text-on-primary shadow-card"><Icon name="phone" size={20} />Zavolat</a>
                    : <span className="grid min-h-12 place-items-center rounded-2xl bg-surface-2 text-sm text-muted">Bez telefonu</span>}
                  <a href={navUrl(f)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-line bg-surface px-3 font-semibold"><Icon name="navigation" size={20} />Navigovat</a>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {f.phone && <span className="tabular text-sm text-muted">{f.phone}</span>}
                  {isHelper && <Button variant="ghost" size="sm" icon="star" onClick={() => { setRate(f); setStars(0); setNote(""); }}>Ohodnotit</Button>}
                </div>
              </Card>
            </div>
          ))}
        <p className="px-1 text-sm text-muted">Hodnotit mohou jen ověření členové hejna, aby hodnocení odpovídalo skutečné zkušenosti s holuby.</p>
      </div>

      <Sheet open={!!rate} onClose={() => setRate(null)} title={rate?.name}
        footer={<Button block disabled={!stars} busy={act.busy} onClick={async () => {
          if (rate && await act.run(() => repo.rateFacility(rate.id, stars, note.trim() || null), "Děkujeme za hodnocení")) { setRate(null); await q.reload(); }
        }}>Uložit hodnocení</Button>}>
        <Field label="Jak tu pomohli holubovi?"><div><Stars value={stars} onChange={setStars} size={34} /></div></Field>
        <Field label="Zkušenost (nepovinné)" hint="Uvidí ji jen ověření členové. Pište věcně – co se stalo, ne dojmy o lidech.">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} />
        </Field>
      </Sheet>
    </Page>
  );
}
