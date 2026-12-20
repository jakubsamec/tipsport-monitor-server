// Sdílená pravidla hry „Zrnka a pírka" a triage.
// Čistý TypeScript bez závislostí – používá ho Edge Function (Deno) i frontend (Vite).

// ───────────────────────── Tituly ─────────────────────────
export const TITLES = [
  { min: 0, name: "Pírko" },
  { min: 50, name: "Holoubě" },
  { min: 150, name: "Mladý letec" },
  { min: 350, name: "Strážce" },
  { min: 700, name: "Ochránce hejna" },
  { min: 1200, name: "Vrchní strážce" },
  { min: 2000, name: "Holubí anděl" },
  { min: 3500, name: "Legenda hejna" },
] as const;

export function titleFor(zrnka: number) {
  let i = 0;
  for (let k = 0; k < TITLES.length; k++) if (zrnka >= TITLES[k].min) i = k;
  const current = TITLES[i];
  const next = TITLES[i + 1] ?? null;
  const progress = next ? (zrnka - current.min) / (next.min - current.min) : 1;
  return { level: i, current, next, progress: Math.max(0, Math.min(1, progress)), remaining: next ? next.min - zrnka : 0 };
}

// ───────────────────────── Zrnka ─────────────────────────
export const DAILY_CAP = 100;
export const CARE_DAY_CAP_PER_CASE = 10; // max 10 dní péče na případ
export const TRANSPORT_BONUS_CAP = 15; // +1 Zrnko za každé 2 km, nejvýš +15
export const KUDOS_CAP_PER_CASE = 1;

export interface XpRule {
  points: number;
  /** rutinní = stačí potvrzení druhou osobou; jinak ověřuje koordinátor */
  routine: boolean;
  label: string;
}

export const XP_RULES: Record<string, XpRule> = {
  report_verified: { points: 5, routine: true, label: "Ověřené nahlášení" },
  claim_arrival: { points: 5, routine: true, label: "Převzetí a příjezd" },
  secured: { points: 10, routine: true, label: "Zabezpečení do krabice" },
  transport: { points: 15, routine: true, label: "Převoz" },
  string_foot_treated: { points: 20, routine: false, label: "Ošetření šňůrkáče na místě" },
  nest_return: { points: 20, routine: false, label: "Vrácení mláděte do hnízda" },
  care_day: { points: 5, routine: true, label: "Den péče" },
  release: { points: 25, routine: true, label: "Vypuštění" },
  fledgling_left: { points: 15, routine: false, label: "Mládě správně ponecháno rodičům" },
  mentorship: { points: 15, routine: false, label: "Mentorství" },
  loft_feeding: { points: 10, routine: true, label: "Směna krmení v holubníku" },
  loft_cleaning: { points: 10, routine: true, label: "Úklid holubníku" },
  egg_swap: { points: 10, routine: true, label: "Výměna vajec za atrapy" },
  loft_count: { points: 5, routine: true, label: "Sčítání holubů" },
  kudos: { points: 3, routine: true, label: "Poděkování od nálezce" },
  // „fakta" bez Zrnek – slouží jen jako podklad pro odznaky
  fast_claim: { points: 0, routine: true, label: "Převzetí do 15 minut" },
  photo_doc_complete: { points: 0, routine: true, label: "Kompletní fotodokumentace" },
  triage_correct: { points: 0, routine: true, label: "Správná triage" },
  relay_3plus: { points: 0, routine: true, label: "Štafeta 3+ lidí" },
  long_transport: { points: 0, routine: true, label: "Převoz 30+ km" },
  release_original_site: { points: 0, routine: true, label: "Vypuštění na původní lokalitě" },
  release_after_severe: { points: 0, routine: true, label: "Vypuštění po těžkém zranění" },
  fledgling_raised: { points: 0, routine: true, label: "Dochované mládě" },
  night_feeding: { points: 0, routine: true, label: "Noční krmení" },
  peer_kudos: { points: 0, routine: true, label: "Doporučení od parťáka" },
  buddy: { points: 0, routine: false, label: "Doprovod nováčka" },
  connector: { points: 0, routine: false, label: "Propojení nálezce s pečovatelem" },
  outreach: { points: 0, routine: false, label: "Osvěta" },
  badge_bonus: { points: 0, routine: true, label: "Bonus za odznak" },
};

/** Typy, které smí koordinátor udělit ručně. */
export const MANUAL_GRANTS = ["mentorship", "buddy", "connector", "outreach"] as const;

export function transportPoints(distanceKm: number): number {
  return XP_RULES.transport.points + Math.min(TRANSPORT_BONUS_CAP, Math.floor(Math.max(0, distanceKm) / 2));
}

/** Ořízne body tak, aby denní součet nepřekročil strop. */
export function capDaily(points: number, alreadyToday: number): number {
  return Math.max(0, Math.min(points, DAILY_CAP - alreadyToday));
}

// ───────────────────────── Odznaky ─────────────────────────
export interface BadgeDef {
  id: string;
  slug: string;
  name_cs: string;
  category: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
  icon: string;
  description_cs: string;
  criteria: Record<string, unknown>;
  xp_reward: number;
  is_seasonal: boolean;
  season_start: string | null;
  season_end: string | null;
  sort_order: number;
}

export interface BadgeContext {
  /** jen OVĚŘENÉ události uživatele */
  events: { event_type: string; created_at: string }[];
  profileComplete: boolean;
  quizPassed: boolean;
  memberSince: string;
  now?: Date;
}

export interface BadgeProgress {
  current: number;
  target: number;
  done: boolean;
  /** odznak uděluje koordinátor nebo tým – průběh se neukazuje číslem */
  manual: boolean;
}

const md = (d: Date) => (d.getUTCMonth() + 1) * 100 + d.getUTCDate();

/** Je datum v (každoročně se opakující) sezóně? Umí i sezónu přes Nový rok. */
export function inSeason(date: Date, start: string | null, end: string | null): boolean {
  if (!start || !end) return true;
  const s = md(new Date(start + "T00:00:00Z"));
  const e = md(new Date(end + "T00:00:00Z"));
  // datum bereme v pražském čase
  const local = new Date(date.getTime() + pragueOffsetMs(date));
  const x = md(local);
  return s <= e ? x >= s && x <= e : x >= s || x <= e;
}

/** Posun Europe/Prague vůči UTC v ms (letní/zimní čas). */
export function pragueOffsetMs(date: Date): number {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Prague", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function pragueHour(date: Date): number {
  return new Date(date.getTime() + pragueOffsetMs(date)).getUTCHours();
}

/** Pražský den jako YYYY-MM-DD. */
export function pragueDay(date: Date): string {
  return new Date(date.getTime() + pragueOffsetMs(date)).toISOString().slice(0, 10);
}

function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-${w}`;
}

export function badgeProgress(def: Pick<BadgeDef, "criteria" | "season_start" | "season_end">, ctx: BadgeContext): BadgeProgress {
  const c = def.criteria as { t?: string; events?: string[]; count?: number; weeks?: number; season?: boolean; month?: number; day?: number; years?: number; target?: number };
  const now = ctx.now ?? new Date();
  const of = (types: string[] = []) => ctx.events.filter((e) => types.includes(e.event_type));
  switch (c.t) {
    case "events": {
      let ev = of(c.events);
      if (c.season) ev = ev.filter((e) => inSeason(new Date(e.created_at), def.season_start, def.season_end));
      const target = c.count ?? 1;
      return { current: Math.min(ev.length, target), target, done: ev.length >= target, manual: false };
    }
    case "weeks": {
      const weeks = new Set(of(c.events).map((e) => isoWeek(new Date(e.created_at)))).size;
      const target = c.weeks ?? 1;
      return { current: Math.min(weeks, target), target, done: weeks >= target, manual: false };
    }
    case "profile":
      return { current: ctx.profileComplete ? 1 : 0, target: 1, done: ctx.profileComplete, manual: false };
    case "quiz":
      return { current: ctx.quizPassed ? 1 : 0, target: 1, done: ctx.quizPassed, manual: false };
    case "day": {
      const hit = ctx.events.some((e) => {
        const d = new Date(new Date(e.created_at).getTime() + pragueOffsetMs(new Date(e.created_at)));
        return d.getUTCMonth() + 1 === c.month && d.getUTCDate() === c.day;
      });
      return { current: hit ? 1 : 0, target: 1, done: hit, manual: false };
    }
    case "anniversary": {
      const years = (now.getTime() - new Date(ctx.memberSince).getTime()) / (365.25 * 86400000);
      const target = c.years ?? 1;
      return { current: Math.min(Math.floor(years), target), target, done: years >= target, manual: false };
    }
    default: // manual, team, team_total – vyhodnocuje server / koordinátor
      return { current: 0, target: 1, done: false, manual: true };
  }
}

// ───────────────────────── Triage ─────────────────────────
export type CaseType = "injured" | "string_foot" | "nestling" | "fledgling" | "trapped" | "sick" | "window_strike" | "cat_attack" | "other";
export type Urgency = "critical" | "urgent" | "normal" | "watch";

export interface TriageAnswers {
  flies?: boolean | null;
  bleeding?: boolean | null;
  baby?: "no" | "feathered" | "unfeathered" | null;
  string_feet?: boolean | null;
  trapped?: boolean | null;
  sick_signs?: boolean | null;
  cat_attack?: boolean | null;
  window_strike?: boolean | null;
  ring?: boolean | null;
}

/** Automatická urgentnost a typ případu z odpovědí. Aplikace nediagnostikuje – jen třídí. */
export function triage(a: TriageAnswers): { type: CaseType; urgency: Urgency } {
  let type: CaseType = "other";
  if (a.trapped) type = "trapped";
  else if (a.cat_attack) type = "cat_attack";
  else if (a.string_feet) type = "string_foot"; // i krvácející šňůrkáč je šňůrkáč (urgentnost to zohlední)
  else if (a.bleeding) type = "injured";
  else if (a.baby === "unfeathered") type = "nestling";
  else if (a.baby === "feathered") type = "fledgling";
  else if (a.window_strike) type = "window_strike";
  else if (a.sick_signs) type = "sick";
  else if (a.flies === false) type = "injured";

  let urgency: Urgency = "normal";
  if (a.bleeding || a.cat_attack || a.trapped || a.baby === "unfeathered") urgency = "critical";
  else if (a.sick_signs || a.window_strike || a.string_feet || (a.flies === false && a.baby !== "feathered")) urgency = "urgent";
  else if (a.baby === "feathered") urgency = "watch";
  else if (a.flies === true) urgency = "watch";
  return { type, urgency };
}

/** Eskalační lhůty v minutách. */
export const ESCALATION_MINUTES: Record<Urgency, number> = { critical: 30, urgent: 120, normal: 120, watch: 120 };

// ───────────────────────── Geo ─────────────────────────
export function distKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Je hodina v nočním klidu? (např. 22 → 7) */
export function inQuietHours(hour: number, from: number, to: number): boolean {
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
}
