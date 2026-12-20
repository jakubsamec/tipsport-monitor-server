// escalate-cases: spouští cron (pg_cron každých 5 minut, případně GitHub Actions).
//  1) Eskalace: kritický případ bez převzetí 30 min, ostatní 2 h → koordinátor regionu + širší okruh dobrovolníků.
//  2) Souhrny: běžné případy se neposílají jednotlivě, ale jako jeden push („3 nové případy v okolí").
import { admin, handler, HttpError, isInternal, json, TYPE_LABEL } from "../_shared/util.ts";
import { notifyNewCase, notifyUsers, pushToSubs } from "../_shared/push.ts";
import { ESCALATION_MINUTES, inQuietHours, pragueHour, type Urgency } from "../_shared/rules.ts";

const DIGEST_MIN_AGE_MIN = 30;

Deno.serve(handler(async (req) => {
  if (!isInternal(req)) throw new HttpError(401, "Jen pro interní volání.");
  const db = admin();
  const now = Date.now();

  // ── 1) eskalace ──
  const { data: waiting } = await db.from("cases")
    .select("id, type, urgency, lat, lng, public_address, region, reporter_id, created_at")
    .in("status", ["new", "verified"]).is("assigned_to", null).is("duplicate_of", null).eq("escalation_level", 0)
    .lt("created_at", new Date(now - 30 * 60000).toISOString()).limit(100);
  let escalated = 0;
  for (const c of waiting ?? []) {
    const ageMin = (now - new Date(c.created_at).getTime()) / 60000;
    if (ageMin < ESCALATION_MINUTES[c.urgency as Urgency]) continue;
    const { data: upd } = await db.from("cases").update({ escalation_level: 1, escalated_at: new Date().toISOString() })
      .eq("id", c.id).eq("escalation_level", 0).select("id");
    if (!upd?.length) continue; // souběh – eskaloval někdo jiný
    escalated++;
    await db.from("case_events").insert({ case_id: c.id, event_type: "escalated", note: `Bez převzetí ${Math.round(ageMin)} min – upozorněn koordinátor a širší okruh.` });
    const { data: coords } = await db.from("profiles").select("id, role, region").in("role", ["coordinator", "admin"]);
    const staff = (coords ?? []).filter((p: { role: string; region: string | null }) => p.role === "admin" || p.region === c.region).map((p: { id: string }) => p.id);
    await notifyUsers(db, staff, {
      kind: "escalation", critical: c.urgency === "critical",
      title: `Eskalace: ${TYPE_LABEL[c.type] ?? "Holub v nouzi"} čeká ${Math.round(ageMin)} min`,
      body: `${c.public_address ?? "Bez adresy"} – nikdo případ nepřevzal.`, url: `/pripad/${c.id}`, case_id: c.id,
    });
    // širší okruh: dvojnásobek nastaveného okruhu každého dobrovolníka (koordinátory už jsme upozornili)
    await notifyNewCase(db, c, { radiusFactor: 2, escalated: true, exclude: staff });
  }

  // ── 2) souhrny běžných případů ──
  const { data: pending } = await db.from("notifications").select("id, user_id, created_at").eq("digest_pending", true).limit(2000);
  const byUser = new Map<string, { ids: string[]; oldest: number }>();
  for (const n of pending ?? []) {
    const g = byUser.get(n.user_id) ?? { ids: [], oldest: now };
    g.ids.push(n.id);
    g.oldest = Math.min(g.oldest, new Date(n.created_at).getTime());
    byUser.set(n.user_id, g);
  }
  let digests = 0;
  if (byUser.size) {
    const users = [...byUser.keys()];
    const { data: prefs } = await db.from("notification_prefs").select("user_id, quiet_from, quiet_to, quiet_enabled").in("user_id", users);
    const pm = new Map((prefs ?? []).map((p: { user_id: string }) => [p.user_id, p as { user_id: string; quiet_from: number; quiet_to: number; quiet_enabled: boolean }]));
    const hour = pragueHour(new Date());
    for (const [userId, g] of byUser) {
      const p = pm.get(userId);
      if ((p?.quiet_enabled ?? true) && inQuietHours(hour, p?.quiet_from ?? 22, p?.quiet_to ?? 7)) continue; // v noci počkáme do rána
      if (g.ids.length < 3 && now - g.oldest < DIGEST_MIN_AGE_MIN * 60000) continue; // chvíli sbíráme
      const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
      const n = g.ids.length;
      await pushToSubs(db, subs ?? [], {
        title: n === 1 ? "Nový případ ve vašem okolí" : `${n} ${n < 5 ? "nové případy" : "nových případů"} ve vašem okolí`,
        body: "Nejsou kritické – mrkněte, až budete mít chvilku.", url: "/pripady", tag: "digest",
      });
      await db.from("notifications").update({ digest_pending: false }).in("id", g.ids);
      digests++;
    }
  }

  return json({ ok: true, escalated, digests });
}));
