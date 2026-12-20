// badge-engine: jediné místo, které zapisuje Zrnka (xp_events) a odznaky (user_badges).
//
// Interní akce (volá DB trigger přes pg_net se sdíleným tajemstvím):
//   case_event · transport · kudos · loft_log
// Akce uživatele (Bearer JWT):
//   verify · reject · grant · grant_badge · revoke_badge · quiz · evaluate
//
// Zásady: Zrnka platí až po ověření druhou osobou / koordinátorem, denní strop 100,
// žádné body za duplicity, za odnesení zdravého mláděte ani za neověřené uzavření vlastního případu.
import { admin, type Db, handler, HttpError, isInternal, json, STATUS_LABEL, userFromReq } from "../_shared/util.ts";
import { notifyUsers, pushToSubs } from "../_shared/push.ts";
import {
  type BadgeDef, badgeProgress, capDaily, CARE_DAY_CAP_PER_CASE, distKm, MANUAL_GRANTS, pragueDay, pragueHour,
  transportPoints, XP_RULES,
} from "../_shared/rules.ts";
import { QUIZ, QUIZ_PASS } from "../_shared/quiz.ts";

interface XpRow {
  id: string; user_id: string; case_id: string | null; event_type: string; points: number; status: string;
  routine: boolean; region: string | null; meta: Record<string, unknown>; dedupe_key: string; created_at: string;
}
interface Profile { id: string; display_name: string; role: string; region: string | null; is_verified: boolean; quiz_passed_at: string | null; created_at: string }

const getProfile = async (db: Db, id: string) =>
  (await db.from("profiles").select("id, display_name, role, region, is_verified, quiz_passed_at, created_at").eq("id", id).maybeSingle()).data as Profile | null;

const isStaffFor = (p: Profile | null, region: string | null) =>
  !!p && (p.role === "admin" || (p.role === "coordinator" && (region == null || p.region === region)));
const isHelper = (p: Profile | null) => !!p && (p.role === "admin" || p.role === "coordinator" || (p.is_verified && p.role !== "finder"));

// ───────────────────────── Zápis a ověření Zrnek ─────────────────────────
interface AddXp {
  user_id: string; event_type: string; dedupe: string; case_id?: string | null; region?: string | null;
  meta?: Record<string, unknown>; points?: number; routine?: boolean;
  /** undefined = čeká ve frontě; string = ověřil tento uživatel; null = ověřeno systémem (např. poděkování) */
  verifiedBy?: string | null;
}

async function addXp(db: Db, x: AddXp): Promise<XpRow | null> {
  const rule = XP_RULES[x.event_type];
  if (!rule) return null;
  const { data, error } = await db.from("xp_events").upsert({
    user_id: x.user_id, event_type: x.event_type, dedupe_key: x.dedupe, case_id: x.case_id ?? null, region: x.region ?? null,
    meta: x.meta ?? {}, points: x.points ?? rule.points, routine: x.routine ?? rule.routine, status: "pending",
  }, { onConflict: "user_id,event_type,dedupe_key", ignoreDuplicates: true }).select().maybeSingle();
  if (error) { console.error("addXp", error.message); return null; }
  const row = data as XpRow | null;
  if (!row) return null; // už existuje – nic neudělujeme dvakrát
  if (x.verifiedBy !== undefined) await verifyEvent(db, row, x.verifiedBy);
  return row;
}

async function verifyEvent(db: Db, ev: XpRow, verifier: string | null) {
  const now = new Date();
  // denní strop: součet Zrnek ověřených dnes (pražský den)
  let points = ev.points;
  if (points > 0) {
    const since = new Date(now.getTime() - 26 * 3600e3).toISOString();
    const { data: todays } = await db.from("xp_events").select("points, verified_at").eq("user_id", ev.user_id).eq("status", "verified").gte("verified_at", since);
    const today = pragueDay(now);
    const sum = (todays ?? []).filter((r: { verified_at: string }) => pragueDay(new Date(r.verified_at)) === today)
      .reduce((s: number, r: { points: number }) => s + r.points, 0);
    points = capDaily(points, sum);
  }
  const meta = points !== ev.points ? { ...ev.meta, capped_from: ev.points } : ev.meta;
  const { data: updated } = await db.from("xp_events").update({ status: "verified", verified_by: verifier, verified_at: now.toISOString(), points, meta })
    .eq("id", ev.id).eq("status", "pending").select("id");
  if (!updated?.length) return; // mezitím ověřil někdo jiný

  // odvozená „fakta" pro odznaky (0 Zrnek), ověřená stejnou osobou
  const m = ev.meta ?? {};
  const facts: string[] = [];
  if (ev.event_type === "claim_arrival" && m.fast) facts.push("fast_claim");
  if (ev.event_type === "report_verified" && m.triage_ok) facts.push("triage_correct");
  if (ev.event_type === "care_day" && m.night) facts.push("night_feeding");
  if (ev.event_type === "transport" && m.long) facts.push("long_transport");
  if (ev.event_type === "release") {
    if (m.original_site) facts.push("release_original_site");
    if (m.severe) facts.push("release_after_severe");
    if (m.baby) facts.push("fledgling_raised");
  }
  if (m.photo_doc) facts.push("photo_doc_complete");
  if (facts.length) {
    await db.from("xp_events").upsert(facts.map((f) => ({
      user_id: ev.user_id, event_type: f, dedupe_key: ev.dedupe_key, case_id: ev.case_id, region: ev.region, points: 0,
      routine: true, status: "verified", verified_by: verifier, verified_at: now.toISOString(), created_at: ev.created_at,
    })), { onConflict: "user_id,event_type,dedupe_key", ignoreDuplicates: true });
  }

  await refreshZrnka(db, ev.user_id);
  if (points > 0) {
    await notifyUsers(db, [ev.user_id], {
      kind: "xp", title: `+${points} Zrnek: ${XP_RULES[ev.event_type]?.label ?? ev.event_type}`,
      body: points < ev.points ? "Dnešní strop 100 Zrnek je naplněn – zbytek se nepočítá, ale holub to ocení i tak." : undefined,
      url: "/profil", case_id: ev.case_id ?? undefined,
    }, { push: false });
  }
  if (ev.event_type === "release" || m.rescue) await bumpTeamGoal(db, ev.region, verifier);
  await evaluateBadges(db, ev.user_id, verifier, ev.case_id);
}

async function refreshZrnka(db: Db, userId: string) {
  const { data } = await db.from("xp_events").select("points").eq("user_id", userId).eq("status", "verified");
  const total = (data ?? []).reduce((s: number, r: { points: number }) => s + r.points, 0);
  await db.from("profiles").update({ zrnka: total }).eq("id", userId);
}

// ───────────────────────── Odznaky ─────────────────────────
async function grantBadge(db: Db, userId: string, def: BadgeDef, verifier: string | null, caseId: string | null) {
  const { data } = await db.from("user_badges").upsert({ user_id: userId, badge_id: def.id, verified_by: verifier, case_id: caseId },
    { onConflict: "user_id,badge_id", ignoreDuplicates: true }).select("id").maybeSingle();
  if (!data) return false; // už ho má (nebo mu byl odebrán – znovu se sám neudělí)
  await notifyUsers(db, [userId], { kind: "badge", title: `Nové pírko: ${def.name_cs}`, body: def.description_cs, url: `/profil?odznak=${def.slug}` });
  if (def.xp_reward > 0) {
    await addXp(db, { user_id: userId, event_type: "badge_bonus", dedupe: def.slug, points: def.xp_reward, verifiedBy: verifier, meta: { badge: def.slug } });
  }
  return true;
}

async function evaluateBadges(db: Db, userId: string, verifier: string | null, caseId: string | null): Promise<string[]> {
  const [{ data: defs }, { data: have }, { data: events }, profile, { data: skills }] = await Promise.all([
    db.from("badge_definitions").select("*"),
    db.from("user_badges").select("badge_id").eq("user_id", userId),
    db.from("xp_events").select("event_type, created_at").eq("user_id", userId).eq("status", "verified").limit(5000),
    getProfile(db, userId),
    db.from("volunteer_skills").select("skills, equipment").eq("user_id", userId).maybeSingle(),
  ]);
  if (!profile) return [];
  const owned = new Set((have ?? []).map((h: { badge_id: string }) => h.badge_id));
  const ctx = {
    events: (events ?? []) as { event_type: string; created_at: string }[],
    profileComplete: profile.display_name !== "Nový strážce" && !!profile.region && (skills?.skills?.length ?? 0) > 0 && (skills?.equipment?.length ?? 0) > 0,
    quizPassed: !!profile.quiz_passed_at,
    memberSince: profile.created_at,
  };
  const granted: string[] = [];
  for (const def of (defs ?? []) as BadgeDef[]) {
    if (owned.has(def.id)) continue;
    if (badgeProgress(def, ctx).done && (await grantBadge(db, userId, def, verifier, caseId))) granted.push(def.slug);
  }
  return granted;
}

/** Měsíční týmový cíl regionu + týmové odznaky pro všechny, kdo přispěli. */
async function bumpTeamGoal(db: Db, region: string | null, verifier: string | null) {
  if (!region) return;
  const month = pragueDay(new Date()).slice(0, 7) + "-01";
  let { data: goal } = await db.from("team_goals").select("*").eq("region", region).eq("month", month).maybeSingle();
  if (!goal) {
    goal = (await db.from("team_goals").insert({ region, month, target_rescues: 20, current_rescues: 0 }).select().single()).data;
    if (!goal) return;
  }
  const current = goal.current_rescues + 1;
  const justCompleted = !goal.completed_at && current >= goal.target_rescues;
  await db.from("team_goals").update({ current_rescues: current, ...(justCompleted ? { completed_at: new Date().toISOString() } : {}) }).eq("id", goal.id);

  const { data: defs } = await db.from("badge_definitions").select("*").in("criteria->>t", ["team", "team_total"]);
  const { data: allGoals } = await db.from("team_goals").select("current_rescues").eq("region", region).neq("id", goal.id);
  const regionTotal = current + (allGoals ?? []).reduce((s: number, g: { current_rescues: number }) => s + g.current_rescues, 0);
  const monthStart = new Date(month + "T00:00:00Z").toISOString();
  for (const def of (defs ?? []) as BadgeDef[]) {
    const c = def.criteria as { t: string; target: number };
    const hit = c.t === "team" ? current >= c.target : regionTotal >= c.target;
    if (!hit) continue;
    let q = db.from("xp_events").select("user_id").eq("region", region).eq("status", "verified").gt("points", 0);
    if (c.t === "team") q = q.gte("created_at", monthStart);
    const { data: contributors } = await q.limit(5000);
    for (const uid of new Set((contributors ?? []).map((r: { user_id: string }) => r.user_id))) await grantBadge(db, uid, def, verifier, null);
  }
  if (justCompleted) {
    const { data: members } = await db.from("profiles").select("id").eq("region", region).eq("is_verified", true);
    await notifyUsers(db, (members ?? []).map((m: { id: string }) => m.id), {
      kind: "team_goal", title: "Týmový cíl splněn!", url: "/komunita",
      body: `Váš region má tento měsíc ${current} záchran.${goal.reward_text ? ` Odměna: ${goal.reward_text}` : ""}`,
    });
  }
}

// ───────────────────────── Interní akce (z DB triggerů) ─────────────────────────
async function onCaseEvent(db: Db, eventId: string) {
  const { data: ev } = await db.from("case_events").select("*").eq("id", eventId).maybeSingle();
  if (!ev) return { skipped: "event not found" };
  const { data: c } = await db.from("cases").select("*").eq("id", ev.case_id).maybeSingle();
  if (!c) return { skipped: "case not found" };
  const actor: string | null = ev.actor_id;
  const meta = (ev.meta ?? {}) as Record<string, unknown>;
  const status = ev.event_type.startsWith("status:") ? ev.event_type.slice(7) : null;

  // 1) nálezce dostává aktualizace stavu (účet i sledování bez účtu)
  if (status && status !== "new") {
    const label = STATUS_LABEL[status] ?? status;
    const { data: asg } = c.assigned_to ? await db.from("profiles").select("display_name").eq("id", c.assigned_to).maybeSingle() : { data: null };
    const body = status === "claimed" || status === "en_route"
      ? `${asg?.display_name ?? "Dobrovolník"} jede na místo${c.eta_minutes ? `, dorazí asi za ${c.eta_minutes} min` : ""}.`
      : ev.note ?? undefined;
    const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("tracking_case_id", c.id);
    await pushToSubs(db, subs ?? [], { title: `Váš holub: ${label}`, body, url: `/sledovani/${c.tracking_token}`, tag: `case-${c.id}` });
    if (c.reporter_id && c.reporter_id !== actor) {
      await notifyUsers(db, [c.reporter_id], { kind: "case_update", title: `Váš holub: ${label}`, body, url: `/pripad/${c.id}`, case_id: c.id });
    }
  }
  if (ev.event_type === "transport_requested") {
    // žádost o převoz: dáme vědět řidičům v regionu
    const { data: drivers } = await db.from("volunteer_skills").select("user_id").contains("skills", ["transport_car"]).eq("stop_status", false);
    const { data: local } = await db.from("profiles").select("id").eq("region", c.region).eq("is_verified", true).in("id", (drivers ?? []).map((d: { user_id: string }) => d.user_id));
    await notifyUsers(db, (local ?? []).map((p: { id: string }) => p.id).filter((id: string) => id !== actor), {
      kind: "transport", title: "Hledá se převoz", body: ev.note ?? c.public_address ?? undefined, url: `/pripad/${c.id}`, case_id: c.id,
    });
  }

  // 2) Zrnka – pravidla, kdy se NEuděluje nic
  if (c.duplicate_of || c.no_reward) return { skipped: "no reward (duplicate / decision)" };
  const selfClosed = c.reporter_id && c.reporter_id === c.assigned_to && (!c.verified_by || c.verified_by === c.reporter_id);
  if (selfClosed) return { skipped: "own unverified case" };

  const base = { case_id: c.id as string, region: c.region as string | null, dedupe: c.id as string };
  const created: string[] = [];
  const add = async (x: Omit<AddXp, "case_id" | "region" | "dedupe"> & { dedupe?: string }) => {
    const r = await addXp(db, { ...base, ...x });
    if (r) created.push(x.event_type);
  };
  const minutesToClaim = c.claimed_at ? (new Date(c.claimed_at).getTime() - new Date(c.created_at).getTime()) / 60000 : null;
  const claimMeta = { fast: minutesToClaim != null && minutesToClaim <= 15 };
  const photoKinds = async () => new Set(((await db.from("case_photos").select("kind").eq("case_id", c.id)).data ?? []).map((p: { kind: string }) => p.kind));

  if ((status === "verified" || status === "claimed") && c.reporter_id && actor && c.reporter_id !== actor) {
    // ověřené nahlášení: druhou osobou je ten, kdo případ ověřil / převzal
    await add({ user_id: c.reporter_id, event_type: "report_verified", verifiedBy: actor, meta: { triage_ok: status === "verified" && meta.triage_ok === true } });
  }
  if (status === "secured" && actor) {
    await add({ user_id: actor, event_type: "claim_arrival", meta: claimMeta });
    await add({ user_id: actor, event_type: "secured" });
  }
  if (status === "treated_on_site" && actor) {
    const kinds = await photoKinds();
    const doc = kinds.has("before") && kinds.has("after");
    let main = false;
    if (c.type === "string_foot" && meta.string_treated && doc) {
      // ošetření šňůrkáče vyžaduje fotku před a po; ověřuje koordinátor
      await add({ user_id: actor, event_type: "string_foot_treated", meta: { photo_doc: true, rescue: true } });
      main = true;
    } else if (meta.nest_return) {
      await add({ user_id: actor, event_type: "nest_return", meta: { photo_doc: doc, rescue: true } });
      main = true;
    } else if (meta.left_with_parents) {
      await add({ user_id: actor, event_type: "fledgling_left" });
      main = true;
    }
    await add({ user_id: actor, event_type: "claim_arrival", meta: { ...claimMeta, rescue: !main && !meta.left_with_parents } });
  }
  if (ev.event_type === "string_treated" && actor && c.type === "string_foot") {
    // ošetření během záchrany (holub pak ještě pokračuje do péče); RPC už ověřilo fotky před a po
    await add({ user_id: actor, event_type: "string_foot_treated", meta: { photo_doc: true } });
  }
  if (ev.event_type === "care_day" && actor) {
    const { count } = await db.from("xp_events").select("id", { count: "exact", head: true }).eq("user_id", actor).eq("case_id", c.id).eq("event_type", "care_day");
    if ((count ?? 0) < CARE_DAY_CAP_PER_CASE) {
      const when = new Date(ev.created_at);
      const h = pragueHour(when);
      await add({ user_id: actor, event_type: "care_day", dedupe: `${c.id}:${pragueDay(when)}`, meta: { night: h >= 22 || h < 5 } });
    }
  }
  if (status === "released" && actor) {
    const kinds = await photoKinds();
    const { data: card } = await db.from("flight_cards").select("release_lat, release_lng").eq("case_id", c.id).maybeSingle();
    const rl = Number(meta.release_lat ?? card?.release_lat), rg = Number(meta.release_lng ?? card?.release_lng);
    await add({
      user_id: actor, event_type: "release",
      meta: {
        original_site: Number.isFinite(rl) && Number.isFinite(rg) && distKm(rl, rg, c.lat, c.lng) <= 0.5,
        severe: c.urgency === "critical",
        baby: c.type === "nestling" || c.type === "fledgling",
        photo_doc: kinds.has("before") && (kinds.has("after") || kinds.has("release")),
      },
    });
  }
  return { created };
}

async function onTransport(db: Db, transportId: string) {
  const { data: t } = await db.from("transports").select("*").eq("id", transportId).maybeSingle();
  if (!t || t.status !== "confirmed" || !t.to_user) return { skipped: true };
  const { data: c } = await db.from("cases").select("id, region, duplicate_of, no_reward").eq("id", t.case_id).maybeSingle();
  if (!c || c.duplicate_of || c.no_reward) return { skipped: "no reward" };
  const km = Number(t.distance_km ?? 0);
  const created: string[] = [];
  if (km >= 1) {
    // převoz potvrdil přebírající = ověření druhou osobou
    const r = await addXp(db, {
      user_id: t.from_user, event_type: "transport", dedupe: t.id, case_id: c.id, region: c.region,
      points: transportPoints(km), meta: { km, long: km >= 30 }, verifiedBy: t.to_user,
    });
    if (r) created.push("transport");
  }
  const { data: legs } = await db.from("transports").select("from_user, to_user").eq("case_id", c.id).eq("status", "confirmed");
  const people = new Set((legs ?? []).flatMap((l: { from_user: string; to_user: string | null }) => [l.from_user, l.to_user]).filter(Boolean) as string[]);
  if (people.size >= 3) {
    for (const uid of people) {
      await addXp(db, { user_id: uid, event_type: "relay_3plus", dedupe: c.id, case_id: c.id, region: c.region, verifiedBy: t.to_user === uid ? t.from_user : t.to_user });
    }
    created.push("relay_3plus");
  }
  return { created };
}

async function onKudos(db: Db, kudosId: string) {
  const { data: k } = await db.from("kudos").select("*").eq("id", kudosId).maybeSingle();
  if (!k) return { skipped: true };
  const { data: c } = k.case_id ? await db.from("cases").select("id, region, reporter_id, duplicate_of, no_reward").eq("id", k.case_id).maybeSingle() : { data: null };
  const fromFinder = !!c && (k.from_user === null || k.from_user === c.reporter_id);
  await notifyUsers(db, [k.to_user], {
    kind: "kudos", title: fromFinder ? "Poděkování od nálezce" : "Někdo z hejna vám děkuje", body: k.message ?? undefined,
    url: "/profil", case_id: k.case_id ?? undefined,
  });
  if (c && (c.duplicate_of || c.no_reward)) return { skipped: "no reward" };
  if (fromFinder && c) {
    // strop: jedno poděkování od nálezce na případ; ověřeno „systémem" (nálezce je druhá osoba)
    await addXp(db, { user_id: k.to_user, event_type: "kudos", dedupe: c.id, case_id: c.id, region: c.region, verifiedBy: null });
    return { created: ["kudos"] };
  }
  if (k.from_user && isHelper(await getProfile(db, k.from_user))) {
    await addXp(db, { user_id: k.to_user, event_type: "peer_kudos", dedupe: `${k.from_user}:${k.case_id ?? pragueDay(new Date())}`, case_id: k.case_id, region: c?.region ?? null, verifiedBy: k.from_user });
    return { created: ["peer_kudos"] };
  }
  return { created: [] };
}

async function onLoftLog(db: Db, logId: string) {
  const { data: l } = await db.from("loft_logs").select("*").eq("id", logId).maybeSingle();
  if (!l) return { skipped: true };
  const type = ({ feeding: "loft_feeding", cleaning: "loft_cleaning", egg_swap: "egg_swap", count: "loft_count" } as Record<string, string>)[l.log_type];
  if (!type) return { skipped: "no xp for this log type" };
  const { data: loft } = await db.from("lofts").select("region").eq("id", l.loft_id).maybeSingle();
  const r = await addXp(db, {
    user_id: l.user_id, event_type: type, dedupe: `${l.loft_id}:${pragueDay(new Date(l.created_at))}`, region: loft?.region ?? null,
    meta: { loft_id: l.loft_id, log_id: l.id },
  });
  return { created: r ? [type] : [] };
}

// ───────────────────────── Akce uživatele ─────────────────────────
async function decide(db: Db, me: Profile, xpEventId: string, approve: boolean) {
  const { data } = await db.from("xp_events").select("*").eq("id", xpEventId).maybeSingle();
  const ev = data as XpRow | null;
  if (!ev) throw new HttpError(404, "Položka ve frontě nenalezena.");
  if (ev.status !== "pending") throw new HttpError(409, "Tohle už ověřil někdo jiný.");
  if (ev.user_id === me.id) throw new HttpError(403, "Vlastní Zrnka si ověřit nemůžete – potvrdit je musí někdo druhý.");
  const staff = isStaffFor(me, ev.region);
  if (!staff && !(ev.routine && isHelper(me))) {
    throw new HttpError(403, ev.routine ? "Potvrzovat mohou jen ověření dobrovolníci." : "Tohle ověřuje koordinátor regionu.");
  }
  if (approve) await verifyEvent(db, ev, me.id);
  else await db.from("xp_events").update({ status: "rejected", verified_by: me.id, verified_at: new Date().toISOString() }).eq("id", ev.id).eq("status", "pending");
  return { ok: true };
}

Deno.serve(handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Použijte POST.");
  const b = await req.json().catch(() => ({})) as Record<string, string | number[] | undefined>;
  const db = admin();
  const action = String(b.action ?? "");

  if (["case_event", "transport", "kudos", "loft_log"].includes(action)) {
    if (!isInternal(req)) throw new HttpError(401, "Jen pro interní volání.");
    if (action === "case_event") return json(await onCaseEvent(db, String(b.event_id)));
    if (action === "transport") return json(await onTransport(db, String(b.transport_id)));
    if (action === "kudos") return json(await onKudos(db, String(b.kudos_id)));
    return json(await onLoftLog(db, String(b.log_id)));
  }

  const user = await userFromReq(req, db);
  if (!user) throw new HttpError(401, "Přihlaste se prosím.");
  const me = await getProfile(db, user.id);
  if (!me) throw new HttpError(403, "Profil nenalezen.");

  switch (action) {
    case "verify":
    case "reject":
      return json(await decide(db, me, String(b.xp_event_id), action === "verify"));

    case "grant": { // ruční udělení: mentorství, doprovod nováčka, propojení, osvěta
      const target = await getProfile(db, String(b.user_id));
      if (!target) throw new HttpError(404, "Uživatel nenalezen.");
      if (!isStaffFor(me, target.region)) throw new HttpError(403, "Jen koordinátor regionu nebo admin.");
      if (target.id === me.id) throw new HttpError(403, "Sami sobě Zrnka udělit nemůžete.");
      const type = String(b.event_type);
      if (!(MANUAL_GRANTS as readonly string[]).includes(type)) throw new HttpError(400, "Tento typ nelze udělit ručně.");
      await addXp(db, { user_id: target.id, event_type: type, dedupe: crypto.randomUUID(), region: target.region, meta: { note: b.note ?? null }, verifiedBy: me.id });
      return json({ ok: true });
    }
    case "grant_badge": {
      const target = await getProfile(db, String(b.user_id));
      if (!target) throw new HttpError(404, "Uživatel nenalezen.");
      if (!isStaffFor(me, target.region)) throw new HttpError(403, "Jen koordinátor regionu nebo admin.");
      if (target.id === me.id) throw new HttpError(403, "Sami sobě odznak udělit nemůžete.");
      const { data: def } = await db.from("badge_definitions").select("*").eq("slug", String(b.slug)).maybeSingle();
      if (!def) throw new HttpError(404, "Odznak nenalezen.");
      if ((def.criteria as { t: string }).t !== "manual") throw new HttpError(400, "Tento odznak se získává automaticky za ověřené činy.");
      // dříve odebraný odznak lze ručně vrátit
      await db.from("user_badges").delete().eq("user_id", target.id).eq("badge_id", def.id).not("revoked_at", "is", null);
      const granted = await grantBadge(db, target.id, def as BadgeDef, me.id, null);
      return json({ ok: true, granted });
    }
    case "revoke_badge": {
      const { data: ub } = await db.from("user_badges").select("id, user_id").eq("id", String(b.user_badge_id)).maybeSingle();
      if (!ub) throw new HttpError(404, "Odznak nenalezen.");
      const target = await getProfile(db, ub.user_id);
      if (!isStaffFor(me, target?.region ?? null)) throw new HttpError(403, "Jen koordinátor regionu nebo admin.");
      await db.from("user_badges").update({ revoked_at: new Date().toISOString(), revoked_by: me.id }).eq("id", ub.id);
      return json({ ok: true });
    }
    case "quiz": {
      const answers = Array.isArray(b.answers) ? b.answers : [];
      const correct = QUIZ.reduce((n, q, i) => n + (answers[i] === q.correct ? 1 : 0), 0);
      const passed = correct >= QUIZ_PASS;
      if (passed && !me.quiz_passed_at) {
        await db.from("profiles").update({ quiz_passed_at: new Date().toISOString() }).eq("id", me.id);
        await evaluateBadges(db, me.id, null, null);
      }
      return json({ passed, correct, total: QUIZ.length });
    }
    case "evaluate":
      return json({ granted: await evaluateBadges(db, me.id, null, null) });
    default:
      throw new HttpError(400, "Neznámá akce.");
  }
}));
