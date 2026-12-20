import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { distKm } from "@shared/rules.ts";
import { repo } from "@/data";
import type { CasePublic } from "@/data/types";
import { CaseCard } from "@/components/CaseCard";
import { useAuth } from "@/lib/auth";
import { watchPosition, type LatLng } from "@/lib/geo";
import { TYPE_LABEL, URGENCY_ORDER, fmtKm, isClosed, timeAgo } from "@/lib/labels";
import { myReports } from "@/lib/offlineQueue";
import { Button, Card, Empty, Icon, Loading, Page, Row, RowGroup, Section, Tabs, UrgencyBadge, useAction, useAsync } from "@/ui";

type Tab = "mine" | "free" | "transports" | "all";

export default function MyCasesScreen() {
  const { user, isHelper } = useAuth();
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem("hs-cases-tab") as Tab) || "mine");
  const [me, setMe] = useState<LatLng | null>(null);
  useEffect(() => { sessionStorage.setItem("hs-cases-tab", tab); }, [tab]);
  useEffect(() => watchPosition(setMe), []);

  const open = useAsync(() => repo.listCases({ onlyOpen: true }), []);
  const mine = useAsync(() => (user ? repo.listMyCases() : Promise.resolve([] as CasePublic[])), [user?.id]);
  const transports = useAsync(() => (isHelper ? repo.listOpenTransports() : Promise.resolve([])), [isHelper]);
  useEffect(() => repo.subscribeCases(() => { void open.reload(); void mine.reload(); void transports.reload(); }), [open.reload, mine.reload, transports.reload]);

  const dist = (c: CasePublic) => (me ? fmtKm(distKm(me.lat, me.lng, c.lat, c.lng)) : null);
  const free = useMemo(() => (open.data ?? []).filter((c) => !c.assigned_to && (c.status === "new" || c.status === "verified"))
    .sort((a, b) => URGENCY_ORDER.indexOf(a.urgency) - URGENCY_ORDER.indexOf(b.urgency) || a.created_at.localeCompare(b.created_at)), [open.data]);
  const tCount = transports.data?.filter((t) => t.from_user !== user?.id).length ?? 0;

  return (
    <Page title="Případy" subtitle={open.data ? `${open.data.length} otevřených · ${free.length} čeká na převzetí` : undefined}>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: "mine", label: "Moje" },
        { value: "free", label: <Count label="Volné" n={free.length} /> },
        ...(isHelper ? [{ value: "transports" as Tab, label: <Count label="Převozy" n={tCount} /> }] : []),
        { value: "all", label: "Vše" },
      ]} />

      {tab === "mine" && <Mine user={!!user} loading={mine.loading} cases={mine.data ?? []} dist={dist} />}

      {tab === "free" && (open.loading && !open.data ? <Loading /> : free.length === 0
        ? <Empty icon="check" title="Všechno má svého strážce">Žádný holub teď nečeká na převzetí. Díky vám všem.</Empty>
        : <>
            {!isHelper && <p className="px-1 text-sm text-muted">Případy přebírají ověření dobrovolníci. {user ? "O ověření požádejte v profilu." : "Chcete se přidat? Přihlaste se."}</p>}
            {free.map((c) => <CaseCard key={c.id} c={c} distance={dist(c)} />)}
          </>)}

      {tab === "transports" && (transports.loading && !transports.data ? <Loading /> : (transports.data ?? []).length === 0
        ? <Empty icon="car" title="Nikdo teď nehledá odvoz">Jakmile někdo požádá o převoz holuba, objeví se to tady.</Empty>
        : (transports.data ?? []).map((t) => <TransportRequest key={t.id} t={t} mine={t.from_user === user?.id} onDone={() => void transports.reload()} />))}

      {tab === "all" && (open.loading && !open.data ? <Loading /> : (open.data ?? []).length === 0
        ? <Empty title="Žádné otevřené případy">Klidný den. Užijte si ho.</Empty>
        : (open.data ?? []).map((c) => <CaseCard key={c.id} c={c} distance={dist(c)} />))}
      {open.error && !open.data && tab !== "mine" && <Empty icon="wifiOff" title="Nepodařilo se načíst" action={<Button onClick={() => void open.reload()}>Zkusit znovu</Button>}>Zkontrolujte připojení.</Empty>}
    </Page>
  );
}

const Count = ({ label, n }: { label: string; n: number }) => (
  <span className="inline-flex items-center gap-1 whitespace-nowrap">{label}{n > 0 && <span className="tabular rounded-full bg-primary px-1.5 text-xs leading-5 font-bold text-on-primary">{n}</span>}</span>
);

function Mine({ user, loading, cases, dist }: { user: boolean; loading: boolean; cases: CasePublic[]; dist: (c: CasePublic) => string | null }) {
  const device = useMemo(() => myReports(), []);
  const ids = new Set(cases.map((c) => c.id));
  const deviceOnly = device.filter((r) => !ids.has(r.case_id));
  const active = cases.filter((c) => !isClosed(c.status));
  const done = cases.filter((c) => isClosed(c.status));

  if (loading && user) return <Loading />;
  if (!cases.length && !deviceOnly.length) {
    return (
      <Empty title="Zatím tu nic nemáte" action={<Link to="/nahlasit" className="inline-flex min-h-14 items-center gap-2 rounded-2xl bg-primary px-6 font-semibold text-on-primary"><Icon name="plus" />Našel jsem holuba</Link>}>
        {user ? "Tady uvidíte holuby, které jste nahlásili nebo máte na starosti." : "Tady uvidíte hlášení odeslaná z tohoto telefonu. Účet k tomu nepotřebujete."}
      </Empty>
    );
  }
  return (
    <>
      {active.length > 0 && <Section title="Probíhá">{active.map((c) => <CaseCard key={c.id} c={c} distance={dist(c)} />)}</Section>}
      {deviceOnly.length > 0 && (
        <Section title="Hlášení z tohoto telefonu">
          <RowGroup>
            {deviceOnly.map((r) => (
              <Row key={r.case_id} icon="eye" to={r.token ? `/sledovani/${r.token}` : `/pripad/${r.case_id}`} title="Sledovat hlášení" subtitle={`Odesláno ${timeAgo(r.created_at)}`} />
            ))}
          </RowGroup>
        </Section>
      )}
      {done.length > 0 && <Section title="Uzavřené">{done.map((c) => <CaseCard key={c.id} c={c} />)}</Section>}
      {!user && <p className="px-1 text-sm text-muted">S účtem uvidíte svá hlášení na všech zařízeních. <Link to="/prihlaseni" className="font-semibold text-primary-strong">Přihlásit se</Link></p>}
    </>
  );
}

function TransportRequest({ t, mine, onDone }: { t: Awaited<ReturnType<typeof repo.listOpenTransports>>[number]; mine: boolean; onDone: () => void }) {
  const { busy, run } = useAction();
  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-dove-soft text-dove"><Icon name="car" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{t.case ? TYPE_LABEL[t.case.type] : "Holub"} potřebuje odvoz</p>
          <p className="truncate text-[0.9375rem] text-muted">{t.case?.public_address ?? "Poloha v detailu"} · {timeAgo(t.created_at)}</p>
          {t.note && <p className="mt-1">{t.note}</p>}
          <p className="mt-1 text-sm text-muted">Žádá: {mine ? "vy" : t.from_name ?? "dobrovolník"}</p>
        </div>
        {t.case && <UrgencyBadge urgency={t.case.urgency} className="shrink-0" />}
      </div>
      <div className="flex gap-3">
        <Link to={`/pripad/${t.case_id}`} className="flex min-h-14 flex-1 items-center justify-center rounded-2xl border-2 border-line bg-surface font-semibold">Detail</Link>
        {!mine && <Button className="flex-1" icon="car" busy={busy} onClick={() => run(async () => { await repo.transportAction(t.id, "accept"); onDone(); }, "Díky! Domluvte se v chatu případu.")}>Vezmu to</Button>}
      </div>
    </Card>
  );
}
