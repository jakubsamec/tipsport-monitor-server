import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { repo } from "@/data";
import type { FlockSpot, LeaderboardCategory } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { plural } from "@/lib/labels";
import { titleFor } from "@shared/rules.ts";
import { Avatar, Card, Chip, Icon, Loading, Notice, Page, ProgressBar, Row, RowGroup, Section, Select, cx, useAsync, type IconName } from "@/ui";
import { BadgeIcon } from "@/components/BadgeIcon";
import { FlightCardItem } from "@/components/Flock";

const SPOT: Record<FlockSpot["category"], { title: string; icon: IconName; unit: [string, string, string] }> = {
  mentorship: { title: "Mentor týdne", icon: "users", unit: ["nováček", "nováčci", "nováčků"] },
  transport: { title: "Převoz týdne", icon: "car", unit: ["převoz", "převozy", "převozů"] },
  string_foot_treated: { title: "Šňůrkáč týdne", icon: "scissors", unit: ["ošetření", "ošetření", "ošetření"] },
  release: { title: "Vypuštění týdne", icon: "feather", unit: ["vypuštění", "vypuštění", "vypuštění"] },
};
const CATS: { value: LeaderboardCategory; label: string }[] = [
  { value: "all", label: "Vše" }, { value: "string", label: "Šňůrkáči" }, { value: "transport", label: "Převozy" }, { value: "care", label: "Péče" }, { value: "loft", label: "Holubníky" },
];
const dm = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" });

function Spotlight({ spots }: { spots: FlockSpot[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (spots.length < 2) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % spots.length), 6000);
    return () => window.clearInterval(t);
  }, [spots.length]);
  if (!spots.length) {
    return <Card><p className="text-muted">Tento týden se hejno teprve rozlétá. Spotlight ukazuje jen ty, kdo si v profilu zapnuli zobrazování.</p></Card>;
  }
  const s = spots[i % spots.length];
  const m = SPOT[s.category];
  return (
    <Card className="space-y-3 bg-accent-soft">
      <div key={s.category} className="anim-fade flex items-center gap-3">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-accent text-white"><Icon name={m.icon} size={28} /></span>
        <Link to={`/profil/${s.user_id}`} className="min-w-0 flex-1">
          <p className="text-sm font-bold tracking-wide text-accent uppercase">{m.title}</p>
          <p className="truncate text-xl font-bold">{s.display_name}</p>
          <p className="text-sm text-muted">{s.count} {plural(s.count, ...m.unit)} za posledních 7 dní</p>
        </Link>
      </div>
      {spots.length > 1 && (
        <div className="flex justify-center gap-1">
          {spots.map((x, k) => (
            <button key={x.category} type="button" aria-label={SPOT[x.category].title} onClick={() => setI(k)} className="grid size-8 place-items-center">
              <span className={cx("h-2 rounded-full transition-all", k === i % spots.length ? "w-6 bg-accent" : "w-2 bg-accent/30")} />
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function CommunityScreen() {
  const { profile } = useAuth();
  const myRegion = profile?.region ?? "praha";
  const [lbRegion, setLbRegion] = useState<string>("");
  const [cat, setCat] = useState<LeaderboardCategory>("all");

  const q = useAsync(async () => {
    const [spots, goal, quests, defs, cards, regions] = await Promise.all([
      repo.flockOfWeek(), repo.getTeamGoal(myRegion), repo.listQuests(), repo.listBadgeDefs(), repo.listFlightCards({ limit: 4 }), repo.listRegions(),
    ]);
    return { spots, goal, quests, defs, cards, regions };
  }, [myRegion]);
  const lb = useAsync(() => repo.leaderboard(lbRegion || null, cat), [lbRegion, cat]);

  if (q.loading && !q.data) return <Page title="Hejno"><Loading /></Page>;
  if (!q.data) return <Page title="Hejno"><Notice tone="warn" title="Hejno se nepodařilo načíst">{q.error}</Notice></Page>;
  const { spots, goal, quests, defs, cards, regions } = q.data;
  const regionName = regions.find((r) => r.slug === myRegion)?.name_cs ?? myRegion;
  const today = new Date().toISOString().slice(0, 10);
  const liveQuests = quests.filter((x) => x.ends_on >= today);

  return (
    <Page title="Hejno" subtitle="Zachraňujeme spolu">
      <Section title="Hejno týdne"><Spotlight spots={spots} /></Section>

      <Section title={`Týmový cíl · ${regionName}`}>
        {goal ? (
          <Card className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <p className="tabular text-3xl font-bold">{goal.current_rescues}<span className="text-lg font-semibold text-muted"> / {goal.target_rescues}</span></p>
              <p className="text-right text-sm text-muted">{plural(goal.target_rescues, "záchrana", "záchrany", "záchran")} tento měsíc</p>
            </div>
            <ProgressBar value={goal.current_rescues / goal.target_rescues} />
            {goal.completed_at
              ? <Notice tone="ok" title="Cíl splněn. Skvělá práce, hejno!">{goal.reward_text}</Notice>
              : goal.reward_text && (
                <p className="flex gap-2 text-[0.9375rem]"><Icon name="trophy" size={20} className="mt-0.5 shrink-0 text-gold" /><span><strong>Společná odměna:</strong> {goal.reward_text}</span></p>
              )}
          </Card>
        ) : <Card><p className="text-muted">Pro tento měsíc zatím region nemá vypsaný cíl. Koordinátor ho může přidat.</p></Card>}
      </Section>

      <Section title="Sezónní výzvy">
        {liveQuests.length === 0 && <Card><p className="text-muted">Teď žádná výzva neběží.</p></Card>}
        <div className="space-y-2">
          {liveQuests.map((x) => {
            const active = x.starts_on <= today;
            const badge = defs.find((b) => b.id === x.badge_id);
            const total = Math.max(1, (new Date(x.ends_on).getTime() - new Date(x.starts_on).getTime()) / 86400000 + 1);
            const done = active ? Math.min(1, ((Date.now() - new Date(x.starts_on).getTime()) / 86400000) / total) : 0;
            const startsIn = Math.ceil((new Date(x.starts_on).getTime() - Date.now()) / 86400000);
            return (
              <Card key={x.id} className="space-y-2.5">
                <div className="flex items-start gap-3">
                  {badge ? <BadgeIcon icon={badge.icon} tier={badge.tier} size={52} earned={active} /> : <Icon name="calendar" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="font-bold">{x.name_cs}</h3>
                      <span className={cx("rounded-full px-2 py-0.5 text-xs font-bold", active ? "bg-primary-soft text-primary-strong" : "bg-surface-2 text-muted")}>
                        {active ? "Právě běží" : `Za ${startsIn} ${plural(startsIn, "den", "dny", "dní")}`}
                      </span>
                    </div>
                    <p className="text-[0.9375rem] text-muted">{x.description_cs}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted">
                  <Icon name="calendar" size={16} className="shrink-0" />
                  <span className="tabular shrink-0">{dm(x.starts_on)}</span>
                  <ProgressBar value={done} tone="accent" className="h-2 flex-1" />
                  <span className="tabular shrink-0">{dm(x.ends_on)}</span>
                </div>
              </Card>
            );
          })}
        </div>
      </Section>

      <Section title="Šťastné návraty">
        {cards.length === 0 ? <Card><p className="text-muted">První letová karta na sebe nenechá dlouho čekat.</p></Card>
          : <div className="space-y-3">{cards.map((c) => <FlightCardItem key={c.id} card={c} compact />)}</div>}
      </Section>

      <Section title="Žebříček · posledních 30 dní">
        <Card className="space-y-3">
          <p className="text-sm text-muted">Jen pro radost a jen ti, kdo o to stojí – zobrazování si každý zapíná sám v profilu. Kdo chybí, pomáhá úplně stejně.</p>
          <Select value={lbRegion} onChange={(e) => setLbRegion(e.target.value)} aria-label="Region žebříčku">
            <option value="">Celá republika</option>
            {regions.map((r) => <option key={r.slug} value={r.slug}>{r.name_cs}</option>)}
          </Select>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {CATS.map((c) => <Chip key={c.value} active={cat === c.value} onClick={() => setCat(c.value)}>{c.label}</Chip>)}
          </div>
          {lb.loading && !lb.data ? <Loading /> : !lb.data?.length ? <p className="py-4 text-center text-muted">V této kategorii zatím nikdo není.</p> : (
            <ol className="divide-y divide-line">
              {lb.data.map((r, i) => (
                <li key={r.user_id}>
                  <Link to={`/profil/${r.user_id}`} className="flex min-h-14 items-center gap-3 py-1.5">
                    <span className={cx("tabular w-6 shrink-0 text-center font-bold", i < 3 ? "text-gold" : "text-muted")}>{i + 1}</span>
                    <Avatar name={r.display_name} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{r.display_name}</span>
                      <span className="block truncate text-sm text-muted">{titleFor(r.zrnka_total).current.name}</span>
                    </span>
                    <span className="tabular shrink-0 font-bold">{r.points}</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </Section>

      <RowGroup>
        <Row icon="chart" title="Statistiky" subtitle="Kolik holubů se vrátilo na oblohu" to="/statistiky" />
        <Row icon="home" title="Holubníky" subtitle="Směny, výměny vajec, sčítání" to="/holubniky" />
      </RowGroup>
    </Page>
  );
}
