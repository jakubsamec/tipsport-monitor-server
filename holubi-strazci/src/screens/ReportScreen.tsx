// Průvodce nahlášením. Cíl: hotovo do 60 sekund, i v rukavicích a bez účtu.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { triage, type TriageAnswers } from "@shared/rules.ts";
import { repo } from "@/data";
import type { DuplicateCandidate, ReportInput, ReportResult, ReporterChoice } from "@/data/types";
import { firstAidFor } from "@/content/firstAid";
import { EmergencyContacts, FirstAidBlock } from "@/components/FirstAidBlock";
import { PhotoEditor } from "@/components/PhotoEditor";
import { useAuth } from "@/lib/auth";
import { PRAGUE, getPosition, reverseGeocode, type Address, type LatLng } from "@/lib/geo";
import { STATUS_LABEL, TYPE_LABEL, timeAgo } from "@/lib/labels";
import { enqueue, rememberReport } from "@/lib/offlineQueue";
import { processPhoto, type BlurBox } from "@/lib/photos";
import { BigChoice, Button, Card, Field, Icon, IconButton, Input, Notice, Spinner, Textarea, UrgencyBadge, cx, useToast } from "@/ui";
import { MapView } from "@/ui/MapView";

type Step = "photo" | "place" | "triage" | "summary";
const STEPS: Step[] = ["photo", "place", "triage", "summary"];
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

type YN = "yes" | "no";
const yn = (v: boolean | null | undefined): YN | null => (v == null ? null : v ? "yes" : "no");

const QUESTIONS: { key: keyof TriageAnswers; q: string; hint?: string; danger: YN }[] = [
  { key: "flies", q: "Létá?", danger: "no" },
  { key: "bleeding", q: "Krvácí?", danger: "yes" },
  { key: "string_feet", q: "Má zamotané nohy?", hint: "Nit, vlas nebo provázek na prstech", danger: "yes" },
  { key: "trapped", q: "Je zaseklý v síti nebo v budově?", danger: "yes" },
  { key: "sick_signs", q: "Žluté v zobáku, zkroucený krk nebo těžké dýchání?", danger: "yes" },
  { key: "cat_attack", q: "Napadla ho kočka?", danger: "yes" },
  { key: "window_strike", q: "Narazil do skla?", danger: "yes" },
];

type Done = { kind: "sent"; res: ReportResult } | { kind: "queued" };

export default function ReportScreen() {
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [step, setStep] = useState<Step>("photo");
  const [quick, setQuick] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [boxes, setBoxes] = useState<BlurBox[]>([]);
  const [pos, setPos] = useState<LatLng | null>(null);
  const [gps, setGps] = useState<"locating" | "ok" | "manual">("locating");
  const [recenter, setRecenter] = useState(0);
  const [address, setAddress] = useState<Address | null>(null);
  const [locationNote, setLocationNote] = useState("");
  const [dups, setDups] = useState<DuplicateCandidate[]>([]);
  const [mergeInto, setMergeInto] = useState<string | null>(null);
  const [answers, setAnswers] = useState<TriageAnswers>({});
  const [ring, setRing] = useState("");
  const [description, setDescription] = useState("");
  const [contact, setContact] = useState("");
  const [choice, setChoice] = useState<ReporterChoice | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  // polohu zjišťujeme hned při otevření, ať je připravená dřív, než nálezce dofotí
  const locate = async () => {
    setGps("locating");
    try {
      const p = await getPosition();
      setPos(p); setGps("ok"); setRecenter((n) => n + 1);
    } catch (e) {
      setGps("manual");
      setPos((prev) => prev ?? PRAGUE);
      if (step === "place") toast.show((e as Error).message, "error");
    }
  };
  useEffect(() => { void locate(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // adresa a duplicity – až když se pin na chvíli zastaví
  useEffect(() => {
    if (!pos) return;
    let alive = true;
    const t = window.setTimeout(async () => {
      const [a, d] = await Promise.all([
        reverseGeocode(pos),
        navigator.onLine ? repo.findDuplicates(pos.lat, pos.lng).catch(() => []) : Promise.resolve([]),
      ]);
      if (!alive) return;
      setAddress(a);
      setDups(d);
      setMergeInto((m) => (m && d.some((x) => x.id === m) ? m : null));
    }, 700);
    return () => { alive = false; window.clearTimeout(t); };
  }, [pos?.lat, pos?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = useMemo(() => triage(answers), [answers]);
  const aid = firstAidFor(result.type);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { toast.show("Vyberte prosím fotku. Video zatím neumíme.", "error"); return; }
    setFile(f); setBoxes([]);
  };

  const submit = async () => {
    if (!pos) return;
    setBusy(true);
    let input: ReportInput;
    try {
      const photos = file ? [await processPhoto(file, "before", true, boxes)] : [];
      input = {
        lat: pos.lat, lng: pos.lng,
        address_text: address?.full || null, public_address: address?.public || null,
        location_note: locationNote.trim() || null, description: description.trim() || null,
        triage: quick ? {} : { ...answers, ring: answers.ring ?? (ring.trim() ? true : null) },
        ring_number: ring.trim() || null, reporter_contact: contact.trim() || null, reporter_choice: choice,
        quick_mode: quick, merge_into: mergeInto, turnstile_token: token, photos,
      };
    } catch (e) {
      setBusy(false);
      toast.show((e as Error).message, "error");
      return;
    }
    try {
      const res = await repo.reportCase(input);
      rememberReport(res);
      setDone({ kind: "sent", res });
    } catch (e) {
      if ((e as { offline?: boolean }).offline) {
        await enqueue(input);
        setDone({ kind: "queued" });
      } else {
        toast.show((e as Error).message || "Hlášení se nepodařilo odeslat.", "error");
      }
    } finally {
      setBusy(false);
    }
  };

  if (done) return <DoneView done={done} type={result.type} />;

  const idx = STEPS.indexOf(step);
  const back = () => {
    if (step === "photo") return history.length > 1 ? nav(-1) : nav("/");
    setStep(STEPS[idx - 1]);
  };
  const needsToken = !!SITE_KEY && !token && navigator.onLine;
  const submitsHere = step === "summary" || (step === "place" && (quick || !!mergeInto));

  return (
    <div className="flex h-full flex-col">
      <header className="safe-t border-b border-line bg-bg">
        <div className="mx-auto flex min-h-14 max-w-2xl items-center gap-1 px-2">
          <IconButton icon={step === "photo" ? "close" : "back"} label={step === "photo" ? "Zavřít" : "Zpět"} onClick={back} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl leading-tight font-bold">
              {{ photo: "Vyfoťte holuba", place: "Kde je?", triage: "Jak na tom je?", summary: "Shrnutí a první pomoc" }[step]}
            </h1>
          </div>
          <span className="tabular px-3 text-sm font-semibold text-muted">{idx + 1}/{quick ? 2 : STEPS.length}</span>
        </div>
        <div className="mx-auto flex max-w-2xl gap-1.5 px-4 pb-2" aria-hidden>
          {(quick ? STEPS.slice(0, 2) : STEPS).map((s, i) => <span key={s} className={cx("h-1.5 flex-1 rounded-full", i <= idx ? "bg-primary" : "bg-surface-2")} />)}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-4 px-4 py-4">
          {step === "photo" && (
            <>
              <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
              <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
              {file ? (
                <PhotoEditor file={file} boxes={boxes} onChange={setBoxes} onRemove={() => { setFile(null); setBoxes([]); }} />
              ) : (
                <>
                  <button type="button" onClick={() => camera.current?.click()}
                    className="grid min-h-56 w-full place-items-center gap-2 rounded-3xl border-2 border-dashed border-primary bg-primary-soft p-6 text-primary-strong active:scale-[0.99]">
                    <Icon name="camera" size={56} />
                    <span className="text-xl font-bold">Vyfotit holuba</span>
                    <span className="text-[0.9375rem] font-normal text-ink">Stačí jedna fotka. Pomůže dobrovolníkům poznat, co s sebou vzít.</span>
                  </button>
                  <Button variant="secondary" block icon="download" onClick={() => gallery.current?.click()}>Vybrat z galerie</Button>
                </>
              )}
              <p className="px-1 text-sm text-muted">Z fotky před odesláním odstraníme údaje o poloze a zmenšíme ji. Účet nepotřebujete.</p>
            </>
          )}

          {step === "place" && pos && (
            <>
              <div className="relative overflow-hidden rounded-3xl shadow-card">
                <MapView className="h-[38dvh] min-h-56 w-full" center={pos} zoom={17} recenterKey={recenter} picker={{ ...pos, onChange: (p) => { setPos(p); setGps("manual"); } }} />
                <button type="button" aria-label="Moje poloha" onClick={locate} className="absolute right-3 bottom-6 z-[500] grid size-12 place-items-center rounded-full bg-surface text-normal shadow-card">
                  {gps === "locating" ? <Spinner size={22} /> : <Icon name="locate" />}
                </button>
              </div>
              <div className="flex items-start gap-3 px-1">
                <Icon name="pin" className="mt-0.5 shrink-0 text-primary-strong" />
                <div className="min-w-0">
                  <p className="font-semibold">{address?.full || (gps === "locating" ? "Zjišťuji polohu…" : "Pin je na mapě")}</p>
                  <p className="text-sm text-muted">Nesedí to? Ťukněte do mapy nebo pin přetáhněte.</p>
                </div>
              </div>
              <Field label="Kde přesně ho hledat?" hint="Nepovinné – třeba „pod lavičkou u zastávky“ nebo „dvůr, 2. patro“.">
                <Input value={locationNote} onChange={(e) => setLocationNote(e.target.value)} placeholder="Popis místa" maxLength={200} />
              </Field>

              {dups.length > 0 && (
                <Card className="space-y-3 border-2 border-urgent">
                  <div className="flex gap-3">
                    <Icon name="info" className="mt-0.5 shrink-0 text-urgent" />
                    <div>
                      <h3 className="font-bold">Tady už někdo holuba hlásil</h3>
                      <p className="text-[0.9375rem] text-muted">Je to ten samý? Hlášení spojíme, ať za ním nejedou dva lidé.</p>
                    </div>
                  </div>
                  {dups.map((d) => {
                    const on = mergeInto === d.id;
                    return (
                      <button key={d.id} type="button" aria-pressed={on} onClick={() => setMergeInto(on ? null : d.id)}
                        className={cx("flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 p-2 text-left", on ? "border-primary bg-primary-soft" : "border-line bg-surface")}>
                        {d.thumb_url
                          ? <img src={d.thumb_url} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
                          : <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-surface-2 text-dove"><Icon name="bird" /></span>}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{TYPE_LABEL[d.type]} · {STATUS_LABEL[d.status]}</span>
                          <span className="block text-sm text-muted">{timeAgo(d.created_at)} · asi {d.distance_m} m odtud</span>
                        </span>
                        <span className={cx("grid size-8 shrink-0 place-items-center rounded-full border-2", on ? "border-primary bg-primary text-on-primary" : "border-line")}>{on && <Icon name="check" size={18} />}</span>
                      </button>
                    );
                  })}
                  <p className="text-sm font-semibold">{mergeInto ? "Je to ten samý holub – přidáme vaši fotku k existujícímu případu." : "Pokud je to jiný holub, pokračujte dál."}</p>
                </Card>
              )}
              {submitsHere && SITE_KEY && <Turnstile siteKey={SITE_KEY} onToken={setToken} />}
            </>
          )}
          {step === "place" && !pos && <div className="grid place-items-center gap-2 py-16 text-muted"><Spinner /><span>Zjišťuji polohu…</span></div>}

          {step === "triage" && (
            <>
              <p className="text-muted">Odpovězte, co víte. Co nevíte, přeskočte – i to pomůže.</p>
              {QUESTIONS.slice(0, 2).map((q) => <Question key={q.key} q={q} answers={answers} setAnswers={setAnswers} />)}
              <div className="space-y-2">
                <h2 className="text-lg font-bold">Je to mládě?</h2>
                <BigChoice columns={3} value={answers.baby ?? null} onChange={(v) => setAnswers((a) => ({ ...a, baby: a.baby === v ? null : v }))}
                  options={[{ value: "no", label: "Ne", hint: "dospělý" }, { value: "feathered", label: "Opeřené" }, { value: "unfeathered", label: "Holé", hint: "bez peří", tone: "danger" }]} />
              </div>
              {QUESTIONS.slice(2).map((q) => <Question key={q.key} q={q} answers={answers} setAnswers={setAnswers} />)}
              <div className="space-y-2">
                <h2 className="text-lg font-bold">Má na noze kroužek?</h2>
                <BigChoice value={yn(answers.ring)} onChange={(v) => setAnswers((a) => ({ ...a, ring: yn(a.ring) === v ? null : v === "yes" }))}
                  options={[{ value: "yes", label: "Ano" }, { value: "no", label: "Ne" }]} />
                {answers.ring && <Input value={ring} onChange={(e) => setRing(e.target.value)} placeholder="Číslo kroužku, pokud jde přečíst" maxLength={40} autoCapitalize="characters" />}
              </div>
            </>
          )}

          {step === "summary" && (
            <>
              <Card className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold tracking-wide text-muted uppercase">Vyhodnotili jsme to jako</p>
                  <h2 className="text-xl leading-tight font-bold">{TYPE_LABEL[result.type]}</h2>
                  <p className="truncate text-[0.9375rem] text-muted">{address?.full || "Poloha podle pinu"}</p>
                </div>
                <UrgencyBadge urgency={result.urgency} className="shrink-0 text-base" />
              </Card>
              <FirstAidBlock topic={aid} compact />
              <div className="space-y-2">
                <h2 className="text-lg font-bold">Co můžete udělat vy?</h2>
                <div className="grid gap-2">
                  {([["wait", "Počkám u něj", "Ohlídám ho, než někdo dorazí"], ["box", "Dám ho do krabice", "A nechám na klidném místě"], ["deliver", "Odvezu ho sám", "K dobrovolníkovi nebo veterináři"]] as [ReporterChoice, string, string][]).map(([v, l, h]) => (
                    <button key={v} type="button" aria-pressed={choice === v} onClick={() => setChoice(choice === v ? null : v)}
                      className={cx("flex min-h-16 items-center gap-3 rounded-2xl border-2 px-4 py-2 text-left", choice === v ? "border-primary bg-primary-soft" : "border-line bg-surface")}>
                      <span className="min-w-0 flex-1"><span className="block font-semibold">{l}</span><span className="block text-sm text-muted">{h}</span></span>
                      <span className={cx("grid size-7 shrink-0 place-items-center rounded-full border-2", choice === v ? "border-primary bg-primary text-on-primary" : "border-line")}>{choice === v && <Icon name="check" size={16} />}</span>
                    </button>
                  ))}
                </div>
              </div>
              <Field label="Chcete něco dodat?" hint="Nepovinné">
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Např. sedí tu od rána, kulhá na levou nohu…" maxLength={600} />
              </Field>
              <Field label="Kontakt na vás" hint="Nepovinné. Uvidí ho jen dobrovolník, který pro holuba pojede.">
                <Input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Telefon nebo e-mail" inputMode="tel" maxLength={120} autoComplete="tel" />
              </Field>
              {!user && <p className="px-1 text-sm text-muted">Hlásíte bez účtu. Po odeslání dostanete odkaz, kde uvidíte, jak se holubovi daří.</p>}
              {SITE_KEY && <Turnstile siteKey={SITE_KEY} onToken={setToken} />}
            </>
          )}
        </div>
      </main>

      <div className="safe-b border-t border-line bg-bg px-4 py-3">
        <div className="mx-auto max-w-2xl space-y-2">
          {step === "photo" && (
            <>
              <Button block disabled={!file} icon="navigation" onClick={() => { setQuick(true); setStep("place"); }}>Rychlé hlášení: jen fotka a poloha</Button>
              <Button block variant="secondary" onClick={() => { setQuick(false); setStep("place"); }}>{file ? "Pokračovat a popsat stav" : "Pokračovat bez fotky"}</Button>
            </>
          )}
          {step === "place" && (submitsHere
            ? <Button block busy={busy} disabled={!pos || needsToken} icon="send" onClick={submit}>{mergeInto ? "Přidat k existujícímu hlášení" : "Odeslat hlášení"}</Button>
            : <Button block disabled={!pos} onClick={() => setStep("triage")}>Poloha sedí, pokračovat</Button>)}
          {step === "triage" && <Button block onClick={() => setStep("summary")}>Pokračovat</Button>}
          {step === "summary" && <Button block busy={busy} disabled={needsToken} icon="send" onClick={submit}>Odeslat hlášení</Button>}
        </div>
      </div>
    </div>
  );
}

function Question({ q, answers, setAnswers }: { q: (typeof QUESTIONS)[number]; answers: TriageAnswers; setAnswers: React.Dispatch<React.SetStateAction<TriageAnswers>> }) {
  const cur = yn(answers[q.key] as boolean | null | undefined);
  return (
    <div className="space-y-2">
      <h2 className="text-lg leading-snug font-bold">{q.q}</h2>
      {q.hint && <p className="-mt-1 text-sm text-muted">{q.hint}</p>}
      <BigChoice value={cur} onChange={(v) => setAnswers((a) => ({ ...a, [q.key]: cur === v ? null : v === "yes" }))}
        options={[{ value: "yes", label: "Ano", tone: q.danger === "yes" ? "danger" : "ok" }, { value: "no", label: "Ne", tone: q.danger === "no" ? "danger" : "ok" }]} />
    </div>
  );
}

function DoneView({ done, type }: { done: Done; type: ReturnType<typeof triage>["type"] }) {
  const sent = done.kind === "sent" ? done.res : null;
  const aid = firstAidFor(sent?.type ?? type);
  const link = sent ? (sent.tracking_token && !sent.merged ? `/sledovani/${sent.tracking_token}` : `/pripad/${sent.case_id}`) : null;
  return (
    <div className="flex h-full flex-col">
      <main className="safe-t flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
          <div className="grid place-items-center gap-3 py-4 text-center">
            <span className={cx("anim-pop grid size-20 place-items-center rounded-full", sent ? "bg-primary text-on-primary" : "bg-urgent-soft text-urgent")}>
              <Icon name={sent ? "check" : "wifiOff"} size={40} strokeWidth={2.4} />
            </span>
            <h1 className="text-2xl font-bold">
              {sent ? (sent.merged ? "Přidáno k existujícímu hlášení" : "Děkujeme, hlášení je u nás") : "Uloženo v telefonu"}
            </h1>
            <p className="max-w-sm text-muted">
              {sent
                ? sent.merged
                  ? "O tomhle holubovi už víme. Vaše fotka a poloha pomůžou dobrovolníkům."
                  : "Dali jsme vědět dobrovolníkům v okolí. Na odkazu níže uvidíte, kdo pro holuba jede."
                : "Teď nemáte signál. Hlášení se samo odešle, jakmile se telefon připojí – aplikaci nemusíte nechávat otevřenou na popředí, stačí ji později znovu otevřít."}
            </p>
            {sent && !sent.merged && <UrgencyBadge urgency={sent.urgency} className="text-base" />}
          </div>
          {!sent && <Notice tone="warn" title="Spěchá to?">Pokud holub krvácí nebo ho napadla kočka, zavolejte hned na některou z linek níže.</Notice>}
          <FirstAidBlock topic={aid} />
          <EmergencyContacts />
        </div>
      </main>
      <div className="safe-b border-t border-line bg-bg px-4 py-3">
        <div className="mx-auto grid max-w-2xl gap-2">
          {link && <Link to={link} replace className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-primary px-5 font-semibold text-on-primary shadow-card"><Icon name="eye" />Sledovat, jak se mu daří</Link>}
          <Link to="/" replace className="flex min-h-14 items-center justify-center rounded-2xl border-2 border-line bg-surface px-5 font-semibold">Zpět na mapu</Link>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── Cloudflare Turnstile ─────────────────────────
interface TurnstileApi { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void }
let turnstileLoad: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  turnstileLoad ??= new Promise((resolve, reject) => {
    const w = window as unknown as { turnstile?: TurnstileApi };
    if (w.turnstile) return resolve(w.turnstile);
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => (w.turnstile ? resolve(w.turnstile) : reject(new Error("Turnstile se nenačetl")));
    s.onerror = () => { turnstileLoad = null; reject(new Error("Turnstile se nenačetl")); };
    document.head.appendChild(s);
  });
  return turnstileLoad;
}

function Turnstile({ siteKey, onToken }: { siteKey: string; onToken: (t: string | null) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  useEffect(() => {
    let id: string | null = null, api: TurnstileApi | null = null, alive = true;
    loadTurnstile().then((t) => {
      if (!alive || !el.current) return;
      api = t;
      id = t.render(el.current, {
        sitekey: siteKey, language: "cs", theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        callback: (tok: string) => cb.current(tok), "expired-callback": () => cb.current(null), "error-callback": () => cb.current(null),
      });
    }).catch(() => { /* offline – hlášení půjde do fronty */ });
    return () => { alive = false; if (id && api) api.remove(id); cb.current(null); };
  }, [siteKey]);
  return <div ref={el} className="min-h-[65px]" aria-label="Ověření, že nejste robot" />;
}
