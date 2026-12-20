// Detail případu: fotky, stav, přesná poloha (jen účastníci), akce, převozy, časová osa, chat.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { distKm } from "@shared/rules.ts";
import { repo } from "@/data";
import type { CaseAction, CaseDetail, CasePhoto, CasePublic, CaseType, PhotoKind, Transport, Urgency } from "@/data/types";
import { StatusProgress } from "@/components/StatusProgress";
import { useObjectUrl } from "@/components/useObjectUrl";
import { useAuth } from "@/lib/auth";
import { getPosition, navUrl } from "@/lib/geo";
import { CHOICE_LABEL, STATUS_LABEL, TYPE_LABEL, URGENCY_LABEL, URGENCY_ORDER, eventLabel, fmtDateTime, fmtKm, isClosed, timeAgo } from "@/lib/labels";
import { processPhoto } from "@/lib/photos";
import { Avatar, Button, Card, Chip, Empty, Field, Icon, IconButton, Input, Loading, Page, Section, Select, Sheet, Spinner, StatusBadge, Tabs, Textarea, Toggle, UrgencyBadge, cx, useAction, useAsync, useToast } from "@/ui";
import { MapView } from "@/ui/MapView";

type Tab = "overview" | "timeline" | "chat";
type SheetKind = null | "claim" | "verify" | "treated" | "string" | "release" | "transport" | "kudos" | "merge" | "more";
interface Confirm { action: CaseAction; title: string; body?: string; noteLabel?: string; danger?: boolean; ok: string; meta?: Record<string, unknown> }

const ETAS = [5, 10, 15, 30, 45, 60];
const PHOTO_KIND_LABEL: Record<PhotoKind, string> = { before: "Před", after: "Po", release: "Vypuštění", location: "Místo" };
const TRANSPORT_LABEL: Record<Transport["status"], string> = { requested: "Hledá se řidič", accepted: "Řidič domluven", handed_over: "Předáno, čeká na potvrzení", confirmed: "Předávka potvrzena", cancelled: "Zrušeno" };
const STRING_STATUSES = ["claimed", "en_route", "secured", "handed_over", "in_care", "in_treatment"];
const RELEASE_CHECKS = [
  "Létá jistě a bez potíží",
  "Sám žere a pije",
  "Rány jsou zhojené, peří v pořádku",
  "Je sucho, bez mrazu a je dost světla (ideálně dopoledne)",
  "Vypouštím u hejna, nejlépe na původním místě",
];

export default function CaseScreen() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const { user, profile, isHelper, isStaff } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [note, setNote] = useState("");
  const [viewer, setViewer] = useState<CasePhoto | null>(null);
  const { busy, run } = useAction();

  const detail = useAsync(() => repo.getCase(id), [id, user?.id]);
  const photos = useAsync(() => repo.listPhotos(id), [id, user?.id]);
  const events = useAsync(() => repo.listEvents(id).catch(() => []), [id, user?.id]);
  const transports = useAsync(() => (isHelper ? repo.listTransports(id) : Promise.resolve([])), [id, isHelper]);
  const hasPriv = !!detail.data?.priv;
  const messages = useAsync(() => (hasPriv ? repo.listMessages(id) : Promise.resolve([])), [id, hasPriv]);

  const reloadAll = () => { void detail.reload(); void events.reload(); void photos.reload(); void transports.reload(); };
  useEffect(() => repo.subscribeCases((ch) => { if (ch.id === id) { void detail.reload(); void events.reload(); } }), [id, detail.reload, events.reload]);
  useEffect(() => {
    if (!user) return;
    return repo.subscribeCase(id, (what) => {
      if (what === "event") { void events.reload(); void detail.reload(); }
      if (what === "message") void messages.reload();
      if (what === "transport") { void transports.reload(); void detail.reload(); }
    });
  }, [id, user?.id, events.reload, detail.reload, messages.reload, transports.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = detail.data;
  const pub = d?.pub;
  const canClaim = !!pub && isHelper && !pub.assigned_to && (pub.status === "new" || pub.status === "verified");

  // odkaz z push notifikace „Jedu pro něj"
  useEffect(() => {
    if (params.get("prevzit") && pub) {
      if (canClaim) setSheet("claim");
      else if (pub.assigned_to && pub.assigned_to !== user?.id) toast.show("Tenhle případ už převzal někdo jiný.");
      params.delete("prevzit");
      setParams(params, { replace: true });
    }
  }, [pub?.id, canClaim]); // eslint-disable-line react-hooks/exhaustive-deps

  if (detail.loading && !d) return <Page title="Případ" back><Loading /></Page>;
  if (!d || !pub) {
    return (
      <Page title="Případ" back>
        <Empty icon="alert" title={detail.error ? "Nepodařilo se načíst" : "Případ jsme nenašli"} action={detail.error ? <Button onClick={() => void detail.reload()}>Zkusit znovu</Button> : undefined}>
          {detail.error ? "Zkontrolujte připojení." : "Možná byl sloučen s jiným hlášením."}
        </Empty>
      </Page>
    );
  }

  const priv = d.priv;
  const closed = isClosed(pub.status);
  const isAssigned = !!user && pub.assigned_to === user.id;
  const isCoord = isStaff && (profile?.role === "admin" || profile?.region === pub.region);
  const canAct = isAssigned || isCoord;
  const list = photos.data ?? [];
  const hasBefore = list.some((p) => p.kind === "before");
  const hasAfter = list.some((p) => p.kind === "after");
  const stringDone = (events.data ?? []).some((e) => e.event_type === "string_treated");
  // šňůrkáč: ošetření lze zapsat i bez uzavření případu (holub jde dál do péče)
  const canString = pub.type === "string_foot" && isAssigned && STRING_STATUSES.includes(pub.status) && !stringDone;

  const act = (action: CaseAction, okMsg: string, n?: string | null, meta?: Record<string, unknown>) =>
    run(async () => {
      await repo.caseAction(id, action, n?.trim() || null, meta);
      setSheet(null); setConfirm(null); setNote("");
      reloadAll();
    }, okMsg);
  const ask = (c: Confirm) => { setNote(""); setSheet(null); setConfirm(c); };

  // ── hlavní akce podle stavu ──
  const primary: ReactNode[] = [];
  const secondary: { label: string; onClick: () => void; danger?: boolean }[] = [];
  const sNotSaved = { label: "Nepodařilo se zachránit", danger: true, onClick: () => ask({ action: "not_saved", title: "Nepodařilo se zachránit", body: "Je nám to líto. Děkujeme, že jste to zkusili – i to se počítá.", noteLabel: "Co se stalo (nepovinné)", danger: true, ok: "Uzavřít případ" }) };
  const sUnconfirmed = { label: "Holub na místě není", onClick: () => ask({ action: "unconfirmed", title: "Nepotvrzeno", body: "Holuba se nepodařilo najít nebo hlášení neodpovídá skutečnosti.", noteLabel: "Poznámka (nepovinné)", ok: "Uzavřít jako nepotvrzené" }) };
  const sTreated = { label: "Ošetřeno na místě a vypuštěno", onClick: () => setSheet("treated") };
  const sTransport = { label: "Požádat o převoz", onClick: () => setSheet("transport") };
  const secureBtn = (v: "primary" | "secondary") => <Button key="sec" block variant={v} icon="box" onClick={() => ask({ action: "secured", title: "Holub je v krabici", noteLabel: "Jak na tom je? (nepovinné)", ok: "Potvrdit zabezpečení" })}>Mám ho v krabici</Button>;

  if (!closed) {
    if (canClaim) primary.push(<Button key="claim" block icon="navigation" onClick={() => setSheet("claim")}>Jedu pro něj</Button>);
    if (pub.status === "new" && isHelper && (!pub.is_mine || isCoord)) primary.push(<Button key="verify" block variant="secondary" icon="check" onClick={() => setSheet("verify")}>Ověřit hlášení</Button>);
    if ((pub.status === "new" || pub.status === "verified") && isCoord) secondary.push(sUnconfirmed, sNotSaved);
    if (canAct) {
      const unclaim = { label: "Nemůžu, vrátit případ ostatním", onClick: () => ask({ action: "unclaim", title: "Vrátit případ", body: "Případ se vrátí mezi volné a ostatní dostanou šanci ho převzít. To je v pořádku – lepší než nechat holuba čekat.", noteLabel: "Vzkaz pro ostatní (nepovinné)", ok: "Vrátit případ" }) };
      switch (pub.status) {
        case "claimed":
          primary.push(<Button key="route" block icon="navigation" busy={busy} onClick={() => act("en_route", "Šťastnou cestu!", null, { eta_minutes: pub.eta_minutes })}>Vyrážím</Button>, secureBtn("secondary"));
          secondary.push(sTreated, unclaim, sUnconfirmed, sNotSaved);
          break;
        case "en_route":
          primary.push(secureBtn("primary"));
          secondary.push(sTreated, unclaim, sUnconfirmed, sNotSaved);
          break;
        case "secured":
          primary.push(
            <Button key="ho" block icon="users" onClick={() => ask({ action: "handed_over", title: "Předáno pečovateli nebo veterináři", body: "Předáváte jinému členovi hejna? Použijte raději „Požádat o převoz“ – předávku pak potvrdí obě strany.", noteLabel: "Komu a kam (nepovinné)", ok: "Potvrdit předání" })}>Předal jsem ho dál</Button>,
            <Button key="care" block variant="secondary" icon="heart" onClick={() => ask({ action: "in_care", title: "Beru ho do péče", noteLabel: "Poznámka (nepovinné)", ok: "Vzít do péče" })}>Nechám si ho v péči</Button>,
          );
          secondary.push(sTransport, sTreated, { label: "Je v léčbě u veterináře", onClick: () => ask({ action: "in_treatment", title: "V léčbě", noteLabel: "Kde a s čím (nepovinné)", ok: "Zapsat léčbu" }) }, sNotSaved);
          break;
        case "handed_over":
          primary.push(
            <Button key="care" block icon="heart" onClick={() => ask({ action: "in_care", title: "V péči", noteLabel: "Poznámka (nepovinné)", ok: "Zapsat péči" })}>Je v péči</Button>,
            <Button key="treat" block variant="secondary" icon="cross" onClick={() => ask({ action: "in_treatment", title: "V léčbě", noteLabel: "Kde a s čím (nepovinné)", ok: "Zapsat léčbu" })}>Je v léčbě</Button>,
          );
          secondary.push(sTransport, sNotSaved);
          break;
        case "in_care":
          primary.push(
            <Button key="day" block icon="calendar" onClick={() => ask({ action: "care_day", title: "Zapsat den péče", body: "Jeden zápis denně. Noční krmení se pozná podle času zápisu.", noteLabel: "Jak se mu dnes daří?", ok: "Zapsat den péče", meta: { night: new Date().getHours() >= 22 || new Date().getHours() < 5 } })}>Zapsat den péče</Button>,
            <Button key="ready" block variant="secondary" icon="feather" onClick={() => ask({ action: "ready_for_release", title: "Připraven k vypuštění", body: "Holub létá, sám žere a je zdravý.", noteLabel: "Poznámka (nepovinné)", ok: "Označit jako připraveného" })}>Je připraven k vypuštění</Button>,
          );
          secondary.push(sTransport, { label: "Potřebuje léčbu u veterináře", onClick: () => ask({ action: "in_treatment", title: "V léčbě", noteLabel: "Kde a s čím (nepovinné)", ok: "Zapsat léčbu" }) }, sNotSaved);
          break;
        case "in_treatment":
          primary.push(
            <Button key="care" block icon="heart" onClick={() => ask({ action: "in_care", title: "Zpět v péči", noteLabel: "Poznámka (nepovinné)", ok: "Zapsat péči" })}>Léčba skončila, je v péči</Button>,
            <Button key="ready" block variant="secondary" icon="feather" onClick={() => ask({ action: "ready_for_release", title: "Připraven k vypuštění", noteLabel: "Poznámka (nepovinné)", ok: "Označit jako připraveného" })}>Je připraven k vypuštění</Button>,
          );
          secondary.push(sTransport, sNotSaved);
          break;
        case "ready_for_release":
          primary.push(<Button key="rel" block icon="feather" onClick={() => setSheet("release")}>Vypustit a vystavit letovou kartu</Button>);
          secondary.push(sTransport, { label: "Ještě potřebuje péči", onClick: () => ask({ action: "in_care", title: "Zpět do péče", noteLabel: "Proč (nepovinné)", ok: "Vrátit do péče" }) }, sNotSaved);
          break;
      }
      // šňůrkáč: ošetření lze zapsat i bez uzavření případu (holub jde dál do péče)
    }
    if (isHelper && !pub.assigned_to) secondary.push({ label: "Je to duplicita jiného případu", onClick: () => setSheet("merge") });
  }
  if (isCoord && !priv?.no_reward) secondary.push({ label: "Bez odměny (zdravé mládě, omyl)", onClick: () => ask({ action: "no_reward", title: "Případ bez odměny", body: "Za tento případ se neudělí žádná Zrnka ani odznaky. Použijte u odneseného zdravého opeřeného mláděte nebo zjevného omylu.", noteLabel: "Důvod", ok: "Potvrdit" }) });
  const canKudos = !!user && !!pub.assigned_to && pub.assigned_to !== user.id;

  return (
    <Page
      title={TYPE_LABEL[pub.type]}
      subtitle={`${pub.public_address ?? "Poloha na mapě"} · ${timeAgo(pub.created_at)}`}
      back
      flush
      action={secondary.length ? <IconButton icon="menu" label="Další akce" onClick={() => setSheet("more")} /> : undefined}
      footer={primary.length ? <div className="grid gap-2">{primary}</div> : undefined}
    >
      {/* fotky */}
      {list.length > 0 ? (
        <div className="flex snap-x gap-2 overflow-x-auto px-4 pt-4">
          {list.map((p) => (
            <button key={p.id} type="button" onClick={() => setViewer(p)} className="relative shrink-0 snap-start overflow-hidden rounded-3xl bg-surface-2 shadow-card" aria-label={`Fotka: ${PHOTO_KIND_LABEL[p.kind]}`}>
              <img src={list.length === 1 && !(priv && !closed) ? p.url : p.thumb_url} alt="" loading="lazy" className={cx("object-cover", list.length === 1 && !(priv && !closed) ? "h-56 w-[calc(100vw-2rem)] max-w-2xl" : "size-40")} />
              <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-bold text-white">{PHOTO_KIND_LABEL[p.kind]}{!p.is_public ? " · neveřejná" : ""}</span>
            </button>
          ))}
          {priv && !closed && <AddPhoto caseId={id} onDone={() => void photos.reload()} tile />}
        </div>
      ) : (
        <div className="px-4 pt-4">
          <div className="grid h-32 place-items-center rounded-3xl bg-surface-2 text-dove">
            {photos.loading ? <Spinner /> : priv && !closed ? <AddPhoto caseId={id} onDone={() => void photos.reload()} /> : <Icon name="bird" size={44} />}
          </div>
        </div>
      )}

      <div className="space-y-4 px-4 py-4">
        {/* stav */}
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <UrgencyBadge urgency={pub.urgency} />
            <StatusBadge status={pub.status} />
            {pub.escalation_level > 0 && !closed && <span className="rounded-full bg-critical-soft px-2.5 py-1 text-sm font-bold text-critical">Eskalováno</span>}
            {pub.quick_mode && <span className="rounded-full bg-surface-2 px-2.5 py-1 text-sm font-semibold text-muted">Rychlé hlášení</span>}
            {stringDone && <span className="rounded-full bg-primary-soft px-2.5 py-1 text-sm font-semibold text-primary-strong">Šňůrky ošetřeny</span>}
          </div>
          <StatusProgress status={pub.status} />
          {pub.assignee_name ? (
            <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
              <Link to={`/profil/${pub.assigned_to}`}><Avatar name={pub.assignee_name} /></Link>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{isAssigned ? "Máte ho na starosti vy" : pub.assignee_name}</p>
                <p className="text-sm text-muted">
                  {(pub.status === "claimed" || pub.status === "en_route") && pub.eta_minutes ? `Na místě asi za ${pub.eta_minutes} min` : pub.claimed_at ? `Převzato ${timeAgo(pub.claimed_at)}` : "Stará se o holuba"}
                </p>
              </div>
              {canKudos && <Button size="sm" variant="soft" icon="heart" onClick={() => setSheet("kudos")}>Díky</Button>}
            </div>
          ) : !closed ? (
            <p className="flex items-center gap-2 font-semibold text-urgent"><Icon name="clock" size={20} />Čeká na dobrovolníka, nahlášeno {timeAgo(pub.created_at)}</p>
          ) : null}
          {!user && !closed && <p className="text-[0.9375rem] text-muted">Chcete pomáhat? <Link to="/prihlaseni" className="font-semibold text-primary-strong">Přihlaste se</Link> a staňte se dobrovolníkem.</p>}
        </Card>

        <Tabs value={tab} onChange={setTab} tabs={[{ value: "overview", label: "Přehled" }, { value: "timeline", label: "Časová osa" }, ...(priv ? [{ value: "chat" as Tab, label: `Chat${messages.data?.length ? ` (${messages.data.length})` : ""}` }] : [])]} />

        {tab === "overview" && (
          <>
            {canString && (
              <Card className="space-y-3 border-2 border-primary">
                <div className="flex gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary-strong"><Icon name="scissors" /></span>
                  <div className="min-w-0">
                    <h3 className="leading-tight font-bold">Rozmotali jste mu nohy?</h3>
                    <p className="text-[0.9375rem] text-muted">Zapište ošetření s fotkou před a po. Případ zůstane otevřený.</p>
                  </div>
                </div>
                <Button block variant="soft" icon="camera" onClick={() => setSheet("string")}>Ošetřil(a) jsem šňůrky (foto před a po)</Button>
              </Card>
            )}
            <LocationCard pub={pub} detail={d} />

            {(pub.description || priv?.description || Object.values(pub.triage_answers ?? {}).some((v) => v != null) || priv?.ring_number) && (
              <Section title="Co víme">
                <Card className="space-y-3">
                  {(priv?.description ?? pub.description) && <p>{priv?.description ?? pub.description}</p>}
                  <TriageChips pub={pub} />
                  {priv?.ring_number && <p className="text-[0.9375rem]"><span className="text-muted">Kroužek:</span> <b className="tabular select-text">{priv.ring_number}</b></p>}
                </Card>
              </Section>
            )}

            {priv && (priv.reporter_contact || priv.reporter_choice) && (
              <Section title="Nálezce">
                <Card className="space-y-3">
                  {priv.reporter_choice && <p className="flex items-center gap-2 font-semibold"><Icon name="info" size={20} className="shrink-0 text-normal" />{CHOICE_LABEL[priv.reporter_choice]}</p>}
                  {priv.reporter_contact && (
                    /^[+\d][\d\s]{7,}$/.test(priv.reporter_contact.trim())
                      ? <a href={`tel:${priv.reporter_contact.replace(/\s/g, "")}`} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-primary-soft font-semibold text-primary-strong"><Icon name="phone" className="shrink-0" /><span className="tabular whitespace-nowrap">Zavolat {priv.reporter_contact}</span></a>
                      : <p className="select-text"><span className="text-muted">Kontakt:</span> <b>{priv.reporter_contact}</b></p>
                  )}
                  <p className="text-sm text-muted">Kontakt vidí jen přiřazený dobrovolník, koordinátor regionu a admin.</p>
                </Card>
              </Section>
            )}

            {isHelper && ((transports.data?.length ?? 0) > 0 || (canAct && !closed && !["new", "verified", "claimed", "en_route"].includes(pub.status))) && (
              <Section title="Převozy a štafeta" action={canAct && !closed ? <button type="button" className="min-h-11 px-2 font-semibold text-primary-strong" onClick={() => setSheet("transport")}>Požádat o převoz</button> : undefined}>
                {(transports.data ?? []).length === 0
                  ? <Card><p className="text-muted">Potřebujete holuba dostat dál? Požádejte o převoz a někdo z hejna se ozve.</p></Card>
                  : (transports.data ?? []).map((t) => <TransportCard key={t.id} t={t} me={user?.id ?? null} onChange={reloadAll} />)}
              </Section>
            )}
          </>
        )}

        {tab === "timeline" && (
          (events.data ?? []).length === 0
            ? <Card><p className="text-muted">{events.loading ? "Načítám…" : "Podrobnou časovou osu vidí ověření dobrovolníci a účastníci případu."}</p></Card>
            : (
              <Card>
                <ol className="space-y-4">
                  {[...(events.data ?? [])].reverse().map((e) => (
                    <li key={e.id} className="flex gap-3">
                      <span className={cx("mt-1.5 size-3 shrink-0 rounded-full", e.event_type === "escalated" ? "bg-critical" : e.event_type.startsWith("status:") ? "bg-primary" : "bg-dove")} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{eventLabel(e.event_type)}</p>
                        {e.note && <p className="text-[0.9375rem]">{e.note}</p>}
                        <p className="text-sm text-muted">{e.actor_name ? `${e.actor_name} · ` : ""}{fmtDateTime(e.created_at)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>
            )
        )}

        {tab === "chat" && priv && <Chat caseId={id} me={user?.id ?? ""} messages={messages.data ?? []} loading={messages.loading} onSent={() => void messages.reload()} />}
      </div>

      {/* ── listy ── */}
      <Sheet open={sheet === "more"} onClose={() => setSheet(null)} title="Další akce">
        <div className="grid gap-2">
          {secondary.map((s) => <Button key={s.label} block variant="secondary" className={cx("justify-start text-left", s.danger && "text-critical")} onClick={s.onClick}>{s.label}</Button>)}
        </div>
      </Sheet>

      <Sheet open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.title}
        footer={confirm && <Button block variant={confirm.danger ? "danger" : "primary"} busy={busy} onClick={() => act(confirm.action, "Zapsáno. Díky!", note, confirm.meta)}>{confirm.ok}</Button>}>
        {confirm?.body && <p className="text-muted">{confirm.body}</p>}
        {confirm?.noteLabel && <Field label={confirm.noteLabel}><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={600} /></Field>}
      </Sheet>

      {sheet === "claim" && <ClaimSheet busy={busy} onClose={() => setSheet(null)} onClaim={(eta) => act("claim", "Případ je váš. Díky!", null, { eta_minutes: eta })} />}
      {sheet === "verify" && <VerifySheet pub={pub} busy={busy} onClose={() => setSheet(null)} onVerify={(meta) => act("verify", "Hlášení je ověřené.", null, meta)} />}
      {sheet === "treated" && <TreatedSheet pub={pub} closing hasBefore={hasBefore} hasAfter={hasAfter} busy={busy} onPhoto={() => void photos.reload()} onClose={() => setSheet(null)} onDone={(n, meta) => act("treated_on_site", "Skvělá práce! Zapsáno.", n, meta)} />}
      {sheet === "string" && <TreatedSheet pub={pub} hasBefore={hasBefore} hasAfter={hasAfter} busy={busy} onPhoto={() => void photos.reload()} onClose={() => setSheet(null)} onDone={(n) => act("string_treated", "Zapsáno. Koordinátor ošetření ověří.", n)} />}
      {sheet === "release" && <ReleaseSheet detail={d} onClose={() => setSheet(null)} onDone={() => { setSheet(null); reloadAll(); }} />}
      {sheet === "merge" && <MergeSheet pub={pub} busy={busy} onClose={() => setSheet(null)} onMerge={(target) => act("merge", "Hlášení sloučena.", null, { target })} />}
      {sheet === "transport" && (
        <NoteSheet title="Požádat o převoz" body="Napište odkud, kam a do kdy. Žádost uvidí ověření dobrovolníci v záložce Případy › Převozy." label="Odkud kam a kdy" placeholder="Např. z Dejvic na Braník, dnes do 18 h" ok="Odeslat žádost"
          onClose={() => setSheet(null)} onSubmit={(n) => run(async () => { await repo.requestTransport(id, n || null); setSheet(null); reloadAll(); }, "Žádost je venku.")} busy={busy} />
      )}
      {sheet === "kudos" && (
        <NoteSheet title={`Poděkovat – ${pub.assignee_name ?? ""}`} body="Pár vřelých slov udělá víc než body." label="Vzkaz" placeholder="Díky, že jsi vyrazil tak rychle!" ok="Odeslat poděkování" required
          onClose={() => setSheet(null)} onSubmit={(n) => run(async () => { await repo.sendKudos(pub.assigned_to!, id, n); setSheet(null); }, "Poděkování odesláno.")} busy={busy} />
      )}

      {viewer && (
        <div className="anim-fade fixed inset-0 z-[1200] grid place-items-center bg-black/90 p-2" onClick={() => setViewer(null)} role="dialog" aria-label="Fotka">
          <img src={viewer.url} alt="" className="max-h-full max-w-full rounded-2xl object-contain" />
          <button type="button" aria-label="Zavřít" className="safe-t absolute top-3 right-3 grid size-12 place-items-center rounded-full bg-white/15 text-white"><Icon name="close" /></button>
        </div>
      )}
    </Page>
  );
}

// ───────────────────────── Poloha ─────────────────────────
function LocationCard({ pub, detail }: { pub: CasePublic; detail: CaseDetail }) {
  const priv = detail.priv;
  const lat = priv?.lat ?? pub.lat, lng = priv?.lng ?? pub.lng;
  const p = useMemo(() => ({ lat, lng }), [lat, lng]);
  const markers = useMemo(() => [{ id: pub.id, lat, lng, color: "var(--primary)", icon: "bird" as const }], [pub.id, lat, lng]);
  return (
    <Section title={priv ? "Přesná poloha" : "Přibližná poloha"}>
      <Card className="space-y-3 overflow-hidden !p-0">
        <MapView className="h-44 w-full" center={p} zoom={priv ? 17 : 15} markers={markers} interactive={false} recenterKey={`${lat},${lng}`} />
        <div className="space-y-3 px-4 pb-4">
          {priv ? (
            <>
              <div>
                <p className="font-bold select-text">{priv.address_text ?? pub.public_address ?? "Podle pinu na mapě"}</p>
                {priv.location_note && <p className="select-text">{priv.location_note}</p>}
              </div>
              <a href={navUrl(p)} target="_blank" rel="noreferrer" className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-primary font-semibold text-on-primary shadow-card"><Icon name="navigation" />Navigovat na místo</a>
            </>
          ) : (
            <>
              <p className="font-bold">{pub.public_address ?? "Poloha na mapě"}</p>
              <p className="flex gap-2 text-sm text-muted"><Icon name="shield" size={18} className="mt-0.5 shrink-0" />Pin je záměrně posunutý asi o 200 m. Přesné místo a kontakt na nálezce uvidí jen ten, kdo případ převezme, a koordinátor.</p>
            </>
          )}
        </div>
      </Card>
    </Section>
  );
}

function TriageChips({ pub }: { pub: CasePublic }) {
  const a = pub.triage_answers ?? {};
  const items: [string, boolean][] = [];
  if (a.flies != null) items.push([a.flies ? "Létá" : "Nelétá", !a.flies]);
  if (a.bleeding) items.push(["Krvácí", true]);
  if (a.baby === "feathered") items.push(["Opeřené mládě", false]);
  if (a.baby === "unfeathered") items.push(["Holé mládě", true]);
  if (a.string_feet) items.push(["Zamotané nohy", true]);
  if (a.trapped) items.push(["Uvězněný", true]);
  if (a.sick_signs) items.push(["Podezření na nemoc", true]);
  if (a.cat_attack) items.push(["Napadení kočkou", true]);
  if (a.window_strike) items.push(["Náraz do skla", true]);
  if (a.ring) items.push(["Má kroužek", false]);
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(([l, bad]) => <span key={l} className={cx("rounded-full px-3 py-1 text-sm font-semibold", bad ? "bg-urgent-soft text-urgent" : "bg-surface-2 text-ink")}>{l}</span>)}
    </div>
  );
}

// ───────────────────────── Fotky ─────────────────────────
function AddPhoto({ caseId, onDone, tile, kind: fixedKind, label }: { caseId: string; onDone: () => void; tile?: boolean; kind?: PhotoKind; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const kind = useRef<PhotoKind>(fixedKind ?? "before");
  const [pick, setPick] = useState(false);
  const { busy, run } = useAction();
  const upload = (file: File | undefined) => {
    if (!file) return;
    const k = kind.current;
    void run(async () => {
      // fotka místa (dům, vchod) zůstává neveřejná – jen pro účastníky
      await repo.addPhoto(caseId, await processPhoto(file, k, k !== "location"));
      onDone();
    }, "Fotka přidána.");
  };
  const start = (k: PhotoKind) => { kind.current = k; setPick(false); input.current?.click(); };
  const open = () => (fixedKind ? start(fixedKind) : setPick(true));
  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden data-kind={fixedKind ?? "any"} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      {tile ? (
        <button type="button" disabled={busy} onClick={open} className="grid size-40 shrink-0 place-items-center rounded-3xl border-2 border-dashed border-line text-muted">
          <span className="grid place-items-center gap-1">{busy ? <Spinner /> : <Icon name="camera" size={30} />}<span className="text-sm font-semibold">Přidat fotku</span></span>
        </button>
      ) : (
        <Button variant="secondary" size={fixedKind ? "md" : "sm"} block={!!fixedKind} icon="camera" busy={busy} onClick={open}>{label ?? "Přidat fotku"}</Button>
      )}
      <Sheet open={pick} onClose={() => setPick(false)} title="Co je na fotce?">
        <div className="grid gap-2">
          <Button block variant="secondary" onClick={() => start("before")}>Holub před ošetřením</Button>
          <Button block variant="secondary" onClick={() => start("after")}>Holub po ošetření</Button>
          <Button block variant="secondary" onClick={() => start("location")}>Místo nálezu (neveřejná)</Button>
        </div>
        <p className="text-sm text-muted">Fotky zmenšíme a odstraníme z nich údaje o poloze. Dbejte, aby na veřejných fotkách nebyly obličeje ani SPZ.</p>
      </Sheet>
    </>
  );
}

// ───────────────────────── Listy akcí ─────────────────────────
function ClaimSheet({ onClose, onClaim, busy }: { onClose: () => void; onClaim: (eta: number) => void; busy: boolean }) {
  const [eta, setEta] = useState(15);
  return (
    <Sheet open onClose={onClose} title="Jedu pro něj" footer={<Button block icon="navigation" busy={busy} onClick={() => onClaim(eta)}>Potvrdit, jedu</Button>}>
      <p className="text-muted">Za jak dlouho budete na místě? Nálezce uvidí odhad a ostatní vědí, že už nemusí vyrážet.</p>
      <div className="grid grid-cols-3 gap-2">
        {ETAS.map((m) => (
          <button key={m} type="button" aria-pressed={eta === m} onClick={() => setEta(m)}
            className={cx("tabular min-h-16 rounded-2xl border-2 text-lg font-bold", eta === m ? "border-primary bg-primary-soft text-primary-strong" : "border-line bg-surface")}>{m} min</button>
        ))}
      </div>
      <p className="text-sm text-muted">Po převzetí uvidíte přesnou adresu a kontakt na nálezce.</p>
    </Sheet>
  );
}

function VerifySheet({ pub, onClose, onVerify, busy }: { pub: CasePublic; onClose: () => void; onVerify: (meta: Record<string, unknown>) => void; busy: boolean }) {
  const [urgency, setUrgency] = useState<Urgency>(pub.urgency);
  const [type, setType] = useState<CaseType>(pub.type);
  const changed = urgency !== pub.urgency || type !== pub.type;
  return (
    <Sheet open onClose={onClose} title="Ověřit hlášení" footer={<Button block icon="check" busy={busy} onClick={() => onVerify(changed ? { urgency, type } : {})}>{changed ? "Opravit a ověřit" : "Sedí, ověřit"}</Button>}>
      <p className="text-muted">Podívejte se na fotku a popis. Odpovídá typ a urgentnost? Pokud ano, jen potvrďte.</p>
      <Field label="Urgentnost">
        <div className="flex flex-wrap gap-2">{URGENCY_ORDER.map((u) => <Chip key={u} active={urgency === u} onClick={() => setUrgency(u)}>{URGENCY_LABEL[u]}</Chip>)}</div>
      </Field>
      <Field label="Typ případu">
        <Select value={type} onChange={(e) => setType(e.target.value as CaseType)}>
          {(Object.keys(TYPE_LABEL) as CaseType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </Select>
      </Field>
    </Sheet>
  );
}

/** closing = „Ošetřeno na místě a vypuštěno" (uzavírá případ); jinak jen zápis ošetření šňůrek. */
function TreatedSheet({ pub, closing, hasBefore, hasAfter, onPhoto, onClose, onDone, busy }: { pub: CasePublic; closing?: boolean; hasBefore: boolean; hasAfter: boolean; onPhoto: () => void; onClose: () => void; onDone: (note: string, meta: Record<string, unknown>) => void; busy: boolean }) {
  const [note, setNote] = useState("");
  const [flag, setFlag] = useState(pub.type === "fledgling");
  const string = pub.type === "string_foot";
  const ready = !string || (hasBefore && hasAfter);
  const meta: Record<string, unknown> = string ? { string_treated: true } : pub.type === "nestling" && flag ? { nest_return: true } : pub.type === "fledgling" && flag ? { left_with_parents: true } : {};
  return (
    <Sheet open onClose={onClose} title={closing ? "Ošetřeno na místě a vypuštěno" : "Ošetření šňůrek"}
      footer={<Button block icon="check" busy={busy} disabled={!ready} onClick={() => onDone(note, meta)}>{!ready ? "Chybí fotka před a po" : closing ? "Uzavřít jako ošetřené" : "Zapsat ošetření"}</Button>}>
      {string && (
        <>
          <p className="text-muted">
            U šňůrkáče potřebujeme fotku nohou před a po. Podle nich koordinátor ošetření ověří a připíše Zrnka.
            {!closing && " Případ zůstává otevřený – holub může pokračovat do péče."}
          </p>
          <div className="grid grid-cols-2 gap-3">
            {([["before", hasBefore, "Fotka před"], ["after", hasAfter, "Fotka po"]] as [PhotoKind, boolean, string][]).map(([k, ok, l]) => (
              <div key={k} className={cx("grid min-h-28 place-items-center gap-2 rounded-2xl border-2 p-3 text-center", ok ? "border-primary bg-primary-soft" : "border-dashed border-line")}>
                {ok ? <span className="grid place-items-center gap-1"><Icon name="check" size={28} className="text-primary-strong" /><span className="font-semibold">{l} je nahraná</span></span> : <AddPhoto caseId={pub.id} kind={k} label={l} onDone={onPhoto} />}
              </div>
            ))}
          </div>
        </>
      )}
      {closing && pub.type === "nestling" && <Card><Toggle checked={flag} onChange={setFlag} label="Vráceno do hnízda" hint="Mládě je zpět v hnízdě a rodiče jsou poblíž" /></Card>}
      {closing && pub.type === "fledgling" && <Card><Toggle checked={flag} onChange={setFlag} label="Ponecháno rodičům" hint="Opeřené mládě je zdravé, rodiče ho krmí – zůstává na místě" /></Card>}
      <Field label="Co jste udělali?" hint="Krátce – uvidí to koordinátor i ostatní dobrovolníci.">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={string ? "Např. rozstříhán vlasec na obou nohách, prsty bez otoku." : "Např. po dvou hodinách v krabici odletěl sám."} maxLength={600} />
      </Field>
    </Sheet>
  );
}

function ReleaseSheet({ detail, onClose, onDone }: { detail: CaseDetail; onClose: () => void; onDone: () => void }) {
  const { pub, priv } = detail;
  const [checks, setChecks] = useState<boolean[]>(() => RELEASE_CHECKS.map(() => false));
  const [name, setName] = useState("");
  const [story, setStory] = useState("");
  const [original, setOriginal] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();
  const preview = useObjectUrl(file);
  const allChecked = checks.every(Boolean);

  const submit = () => run(async () => {
    const origin = priv ? { lat: priv.lat, lng: priv.lng } : { lat: pub.lat, lng: pub.lng };
    let where = origin;
    if (!original) where = await getPosition().catch(() => origin);
    let photo_path: string | null = null;
    if (file) photo_path = (await repo.addPhoto(pub.id, await processPhoto(file, "release", true))).storage_path;
    await repo.createFlightCard({ case_id: pub.id, pigeon_name: name.trim(), story: story.trim() || null, photo_path, release_lat: where.lat, release_lng: where.lng });
    await repo.caseAction(pub.id, "released", story.trim() || null, {
      release_lat: where.lat, release_lng: where.lng,
      original_site: distKm(origin.lat, origin.lng, where.lat, where.lng) <= 0.3,
    });
    onDone();
  }, "Šťastný let! Letová karta je hotová.");

  return (
    <Sheet open onClose={onClose} title="Vypuštění" footer={<Button block icon="feather" busy={busy} disabled={!allChecked || !name.trim()} onClick={submit}>{!allChecked ? "Projděte kontrolní seznam" : !name.trim() ? "Dejte mu jméno" : "Vypustit a vystavit kartu"}</Button>}>
      <Section title="Kontrolní seznam">
        <div className="grid gap-2">
          {RELEASE_CHECKS.map((c, i) => (
            <button key={c} type="button" role="checkbox" aria-checked={checks[i]} onClick={() => setChecks(checks.map((v, k) => (k === i ? !v : v)))}
              className={cx("flex min-h-14 items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left font-semibold", checks[i] ? "border-primary bg-primary-soft" : "border-line bg-surface")}>
              <span className={cx("grid size-8 shrink-0 place-items-center rounded-xl border-2", checks[i] ? "border-primary bg-primary text-on-primary" : "border-line")}>{checks[i] && <Icon name="check" size={20} strokeWidth={3} />}</span>
              {c}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Letová karta">
        <Field label="Jak se jmenuje?" hint="Každý zachráněný holub si zaslouží jméno.">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Např. Vlásek" maxLength={40} />
        </Field>
        <Field label="Jeho příběh" hint="Pár vět – co se mu stalo a jak se z toho dostal. Uvidí ho nálezce i celé hejno.">
          <Textarea value={story} onChange={(e) => setStory(e.target.value)} rows={4} maxLength={800} />
        </Field>
        <input ref={input} type="file" accept="image/*" hidden data-kind="flight" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        {preview
          ? <button type="button" onClick={() => input.current?.click()} className="relative block w-full overflow-hidden rounded-2xl"><img src={preview} alt="" className="h-44 w-full object-cover" /><span className="absolute right-2 bottom-2 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold text-white">Změnit fotku</span></button>
          : <Button block variant="secondary" icon="camera" onClick={() => input.current?.click()}>Přidat fotku z vypuštění</Button>}
        <Card><Toggle checked={original} onChange={setOriginal} label="Vypouštím na původním místě" hint="Holubi se vracejí ke svému hejnu. Jinak použijeme vaši aktuální polohu." /></Card>
      </Section>
    </Sheet>
  );
}

function MergeSheet({ pub, onClose, onMerge, busy }: { pub: CasePublic; onClose: () => void; onMerge: (target: string) => void; busy: boolean }) {
  const near = useAsync(async () => (await repo.listCases({ onlyOpen: true })).filter((c) => c.id !== pub.id).map((c) => ({ c, km: distKm(pub.lat, pub.lng, c.lat, c.lng) })).filter((x) => x.km <= 0.6).sort((a, b) => a.km - b.km), [pub.id]);
  const [target, setTarget] = useState<string | null>(null);
  return (
    <Sheet open onClose={onClose} title="Sloučit s jiným případem" footer={<Button block busy={busy} disabled={!target} onClick={() => target && onMerge(target)}>Sloučit do vybraného</Button>}>
      <p className="text-muted">Tohle hlášení se uzavře a připojí k vybranému případu. Za duplicitu se neudělují žádná Zrnka.</p>
      {near.loading ? <Loading /> : (near.data ?? []).length === 0 ? <Empty title="V okolí není jiný otevřený případ">Hledáme do zhruba 600 m od tohoto hlášení.</Empty> : (
        <div className="grid gap-2">
          {(near.data ?? []).map(({ c, km }) => (
            <button key={c.id} type="button" aria-pressed={target === c.id} onClick={() => setTarget(c.id)}
              className={cx("flex min-h-16 items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left", target === c.id ? "border-primary bg-primary-soft" : "border-line bg-surface")}>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{TYPE_LABEL[c.type]} · {STATUS_LABEL[c.status]}</span><span className="block truncate text-sm text-muted">{c.public_address ?? ""} · {fmtKm(km)} · {timeAgo(c.created_at)}</span></span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

function NoteSheet({ title, body, label, placeholder, ok, onClose, onSubmit, busy, required }: { title: string; body: string; label: string; placeholder?: string; ok: string; onClose: () => void; onSubmit: (note: string) => void; busy: boolean; required?: boolean }) {
  const [v, setV] = useState("");
  return (
    <Sheet open onClose={onClose} title={title} footer={<Button block busy={busy} disabled={required && !v.trim()} onClick={() => onSubmit(v.trim())}>{ok}</Button>}>
      <p className="text-muted">{body}</p>
      <Field label={label}><Textarea value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} maxLength={500} /></Field>
    </Sheet>
  );
}

// ───────────────────────── Převozy ─────────────────────────
function TransportCard({ t, me, onChange }: { t: Transport; me: string | null; onChange: () => void }) {
  const [km, setKm] = useState("");
  const [handover, setHandover] = useState(false);
  const { busy, run } = useAction();
  const go = (a: "accept" | "handover" | "confirm" | "cancel", msg: string, d?: number | null) => run(async () => { await repo.transportAction(t.id, a, d); setHandover(false); onChange(); }, msg);
  const mine = t.from_user === me, toMe = t.to_user === me;
  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-dove-soft text-dove"><Icon name="car" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{t.from_name ?? "Dobrovolník"} <span className="font-normal text-muted">předává</span> {t.to_name ?? "– hledá se řidič"}</p>
          <p className={cx("text-sm font-semibold", t.status === "confirmed" ? "text-primary-strong" : t.status === "cancelled" ? "text-muted" : "text-urgent")}>{TRANSPORT_LABEL[t.status]}{t.distance_km ? ` · ${String(t.distance_km).replace(".", ",")} km` : ""}</p>
          {t.note && <p className="text-[0.9375rem]">{t.note}</p>}
        </div>
      </div>
      {t.status === "requested" && !mine && me && <Button block icon="car" busy={busy} onClick={() => go("accept", "Díky! Domluvte se v chatu případu.")}>Vezmu to</Button>}
      {t.status === "accepted" && mine && <Button block icon="check" onClick={() => setHandover(true)}>Předal jsem holuba</Button>}
      {t.status === "accepted" && toMe && <p className="text-sm text-muted">Až holuba převezmete, předávající to zapíše a vy předávku potvrdíte.</p>}
      {t.status === "handed_over" && toMe && <Button block icon="check" busy={busy} onClick={() => go("confirm", "Předávka potvrzena. Holub je teď u vás.")}>Potvrzuji, mám ho</Button>}
      {t.status === "handed_over" && mine && <p className="text-sm text-muted">Čeká se, až {t.to_name ?? "přebírající"} předávku potvrdí.</p>}
      {(mine || toMe) && (t.status === "requested" || t.status === "accepted") && <Button block variant="ghost" size="md" busy={busy} onClick={() => go("cancel", "Převoz zrušen.")}>Zrušit převoz</Button>}
      <Sheet open={handover} onClose={() => setHandover(false)} title="Zapsat předávku" footer={<Button block busy={busy} onClick={() => go("handover", "Zapsáno. Čeká se na potvrzení.", km ? Number(km.replace(",", ".")) || null : null)}>Zapsat předávku</Button>}>
        <p className="text-muted">Kolik kilometrů jste s holubem ujeli? Za delší cestu je bonus. Zrnka se připíšou, až přebírající předávku potvrdí.</p>
        <Field label="Ujetá vzdálenost v km" hint="Stačí odhad. Kratší než 1 km? Nechte prázdné.">
          <Input value={km} onChange={(e) => setKm(e.target.value)} inputMode="decimal" placeholder="Např. 12" />
        </Field>
      </Sheet>
    </Card>
  );
}

// ───────────────────────── Chat ─────────────────────────
function Chat({ caseId, me, messages, loading, onSent }: { caseId: string; me: string; messages: { id: string; sender_id: string; sender_name?: string | null; body: string; created_at: string }[]; loading: boolean; onSent: () => void }) {
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  const send = () => { if (text.trim()) void run(async () => { await repo.sendMessage(caseId, text); setText(""); onSent(); }); };
  return (
    <div className="space-y-3">
      {messages.length === 0 && <Card><p className="text-muted">{loading ? "Načítám…" : "Zatím tu nic není. Chat vidí jen účastníci případu: nálezce s účtem, přiřazený dobrovolník, řidiči převozu a koordinátor."}</p></Card>}
      {messages.map((m) => {
        const mine = m.sender_id === me;
        return (
          <div key={m.id} className={cx("flex gap-2", mine && "flex-row-reverse")}>
            {!mine && <Avatar name={m.sender_name ?? "?"} size={36} />}
            <div className={cx("max-w-[80%] rounded-3xl px-4 py-2.5", mine ? "rounded-br-lg bg-primary text-on-primary" : "rounded-bl-lg bg-surface shadow-card")}>
              {!mine && <p className="text-sm font-bold">{m.sender_name}</p>}
              <p className="break-words whitespace-pre-wrap">{m.body}</p>
              <p className={cx("text-xs", mine ? "opacity-80" : "text-muted")}>{fmtDateTime(m.created_at)}</p>
            </div>
          </div>
        );
      })}
      <div className="flex items-end gap-2">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Napište zprávu…" maxLength={2000} className="min-h-14" />
        <button type="button" aria-label="Odeslat" disabled={busy || !text.trim()} onClick={send} className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary text-on-primary disabled:opacity-50">{busy ? <Spinner size={22} /> : <Icon name="send" />}</button>
      </div>
      <div ref={end} />
    </div>
  );
}
