import type { Availability, CaseStatus, CaseType, DangerKind, Equipment, LoftLogType, ReporterChoice, Role, Skill, Urgency } from "@/data/types";

export const URGENCY_LABEL: Record<Urgency, string> = { critical: "Kritické", urgent: "Urgentní", normal: "Běžné", watch: "Sledovat" };
export const URGENCY_ORDER: Urgency[] = ["critical", "urgent", "normal", "watch"];
/** CSS proměnná barvy pinu / štítku */
export const URGENCY_VAR: Record<Urgency, string> = { critical: "var(--critical)", urgent: "var(--urgent)", normal: "var(--normal)", watch: "var(--watch)" };

export const TYPE_LABEL: Record<CaseType, string> = {
  injured: "Zraněný / nelétá", string_foot: "Šňůrkáč", nestling: "Neopeřené mládě", fledgling: "Opeřené mládě",
  trapped: "Uvězněný", sick: "Podezření na nemoc", window_strike: "Náraz do skla", cat_attack: "Napadení kočkou", other: "Jiné",
};

export const STATUS_LABEL: Record<CaseStatus, string> = {
  new: "Nové", verified: "Ověřeno", claimed: "Převzato", en_route: "Na cestě", secured: "Zabezpečeno v krabici",
  handed_over: "Předáno", in_care: "V péči", in_treatment: "V léčbě", ready_for_release: "Připraveno k vypuštění",
  released: "Vypuštěno", treated_on_site: "Ošetřeno na místě a vypuštěno", not_saved: "Nepodařilo se zachránit", unconfirmed: "Nepotvrzeno",
};
/** Hlavní linie životního cyklu (pro ukazatel průběhu). */
export const STATUS_FLOW: CaseStatus[] = ["new", "verified", "claimed", "en_route", "secured", "handed_over", "in_care", "ready_for_release", "released"];
export const CLOSED_STATUSES: CaseStatus[] = ["released", "treated_on_site", "not_saved", "unconfirmed"];
export const isClosed = (s: CaseStatus) => CLOSED_STATUSES.includes(s);

export const ROLE_LABEL: Record<Role, string> = {
  finder: "Nálezce", volunteer: "Dobrovolník", caregiver: "Pečovatel", coordinator: "Koordinátor regionu",
  vet: "Veterinář / záchranná stanice", loft_manager: "Správce holubníku", admin: "Admin",
};
export const SKILL_LABEL: Record<Skill, string> = {
  string_foot: "Šňůrkáči", capture: "Odchyt", transport_car: "Převoz autem", baby_feeding: "Krmení mláďat", quarantine: "Karanténa",
};
export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  box: "Krabice", net: "Podběrák / síť", scissors: "Nůžky a pinzeta", gloves: "Rukavice", car: "Auto", carrier: "Přepravka", first_aid: "Lékárnička",
};
export const AVAILABILITY_LABEL: Record<Availability, string> = {
  anytime: "Kdykoli", daytime: "Přes den", evenings: "Večery", weekends: "Víkendy", emergency_only: "Jen v nouzi",
};
export const CHOICE_LABEL: Record<ReporterChoice, string> = { wait: "Počká na místě", box: "Dá holuba do krabice", deliver: "Sám ho odveze" };
export const LOFT_LOG_LABEL: Record<LoftLogType, string> = { feeding: "Krmení", cleaning: "Úklid", egg_swap: "Výměna vajec", count: "Sčítání", health: "Zdravotní poznámka" };
export const DANGER_LABEL: Record<DangerKind, string> = { net: "Síť", spikes: "Hroty", glass: "Sklo", glue: "Lepidlo", building: "Nebezpečná budova", other: "Jiné" };
export const BADGE_CATEGORY_LABEL: Record<string, string> = {
  first_steps: "První kroky", string_foot: "Šňůrkáči", babies: "Mláďata", rescue: "Záchrana a péče", transport: "Převozy",
  community: "Komunita", loft: "Holubníky", quality: "Kvalita", seasonal: "Sezónní", team: "Týmové",
};
export const TIER_LABEL: Record<string, string> = { bronze: "Bronzové pírko", silver: "Stříbrné pírko", gold: "Zlaté pírko", platinum: "Platinové pírko" };

/** Popis události v časové ose. */
export function eventLabel(eventType: string): string {
  if (eventType.startsWith("status:")) return STATUS_LABEL[eventType.slice(7) as CaseStatus] ?? eventType;
  return ({
    care_day: "Den péče", string_treated: "Šňůrkáč ošetřen (foto před a po)", transport_requested: "Žádost o převoz", transport_accepted: "Převoz přijat",
    transport_handed_over: "Předávka zapsána", transport_confirmed: "Předávka potvrzena", escalated: "Eskalováno koordinátorovi",
    duplicate_merged: "Sloučeno s duplicitním hlášením", duplicate_report: "Další nálezce hlásí téhož holuba", no_reward: "Bez odměny (rozhodnutí koordinátora)",
  } as Record<string, string>)[eventType] ?? eventType;
}

/** 1 holub, 2 holubi, 5 holubů */
export function plural(n: number, one: string, few: string, many: string): string {
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "právě teď";
  const m = Math.round(s / 60);
  if (m < 60) return `před ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `před ${h} h`;
  const d = Math.round(h / 24);
  if (d < 31) return `před ${d} ${plural(d, "dnem", "dny", "dny")}`;
  return new Date(iso).toLocaleDateString("cs-CZ");
}
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" });
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
export const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000 / 50) * 50} m` : `${km.toFixed(km < 10 ? 1 : 0).replace(".", ",")} km`);
