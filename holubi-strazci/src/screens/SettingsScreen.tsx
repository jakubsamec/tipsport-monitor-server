import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { repo } from "@/data";
import type { CaseType, NotificationPrefs } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { getPosition } from "@/lib/geo";
import { TYPE_LABEL } from "@/lib/labels";
import { currentPushEndpoint, disablePush, enablePush, pushPermission, pushSupported } from "@/lib/push";
import { Button, Card, Chip, Field, Loading, Notice, Page, Section, Select, Tabs, Toggle, useAction, useAsync, useToast } from "@/ui";

type Theme = "system" | "light" | "dark";
type Prefs = Omit<NotificationPrefs, "user_id">;
const DEFAULTS: Prefs = { base_lat: null, base_lng: null, radius_km: 5, case_types: [], quiet_from: 22, quiet_to: 7, quiet_enabled: true, digest_normal: true, badges_enabled: true };
const HOURS = Array.from({ length: 24 }, (_, h) => h);

function applyTheme(t: Theme) {
  if (t === "system") localStorage.removeItem("hs-theme"); else localStorage.setItem("hs-theme", t);
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export default function SettingsScreen() {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const act = useAction();
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem("hs-theme") as Theme | null) ?? "system");
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [pushOn, setPushOn] = useState(false);
  const [dirty, setDirty] = useState(false);
  const q = useAsync(async () => (user ? { prefs: await repo.getPrefs(), endpoint: await currentPushEndpoint() } : null), [user?.id]);

  useEffect(() => {
    if (!q.data) return;
    if (q.data.prefs) { const { user_id: _u, ...rest } = q.data.prefs as NotificationPrefs & { updated_at?: string }; delete (rest as { updated_at?: string }).updated_at; setPrefs(rest); }
    setPushOn(!!q.data.endpoint && pushPermission() === "granted");
  }, [q.data]);

  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => { setPrefs((p) => ({ ...p, [k]: v })); setDirty(true); };
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  const togglePush = (on: boolean) => act.run(async () => {
    if (on) {
      await repo.subscribePush(await enablePush());
      if (!q.data?.prefs) await repo.savePrefs(prefs);
      setPushOn(true);
    } else {
      const ep = await disablePush();
      if (ep) await repo.unsubscribePush(ep);
      setPushOn(false);
    }
  }, on ? "Oznámení zapnuta" : "Oznámení vypnuta");

  const useMyPosition = async () => {
    try {
      const p = await getPosition();
      // zaokrouhlujeme na ~100 m – přesnou adresu nepotřebujeme a neukládáme
      setPrefs((x) => ({ ...x, base_lat: Math.round(p.lat * 1000) / 1000, base_lng: Math.round(p.lng * 1000) / 1000 }));
      setDirty(true);
      toast.show("Výchozí bod nastaven");
    } catch (e) { toast.show((e as Error).message, "error"); }
  };

  return (
    <Page title="Nastavení" back>
      <Section title="Vzhled">
        <Tabs value={theme} onChange={(t) => { setTheme(t); applyTheme(t); }} tabs={[{ value: "system", label: "Podle telefonu" }, { value: "light", label: "Světlý" }, { value: "dark", label: "Tmavý" }]} />
      </Section>

      {!standalone && (
        <Notice tone="info" title="Přidejte si aplikaci na plochu">
          {isIos ? "V Safari klepněte na Sdílet a zvolte „Přidat na plochu“. Na iPhonu fungují oznámení až potom." : "V nabídce prohlížeče zvolte „Nainstalovat aplikaci“ nebo „Přidat na plochu“. Otevře se rychleji a první pomoc poběží i bez signálu."}
        </Notice>
      )}

      {loading ? <Loading /> : !user ? (
        <Notice tone="info" title="Oznámení o případech v okolí">
          Chodí přihlášeným ověřeným dobrovolníkům.
          <Link to="/prihlaseni" className="mt-1 block font-semibold text-primary-strong underline">Přihlásit se</Link>
        </Notice>
      ) : q.loading && !q.data ? <Loading /> : (
        <>
          <Section title="Oznámení">
            <Card className="space-y-2">
              {pushSupported() ? (
                <Toggle checked={pushOn} onChange={(v) => void togglePush(v)} label="Oznámení na tomto zařízení" hint="Nové případy v okolí, zprávy k vašim případům, nová pírka." />
              ) : (
                <p className="text-[0.9375rem] text-muted">Tento prohlížeč oznámení nepodporuje{isIos ? " – na iPhonu si nejdřív přidejte aplikaci na plochu" : ""}. Případy uvidíte v aplikaci.</p>
              )}
              {pushPermission() === "denied" && <Notice tone="warn">Oznámení jsou zakázaná v nastavení prohlížeče. Povolte je tam a zkuste to znovu.</Notice>}
            </Card>
          </Section>

          <Section title="Kde chci pomáhat">
            <Card className="space-y-4">
              <Field label="Okruh">
                <div className="grid grid-cols-4 gap-2">
                  {([2, 5, 10, 25] as const).map((km) => <Chip key={km} active={prefs.radius_km === km} onClick={() => set("radius_km", km)} className="justify-center px-2">{km} km</Chip>)}
                </div>
              </Field>
              <div className="space-y-2">
                <p className="text-[0.9375rem]">
                  {prefs.base_lat != null ? <>Výchozí bod je nastavený <span className="tabular text-muted">({prefs.base_lat.toFixed(3)}, {prefs.base_lng?.toFixed(3)})</span>.</> : "Výchozí bod zatím není nastavený – bez něj nevíme, které případy jsou ve vašem okruhu."}
                </p>
                <Button variant="secondary" size="md" icon="locate" block onClick={() => void useMyPosition()}>Použít moji aktuální polohu</Button>
                <p className="text-sm text-muted">Polohu zaokrouhlíme asi na 100 metrů a nikomu ji neukazujeme. Slouží jen k výběru oznámení.</p>
              </div>
            </Card>
          </Section>

          <Section title="Typy případů">
            <Card className="space-y-3">
              <p className="text-sm text-muted">{prefs.case_types.length ? "Oznámíme jen vybrané typy." : "Nic nevybráno = chodí všechny typy."}</p>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(TYPE_LABEL) as CaseType[]).map((t) => (
                  <Chip key={t} active={prefs.case_types.includes(t)} onClick={() => set("case_types", prefs.case_types.includes(t) ? prefs.case_types.filter((x) => x !== t) : [...prefs.case_types, t])}>{TYPE_LABEL[t]}</Chip>
                ))}
              </div>
            </Card>
          </Section>

          <Section title="Klid a souhrny">
            <Card className="space-y-3">
              <Toggle checked={prefs.quiet_enabled} onChange={(v) => set("quiet_enabled", v)} label="Noční tichý režim" hint="Kritické případy projdou vždy – jde při nich o minuty." />
              {prefs.quiet_enabled && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Od"><Select value={prefs.quiet_from} onChange={(e) => set("quiet_from", Number(e.target.value))}>{HOURS.map((h) => <option key={h} value={h}>{h}:00</option>)}</Select></Field>
                  <Field label="Do"><Select value={prefs.quiet_to} onChange={(e) => set("quiet_to", Number(e.target.value))}>{HOURS.map((h) => <option key={h} value={h}>{h}:00</option>)}</Select></Field>
                </div>
              )}
              <Toggle checked={prefs.digest_normal} onChange={(v) => set("digest_normal", v)} label="Běžné případy v souhrnu" hint="Místo každého zvlášť přijde jedno shrnutí. Kritické a urgentní chodí hned." />
              <Toggle checked={prefs.badges_enabled} onChange={(v) => set("badges_enabled", v)} label="Nová pírka a týmové cíle" hint="Dáme vědět, když získáte odznak nebo region splní cíl." />
            </Card>
          </Section>

          <Button block disabled={!dirty} busy={act.busy} onClick={async () => { if (await act.run(() => repo.savePrefs(prefs), "Nastavení uloženo")) setDirty(false); }}>
            {dirty ? "Uložit nastavení" : "Nastavení je uložené"}
          </Button>

          <Section title="Účet">
            <Card className="space-y-3">
              <p className="truncate text-[0.9375rem] text-muted">{user.email}</p>
              <Button variant="secondary" icon="logout" block onClick={async () => { await repo.signOut(); nav("/"); }}>Odhlásit se</Button>
            </Card>
          </Section>
        </>
      )}
    </Page>
  );
}
