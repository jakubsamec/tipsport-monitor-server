// Sledování pro nálezce bez účtu: /sledovani/:token
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { repo } from "@/data";
import { firstAidFor } from "@/content/firstAid";
import { EmergencyContacts, FirstAidBlock } from "@/components/FirstAidBlock";
import { StatusProgress } from "@/components/StatusProgress";
import { STATUS_LABEL, TYPE_LABEL, fmtDate, fmtDateTime, isClosed, timeAgo } from "@/lib/labels";
import { enablePush, pushPermission, pushSupported } from "@/lib/push";
import { Avatar, Button, Card, Empty, Icon, Loading, Notice, Page, Section, Sheet, Textarea, UrgencyBadge, useAction, useAsync } from "@/ui";

const STATUS_STORY: Record<string, string> = {
  new: "Hlášení je u nás a dobrovolníci v okolí o něm vědí.",
  verified: "Hlášení je ověřené. Hledáme, kdo je nejblíž.",
  claimed: "Někdo si holuba vzal na starost a chystá se vyrazit.",
  en_route: "Dobrovolník je na cestě.",
  secured: "Holub je v bezpečí v krabici.",
  handed_over: "Holub je předaný pečovateli nebo veterináři.",
  in_care: "Holub je v péči a zotavuje se.",
  in_treatment: "Holub se léčí u veterináře.",
  ready_for_release: "Holub je zdravý a čeká na vhodný den k vypuštění.",
  released: "Holub je zpátky na svobodě. Díky, že jste si ho všimli!",
  treated_on_site: "Holub byl ošetřen na místě a je zpátky u hejna. Díky vám!",
  not_saved: "Je nám to moc líto – holuba se nepodařilo zachránit. Díky, že vám nebyl lhostejný. I to má smysl.",
  unconfirmed: "Holuba se na místě nepodařilo najít. Pokud ho uvidíte znovu, nahlaste ho prosím.",
};

export default function TrackScreen() {
  const { token = "" } = useParams();
  const c = useAsync(() => repo.trackCase(token), [token]);
  const [kudosOpen, setKudosOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [pushOn, setPushOn] = useState(() => localStorage.getItem(`hs-track-push:${token}`) === "1");
  const { busy, run } = useAction();
  const id = c.data?.id;

  useEffect(() => {
    if (!id) return;
    return repo.subscribeCases((ch) => { if (ch.id === id) void c.reload(); });
  }, [id, c.reload]);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") void c.reload(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [c.reload]);

  if (c.loading && !c.data) return <Page title="Vaše hlášení" back="/"><Loading /></Page>;
  if (!c.data) {
    return (
      <Page title="Vaše hlášení" back="/">
        <Empty icon="alert" title={c.error ? "Nepodařilo se načíst" : "Hlášení jsme nenašli"}
          action={c.error ? <Button onClick={() => void c.reload()}>Zkusit znovu</Button> : <Link to="/" className="font-semibold text-primary-strong">Zpět na mapu</Link>}>
          {c.error ? "Zkontrolujte připojení a zkuste to znovu." : "Odkaz je možná neúplný. Zkuste ho otevřít znovu ze zprávy nebo ze záložky Případy."}
        </Empty>
      </Page>
    );
  }
  const t = c.data;
  const closed = isClosed(t.status);
  const sad = t.status === "not_saved" || t.status === "unconfirmed";

  const turnOnPush = () => run(async () => {
    await repo.subscribeTracking(token, await enablePush());
    localStorage.setItem(`hs-track-push:${token}`, "1");
    setPushOn(true);
  }, "Hotovo, dáme vám vědět.");

  const sendKudos = () => run(async () => {
    await repo.kudosByToken(token, message.trim() || "Děkuji za pomoc!");
    setKudosOpen(false);
    await c.reload();
  }, "Poděkování odesláno. Udělá radost!");

  return (
    <Page title="Vaše hlášení" subtitle={`${TYPE_LABEL[t.type]} · ${timeAgo(t.created_at)}`} back="/">
      <Card className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold tracking-wide text-muted uppercase">Aktuální stav</p>
            <h2 className="text-2xl leading-tight font-bold">{STATUS_LABEL[t.status]}</h2>
          </div>
          {!closed && <UrgencyBadge urgency={t.urgency} className="shrink-0" />}
        </div>
        <StatusProgress status={t.status} />
        <p className={sad ? "" : "text-lg"}>{STATUS_STORY[t.status]}</p>
        {t.assignee_name && !closed && (
          <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
            <Avatar name={t.assignee_name} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{t.assignee_name}</p>
              <p className="text-sm text-muted">
                {t.status === "en_route" || t.status === "claimed" ? (t.eta_minutes ? `Dorazí přibližně za ${t.eta_minutes} min` : "Jede za holubem") : "Stará se o vašeho holuba"}
              </p>
            </div>
          </div>
        )}
        {t.address_text && <p className="flex items-center gap-2 text-[0.9375rem] text-muted"><Icon name="pin" size={18} className="shrink-0" />{t.address_text}</p>}
      </Card>

      {t.flight_card && (
        <Card className="space-y-2 bg-primary-soft">
          <p className="flex items-center gap-2 text-sm font-bold tracking-wide text-primary-strong uppercase"><Icon name="feather" size={18} />Letová karta</p>
          <h3 className="text-2xl font-bold">{t.flight_card.pigeon_name}</h3>
          {t.flight_card.photo_path && <img src={repo.publicPhotoUrl(t.flight_card.photo_path)} alt={`Holub ${t.flight_card.pigeon_name}`} className="max-h-72 w-full rounded-2xl object-cover" />}
          {t.flight_card.story && <p>{t.flight_card.story}</p>}
          <p className="text-sm text-muted">Vypuštěn {fmtDate(t.flight_card.released_at)}</p>
        </Card>
      )}

      {t.assignee_id && (t.kudos_sent
        ? <Notice tone="ok" icon="heart" title="Poděkování je odesláno">Zachránce ho uvidí na svém profilu. Díky, že jste si našli chvilku.</Notice>
        : <Button block variant={closed && !sad ? "primary" : "soft"} icon="heart" onClick={() => setKudosOpen(true)}>Poděkovat zachránci</Button>)}

      {!closed && pushSupported() && pushPermission() !== "denied" && (pushOn
        ? <Notice tone="ok" icon="bell">Oznámení jsou zapnutá. Ozveme se, jakmile se něco změní.</Notice>
        : <Button block variant="secondary" icon="bell" busy={busy} onClick={turnOnPush}>Dát mi vědět, co je nového</Button>)}

      {!closed && (t.status === "new" || t.status === "verified" || t.status === "claimed" || t.status === "en_route") && (
        <>
          <FirstAidBlock topic={firstAidFor(t.type)} compact />
          <Section title="Spěchá to?"><EmergencyContacts /></Section>
        </>
      )}

      <Section title="Co se dělo">
        <Card>
          <ol className="space-y-3">
            {[...t.events].reverse().map((e, i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-1.5 size-3 shrink-0 rounded-full bg-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{STATUS_LABEL[e.event_type.slice(7) as keyof typeof STATUS_LABEL] ?? e.event_type}</span>
                  <span className="block text-sm text-muted">{fmtDateTime(e.created_at)}</span>
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </Section>
      <p className="px-1 text-sm text-muted">Tuhle stránku si uložte do záložek – najdete ji také v aplikaci v záložce Případy.</p>

      <Sheet open={kudosOpen} onClose={() => setKudosOpen(false)} title={`Poděkovat${t.assignee_name ? ` – ${t.assignee_name}` : ""}`}
        footer={<Button block icon="heart" busy={busy} onClick={sendKudos}>Odeslat poděkování</Button>}>
        <p className="text-muted">Pár slov od nálezce je pro dobrovolníky ta největší odměna.</p>
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Děkuji za pomoc!" maxLength={500} rows={4} autoFocus />
      </Sheet>
    </Page>
  );
}
