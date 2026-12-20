// Notifikace: zápis do tabulky notifications + Web Push (VAPID). Žádná placená služba.
import webpush from "npm:web-push@3.6.7";
import type { Db } from "./util.ts";
import { TYPE_LABEL } from "./util.ts";
import { distKm, inQuietHours, pragueHour, pragueOffsetMs } from "./rules.ts";

export interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
  critical?: boolean;
  case_id?: string;
  actions?: { action: string; title: string }[];
}
interface Sub { id: string; endpoint: string; p256dh: string; auth: string }

let vapidReady: boolean | null = null;
function vapid(): boolean {
  if (vapidReady !== null) return vapidReady;
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) { vapidReady = false; return false; }
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com", pub, priv);
  vapidReady = true;
  return true;
}

/** Pošle push na dané odběry; mrtvé odběry (404/410) smaže. Vrací počet doručených. */
export async function pushToSubs(db: Db, subs: Sub[], payload: PushPayload): Promise<number> {
  if (!subs.length || !vapid()) return 0;
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload),
        { TTL: payload.critical ? 3600 : 86400, urgency: payload.critical ? "high" : "normal" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
      else console.warn("push selhal:", code ?? (e as Error).message);
    }
  }));
  return sent;
}

interface Prefs {
  user_id: string; base_lat: number | null; base_lng: number | null; radius_km: number; case_types: string[];
  quiet_from: number; quiet_to: number; quiet_enabled: boolean; digest_normal: boolean; badges_enabled: boolean;
}

export interface Notif {
  kind: string;
  title: string;
  body?: string;
  url?: string;
  case_id?: string;
  /** kritické projde i nočním klidem */
  critical?: boolean;
  actions?: PushPayload["actions"];
}

/**
 * Uloží oznámení uživatelům a pošle push.
 *  • noční klid: push se neposílá (oznámení v aplikaci zůstane), kritické projde vždy
 *  • digest: běžné případy se jen uloží (digest_pending) a pošlou se později souhrnně
 */
export async function notifyUsers(db: Db, userIds: string[], n: Notif, opts: { push?: boolean; digest?: boolean } = {}): Promise<{ stored: number; pushed: number }> {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return { stored: 0, pushed: 0 };
  const { data: prefsRows } = await db.from("notification_prefs").select("*").in("user_id", ids);
  const prefs = new Map((prefsRows ?? []).map((p: Prefs) => [p.user_id, p]));
  const hour = pragueHour(new Date());
  const pushIds: string[] = [];
  const rows = ids.map((user_id) => {
    const p = prefs.get(user_id);
    const digest = !!opts.digest && !n.critical && (p?.digest_normal ?? true);
    const quiet = !n.critical && (p?.quiet_enabled ?? true) && inQuietHours(hour, p?.quiet_from ?? 22, p?.quiet_to ?? 7);
    const badgeMuted = n.kind === "badge" && p && !p.badges_enabled;
    if (opts.push !== false && !digest && !quiet && !badgeMuted) pushIds.push(user_id);
    return { user_id, kind: n.kind, title: n.title, body: n.body ?? null, url: n.url ?? null, case_id: n.case_id ?? null, digest_pending: digest };
  });
  await db.from("notifications").insert(rows);
  let pushed = 0;
  if (pushIds.length) {
    const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", pushIds);
    pushed = await pushToSubs(db, (subs ?? []) as Sub[], { title: n.title, body: n.body, url: n.url, case_id: n.case_id, critical: n.critical, actions: n.actions, tag: n.case_id ? `case-${n.case_id}` : n.kind });
  }
  return { stored: rows.length, pushed };
}

function availableNow(availability: string, now: Date): boolean {
  const local = new Date(now.getTime() + pragueOffsetMs(now));
  const h = local.getUTCHours(), dow = local.getUTCDay();
  switch (availability) {
    case "anytime": return true;
    case "daytime": return h >= 7 && h < 18;
    case "evenings": return h >= 16 && h < 23;
    case "weekends": return dow === 0 || dow === 6;
    default: return false; // emergency_only – jen kritické (řeší volající)
  }
}

interface CaseRow { id: string; type: string; urgency: string; lat: number; lng: number; public_address: string | null; region: string | null; reporter_id: string | null }

/**
 * Oznámí nový (nebo eskalovaný) případ dobrovolníkům podle okruhu, typu a dostupnosti.
 * radiusFactor > 1 = širší okruh při eskalaci.
 */
export async function notifyNewCase(db: Db, c: CaseRow, opts: { radiusFactor?: number; escalated?: boolean; exclude?: string[] } = {}) {
  const factor = opts.radiusFactor ?? 1;
  const critical = c.urgency === "critical";
  const { data: people } = await db.from("profiles").select("id, role, region, is_verified")
    .or("role.in.(coordinator,admin),and(is_verified.eq.true,role.neq.finder)");
  const ids = (people ?? []).map((p: { id: string }) => p.id).filter((id: string) => id !== c.reporter_id);
  if (!ids.length) return { stored: 0, pushed: 0 };
  const [{ data: prefsRows }, { data: skillRows }] = await Promise.all([
    db.from("notification_prefs").select("*").in("user_id", ids),
    db.from("volunteer_skills").select("user_id, availability, stop_status").in("user_id", ids),
  ]);
  const prefs = new Map((prefsRows ?? []).map((p: Prefs) => [p.user_id, p]));
  const skills = new Map((skillRows ?? []).map((s: { user_id: string; availability: string; stop_status: boolean }) => [s.user_id, s]));
  const now = new Date();
  const targets: { id: string; km: number | null }[] = [];
  for (const p of (people ?? []) as { id: string; role: string; region: string | null }[]) {
    if (p.id === c.reporter_id || opts.exclude?.includes(p.id)) continue;
    const staff = p.role === "coordinator" || p.role === "admin";
    const pr = prefs.get(p.id), sk = skills.get(p.id);
    if (sk?.stop_status && !staff) continue; // stop-stav = nerušit
    if (pr?.case_types?.length && !pr.case_types.includes(c.type) && !critical) continue;
    if (!critical && !staff && sk && !availableNow(sk.availability, now)) continue;
    let km: number | null = null;
    if (pr?.base_lat != null && pr?.base_lng != null) {
      km = distKm(pr.base_lat, pr.base_lng, c.lat, c.lng);
      if (km > pr.radius_km * factor) continue;
    } else if (p.region !== c.region) {
      continue; // bez nastaveného okruhu oznamujeme jen případy ve vlastním regionu
    }
    targets.push({ id: p.id, km });
  }
  if (!targets.length) return { stored: 0, pushed: 0 };
  const label = TYPE_LABEL[c.type] ?? "Holub v nouzi";
  const title = `${opts.escalated ? "Stále čeká: " : critical ? "Kritické: " : ""}${label}`;
  // vzdálenost se liší podle příjemce → posíláme po skupinách se stejným textem
  const groups = new Map<string, string[]>();
  for (const t of targets) {
    const d = t.km == null ? "" : ` · ${t.km < 1 ? "do 1 km" : `${Math.round(t.km)} km`} od vás`;
    const body = `${c.public_address ?? "Poloha na mapě"}${d}`;
    groups.set(body, [...(groups.get(body) ?? []), t.id]);
  }
  let stored = 0, pushed = 0;
  for (const [body, userIds] of groups) {
    const r = await notifyUsers(db, userIds, {
      kind: opts.escalated ? "escalation" : "new_case", title, body, url: `/pripad/${c.id}`, case_id: c.id, critical,
      actions: [{ action: "claim", title: "Jedu pro něj" }],
    }, { digest: !opts.escalated && (c.urgency === "normal" || c.urgency === "watch") });
    stored += r.stored; pushed += r.pushed;
  }
  return { stored, pushed };
}
