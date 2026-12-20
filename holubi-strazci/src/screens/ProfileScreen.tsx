import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { repo } from "@/data";
import type { BadgeDef, UserBadge } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { BADGE_CATEGORY_LABEL, ROLE_LABEL, TIER_LABEL, fmtDate, timeAgo } from "@/lib/labels";
import { MANUAL_GRANTS, XP_RULES, badgeProgress, titleFor, type BadgeContext } from "@shared/rules.ts";
import { Avatar, Button, Card, Empty, Field, Icon, IconButton, Loading, Notice, Page, ProgressBar, Section, Select, Sheet, Textarea, cx, useAction, useAsync, useToast } from "@/ui";
import { BadgeIcon } from "@/components/BadgeIcon";
import { shareBadgeCard } from "@/components/badgeShare";
import { FlightCardItem, GrainBowl } from "@/components/Flock";

const WEEK = 7 * 86400000;

function howToEarn(def: BadgeDef): string {
  const t = def.criteria.t as string;
  if (t === "manual") return "Uděluje koordinátor regionu za konkrétní zásluhu.";
  if (t === "team" || t === "team_total") return "Týmový odznak – získají ho všichni, kdo k cíli regionu přispěli.";
  if (t === "quiz") return "Projděte kvíz v První pomoci.";
  if (t === "profile") return "Vyplňte jméno, region, dovednosti a vybavení v profilu.";
  return "Počítají se jen události ověřené druhou osobou nebo koordinátorem.";
}

export default function ProfileScreen() {
  const { id } = useParams();
  const { user, profile: me, isStaff, loading: authLoading } = useAuth();
  const userId = id ?? user?.id ?? null;
  const own = !!user && userId === user.id;
  const toast = useToast();
  const act = useAction();
  const [open, setOpen] = useState<BadgeDef | null>(null);
  const [staffOpen, setStaffOpen] = useState(false);
  const [grantType, setGrantType] = useState<string>(MANUAL_GRANTS[0]);
  const [grantNote, setGrantNote] = useState("");
  const [grantSlug, setGrantSlug] = useState("");

  const q = useAsync(async () => {
    if (!userId) return null;
    const [profile, defs, badges, cards, kudos, xp, skills] = await Promise.all([
      repo.getProfile(userId), repo.listBadgeDefs(), repo.listUserBadges(userId),
      repo.listFlightCards({ rescuerId: userId, limit: 12 }), repo.listKudos(userId),
      own ? repo.listMyXpEvents() : Promise.resolve([]), own ? repo.getSkills(userId) : Promise.resolve(null),
    ]);
    return { profile, defs, badges, cards, kudos, xp, skills };
  }, [userId, own]);

  const d = q.data;
  const earned = useMemo(() => new Map((d?.badges ?? []).map((b) => [b.badge_id, b])), [d?.badges]);
  const ctx: BadgeContext | null = useMemo(() => {
    if (!d?.profile || !own) return null;
    return {
      events: d.xp.filter((e) => e.status === "verified"),
      profileComplete: d.profile.display_name !== "Nový strážce" && !!d.profile.region && !!d.skills?.skills.length && !!d.skills?.equipment.length,
      quizPassed: !!d.profile.quiz_passed_at,
      memberSince: d.profile.created_at,
    };
  }, [d, own]);

  if (!userId) {
    if (authLoading) return <Page title="Profil"><Loading /></Page>;
    return (
      <Page title="Profil zachránce">
        <Empty icon="feather" title="Přidejte se k hejnu"
          action={<Link to="/prihlaseni"><Button icon="user">Přihlásit se</Button></Link>}>
          S účtem sbíráte Zrnka, pírka a letové karty holubů, kterým jste pomohli. Nahlásit holuba v nouzi můžete i bez účtu.
        </Empty>
      </Page>
    );
  }
  if (q.loading && !d) return <Page title="Profil" back={!!id}><Loading /></Page>;
  if (!d?.profile) return <Page title="Profil" back><Empty title="Profil jsme nenašli">{q.error ?? "Možná už neexistuje."}</Empty></Page>;

  const p = d.profile;
  const t = titleFor(p.zrnka);
  const pending = d.xp.filter((e) => e.status === "pending");
  const pendingPoints = pending.reduce((s, e) => s + e.points, 0);
  const cats = [...new Set(d.defs.map((b) => b.category))];
  const visibleDefs = (cat: string) => d.defs.filter((b) => b.category === cat && (own || earned.has(b.id)));
  const manualDefs = d.defs.filter((b) => b.criteria.t === "manual" && !earned.has(b.id));
  const openBadge: UserBadge | undefined = open ? earned.get(open.id) : undefined;
  const openProg = open && ctx ? badgeProgress(open, ctx) : null;

  return (
    <Page title={own ? "Můj profil" : p.display_name} back={!!id}
      action={own ? <Link to="/nastaveni"><IconButton icon="settings" label="Nastavení" /></Link> : isStaff ? <IconButton icon="shield" label="Správa odznaků" onClick={() => setStaffOpen(true)} /> : undefined}>
      <Card className="space-y-4">
        <div className="flex items-center gap-3">
          <Avatar name={p.display_name} url={p.avatar_url} size={64} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-bold">{p.display_name}</h2>
            <p className="truncate text-sm text-muted">
              {ROLE_LABEL[p.role]}{p.is_verified && p.role !== "finder" ? " · ověřený člen" : ""}
            </p>
          </div>
          {own && <Link to="/profil/upravit"><IconButton icon="edit" label="Upravit profil" /></Link>}
        </div>
        <div className="flex items-center gap-4 rounded-2xl bg-surface-2 p-3">
          <GrainBowl progress={t.progress} size={104} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-sm font-semibold text-muted">Titul</p>
            <p className="text-xl leading-tight font-bold text-primary-strong">{t.current.name}</p>
            <p className="tabular text-[0.9375rem]"><strong>{p.zrnka.toLocaleString("cs-CZ")}</strong> Zrnek</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <ProgressBar value={t.progress} tone="gold" />
          <p className="tabular text-sm text-muted">
            {t.next ? <>Do titulu <strong className="text-ink">{t.next.name}</strong> zbývá {t.remaining.toLocaleString("cs-CZ")} Zrnek</> : "Nejvyšší titul. Hejno děkuje."}
          </p>
        </div>
        {own && pending.length > 0 && (
          <Link to="/overeni" className="flex items-center gap-2 rounded-2xl bg-accent-soft px-3 py-2.5 text-[0.9375rem]">
            <Icon name="clock" size={20} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1"><strong>{pendingPoints} Zrnek</strong> čeká na ověření ({pending.length}×)</span>
          </Link>
        )}
      </Card>

      {own && !p.is_verified && p.role === "finder" && (
        <Notice tone="info" title="Chcete pomáhat v terénu?">
          Vyplňte v profilu dovednosti a vybavení. Koordinátor regionu vás ověří a začnou vám chodit případy z okolí.
          <Link to="/profil/upravit" className="mt-1 block font-semibold text-primary-strong underline">Doplnit profil</Link>
        </Notice>
      )}

      <Section title={`Vitrína pírek · ${d.badges.length}${own ? ` z ${d.defs.length}` : ""}`}>
        {!own && d.badges.length === 0 && <Card><p className="text-muted">Zatím bez odznaků. První pírko je na cestě.</p></Card>}
        {cats.map((cat) => {
          const defs = visibleDefs(cat);
          if (!defs.length) return null;
          return (
            <Card key={cat} className="space-y-3">
              <h3 className="font-bold">{BADGE_CATEGORY_LABEL[cat] ?? cat}</h3>
              <div className="grid grid-cols-3 gap-x-2 gap-y-4">
                {defs.map((b) => {
                  const ub = earned.get(b.id);
                  const fresh = ub && Date.now() - new Date(ub.earned_at).getTime() < WEEK;
                  const prog = !ub && ctx ? badgeProgress(b, ctx) : null;
                  return (
                    <button key={b.id} type="button" onClick={() => setOpen(b)} className="flex flex-col items-center gap-1 rounded-2xl p-1 text-center active:bg-surface-2">
                      <span className="relative">
                        <BadgeIcon icon={b.icon} tier={b.tier} earned={!!ub} size={68} className={cx(fresh && "anim-pop")} />
                        {fresh && <span className="absolute -top-1 -right-2 rounded-full bg-accent px-1.5 py-0.5 text-[0.6875rem] font-bold text-white">nové</span>}
                      </span>
                      <span className={cx("text-[0.8125rem] leading-tight font-semibold", !ub && "text-muted")}>{b.name_cs}</span>
                      {prog && !prog.manual && <span className="tabular text-xs text-muted">{prog.current}/{prog.target}</span>}
                    </button>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </Section>

      <Section title="Letové karty">
        {d.cards.length === 0
          ? <Card><p className="text-muted">{own ? "Až vypustíte prvního holuba, objeví se tu jeho letová karta s příběhem." : "Zatím žádné vypuštění."}</p></Card>
          : <div className="space-y-3">{d.cards.map((c) => <FlightCardItem key={c.id} card={c} compact />)}</div>}
      </Section>

      <Section title={`Poděkování · ${d.kudos.length}`}>
        {d.kudos.length === 0
          ? <Card><p className="text-muted">Zatím žádné poděkování.</p></Card>
          : (
            <div className="space-y-2">
              {d.kudos.slice(0, 8).map((k) => (
                <Card key={k.id} className="flex gap-3">
                  <Icon name="heart" className="mt-0.5 shrink-0 text-critical" />
                  <div className="min-w-0">
                    <p className="text-[0.9375rem]">{k.message || "Děkuji!"}</p>
                    <p className="mt-0.5 text-sm text-muted">{k.from_name ?? "Nálezce"} · {timeAgo(k.created_at)}</p>
                  </div>
                </Card>
              ))}
            </div>
          )}
      </Section>

      {!own && user && (
        <Button variant="soft" icon="heart" block busy={act.busy}
          onClick={() => act.run(async () => { await repo.sendKudos(p.id, null, "Díky za tvoji práci pro hejno!"); await q.reload(); }, "Poděkování odesláno")}>
          Poděkovat
        </Button>
      )}

      {/* detail odznaku */}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name_cs}>
        {open && (
          <div className="space-y-4">
            <div className="grid place-items-center gap-2 pt-2">
              <BadgeIcon icon={open.icon} tier={open.tier} earned={!!openBadge} size={132} className={openBadge ? "anim-pop" : undefined} />
              {openBadge && <Icon name="feather" size={26} className="anim-float text-accent" />}
              <p className="text-sm font-bold tracking-wide text-muted uppercase">{TIER_LABEL[open.tier]} · {BADGE_CATEGORY_LABEL[open.category] ?? open.category}</p>
            </div>
            <p className="text-center text-lg">{open.description_cs}</p>
            {openBadge ? (
              <Notice tone="ok" title={`Získáno ${fmtDate(openBadge.earned_at)}`}>
                {openBadge.case_id && <Link to={`/pripad/${openBadge.case_id}`} className="font-semibold text-primary-strong underline">Zobrazit případ, za který je</Link>}
              </Notice>
            ) : (
              <Card className="space-y-2 bg-surface-2 shadow-none">
                <p className="font-bold">Jak ho získat</p>
                <p className="text-[0.9375rem]">{howToEarn(open)}</p>
                {open.is_seasonal && open.season_start && open.season_end && (
                  <p className="text-sm text-muted">Sezóna: {new Date(open.season_start).toLocaleDateString("cs-CZ", { day: "numeric", month: "long" })} – {new Date(open.season_end).toLocaleDateString("cs-CZ", { day: "numeric", month: "long" })}</p>
                )}
                {openProg && !openProg.manual && (
                  <div className="space-y-1 pt-1">
                    <ProgressBar value={openProg.current / openProg.target} tone="accent" />
                    <p className="tabular text-sm text-muted">{openProg.current} z {openProg.target}</p>
                  </div>
                )}
              </Card>
            )}
            {openBadge && (
              <Button variant="secondary" icon="share" block
                onClick={async () => {
                  try {
                    const r = await shareBadgeCard({ name: open.name_cs, description: open.description_cs, icon: open.icon, tier: open.tier, userName: p.display_name, title: t.current.name, earnedAt: openBadge.earned_at });
                    if (r === "downloaded") toast.show("Karta odznaku se stáhla");
                  } catch (e) { toast.show((e as Error).message, "error"); }
                }}>
                Sdílet kartu odznaku
              </Button>
            )}
            {openBadge && isStaff && !own && (
              <Button variant="ghost" size="md" block busy={act.busy}
                onClick={async () => { if (await act.run(() => repo.revokeBadge(openBadge.id), "Odznak odebrán")) { setOpen(null); await q.reload(); } }}>
                Odebrat odznak
              </Button>
            )}
          </div>
        )}
      </Sheet>

      {/* správa pro koordinátory */}
      <Sheet open={staffOpen} onClose={() => setStaffOpen(false)} title={`Ocenit: ${p.display_name}`}>
        <Field label="Zapsat zásluhu" hint="Zapíše se jako ověřená událost a započítá do odznaků.">
          <Select value={grantType} onChange={(e) => setGrantType(e.target.value)}>
            {MANUAL_GRANTS.map((g) => <option key={g} value={g}>{XP_RULES[g].label}{XP_RULES[g].points ? ` (+${XP_RULES[g].points} Zrnek)` : ""}</option>)}
          </Select>
        </Field>
        <Field label="Poznámka">
          <Textarea value={grantNote} onChange={(e) => setGrantNote(e.target.value)} placeholder="Za co přesně? (uvidí jen koordinátoři)" />
        </Field>
        <Button block busy={act.busy}
          onClick={async () => { if (await act.run(() => repo.grantFact(p.id, grantType, grantNote || null), "Zapsáno")) { setGrantNote(""); await q.reload(); } }}>
          Zapsat zásluhu
        </Button>
        {manualDefs.length > 0 && (
          <>
            <Field label="Udělit odznak ručně">
              <Select value={grantSlug} onChange={(e) => setGrantSlug(e.target.value)}>
                <option value="">Vyberte odznak…</option>
                {manualDefs.map((b) => <option key={b.id} value={b.slug}>{b.name_cs}</option>)}
              </Select>
            </Field>
            <Button variant="secondary" block disabled={!grantSlug} busy={act.busy}
              onClick={async () => { if (await act.run(() => repo.grantBadge(p.id, grantSlug), "Odznak udělen")) { setGrantSlug(""); await q.reload(); } }}>
              Udělit odznak
            </Button>
          </>
        )}
        <p className="text-sm text-muted">Odznak odeberete klepnutím na něj ve vitríně. Odznaky nikdy nemění přístup k přesným polohám případů.</p>
      </Sheet>
    </Page>
  );
}
