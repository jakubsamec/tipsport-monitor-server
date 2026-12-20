// End-to-end test proti běžícímu (lokálnímu) Supabase – prochází celý příběh jednoho holuba:
//   nahlášení kritického případu bez účtu → push dobrovolníkům v okruhu → převzetí → zabezpečení
//   → ošetření šňůrkáče s fotkami → ověření koordinátorem → Zrnka + odznak Rozmotávač
//   → vypuštění s letovou kartou → poděkování od nálezce (+ eskalace, duplicity, RLS, health-stats)
//
// Spuštění:  npm run db:reset && npm run functions:serve &   →   npm run test:e2e
// Volitelně zachytí skutečný Web Push: PUSH_CAPTURE_CERT / PUSH_CAPTURE_KEY (HTTPS server, kterému Edge Runtime důvěřuje).
import { createClient } from "@supabase/supabase-js";
import { createECDH, randomBytes } from "node:crypto";
import { createServer } from "node:https";
import { readFileSync } from "node:fs";

const URL_ = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const ANON = process.env.SUPABASE_ANON_KEY ?? "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const SECRET = process.env.ENGINE_SECRET ?? "local-dev-engine-secret";
const CAPTURE_HOST = process.env.PUSH_CAPTURE_HOST ?? "172.18.0.1";
const CAPTURE_PORT = Number(process.env.PUSH_CAPTURE_PORT ?? 8443);

const MAREK = "00000000-0000-4000-a000-000000000016"; // nováček, zatím žádný šňůrkáč
const JANA = "00000000-0000-4000-a000-000000000002"; // koordinátorka Prahy
const BONUS = 5; // odznak „Připraven k letu" nese bonus 5 Zrnek
const SPOT = { lat: 50.0812, lng: 14.4281 }; // Václavské náměstí

let passed = 0;
const fails = [];
function ok(cond, name, detail = "") {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { fails.push(name); console.log(`  ✗ ${name} ${detail}`); }
}
const step = (s) => console.log(`\n── ${s}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(400); }
}
const client = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
async function login(email) {
  const c = client();
  const { error } = await c.auth.signInWithPassword({ email, password: "holubi123" });
  if (error) throw new Error(`login ${email}: ${error.message}`);
  return c;
}
const svc = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const fn = (name, body, headers = {}) => fetch(`${URL_}/functions/v1/${name}`, {
  method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}`, ...headers }, body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json() }));
const engineAs = async (c, body) => {
  const { data: { session } } = await c.auth.getSession();
  return fn("badge-engine", body, { Authorization: `Bearer ${session.access_token}` });
};
// minimální platný JPEG (1×1 px) – skutečné fotky zmenšuje a rozmazává prohlížeč
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=", "base64");
const photo = () => new Blob([JPEG], { type: "image/jpeg" });
const xpOf = async (type) => (await svc.from("xp_events").select("*").eq("user_id", MAREK).eq("event_type", type).not("dedupe_key", "like", "seed-%")).data ?? [];
const zrnka = async () => (await svc.from("profiles").select("zrnka").eq("id", MAREK).single()).data.zrnka;
const hasBadge = async (slug) => {
  const { data: def } = await svc.from("badge_definitions").select("id").eq("slug", slug).single();
  return ((await svc.from("user_badges").select("id").eq("user_id", MAREK).eq("badge_id", def.id).is("revoked_at", null)).data ?? []).length === 1;
};

// ───────────────────────── zachytávání Web Push ─────────────────────────
const pushes = [];
let server = null;
if (process.env.PUSH_CAPTURE_CERT) {
  server = createServer({ cert: readFileSync(process.env.PUSH_CAPTURE_CERT), key: readFileSync(process.env.PUSH_CAPTURE_KEY) }, (req, res) => {
    let size = 0;
    req.on("data", (d) => (size += d.length));
    req.on("end", () => { pushes.push({ path: req.url, headers: req.headers, size }); res.writeHead(201).end(); });
  });
  await new Promise((r) => server.listen(CAPTURE_PORT, "0.0.0.0", r));
}
function fakeSub(name) {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { endpoint: `https://${CAPTURE_HOST}:${CAPTURE_PORT}/push/${name}`, p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
}

try {
  step("Příprava (úklid po minulém běhu, napojení triggerů na Edge Functions)");
  await svc.from("app_config").upsert([{ key: "functions_url", value: process.env.FUNCTIONS_URL_FROM_DB ?? "http://kong:8000/functions/v1" }, { key: "engine_secret", value: SECRET }]);
  const { data: old } = await svc.from("cases").select("id").like("description", "E2E%");
  if (old?.length) await svc.from("cases").delete().in("id", old.map((c) => c.id));
  await svc.from("xp_events").delete().eq("user_id", MAREK).not("dedupe_key", "like", "seed-%");
  const { data: testBadges } = await svc.from("badge_definitions").select("id").in("slug", ["rozmotavac", "prvni-vyjezd", "volny-let", "vanocni-hlidka", "pripraven-k-letu"]);
  await svc.from("user_badges").delete().eq("user_id", MAREK).in("badge_id", testBadges.map((b) => b.id));
  await svc.from("kudos").delete().eq("to_user", MAREK);
  await svc.from("notifications").delete().in("user_id", [MAREK, JANA]);
  await svc.from("push_subscriptions").delete().like("endpoint", `https://${CAPTURE_HOST}%`);
  await svc.from("rate_limits").delete().neq("key", "");
  await svc.from("profiles").update({ zrnka: 10 }).eq("id", MAREK);
  const month = new Date().toISOString().slice(0, 7) + "-01";
  await svc.from("team_goals").update({ current_rescues: 37, completed_at: null }).eq("region", "praha").eq("month", month);
  const marekSub = fakeSub("marek");
  await svc.from("push_subscriptions").insert({ user_id: MAREK, ...marekSub });
  const z0 = await zrnka();
  ok(z0 === 10, "Marek začíná s 10 Zrnky (Pírko)");

  step("1) Nálezce bez účtu hlásí kritického šňůrkáče");
  const anon = client();
  const rep = await fn("report-case", {
    ...SPOT, address_text: "Václavské náměstí 12, Praha 1", public_address: "Václavské náměstí, Praha 1",
    location_note: "U tramvajové zastávky", description: "E2E šňůrkáč – nit zařezaná do prstů, krvácí",
    triage: { flies: false, string_feet: true, bleeding: true }, reporter_contact: "+420 000 999 888", reporter_choice: "wait",
    quick_mode: false, photos: [{ kind: "before", is_public: true }],
  });
  ok(rep.status === 200, "report-case přijal hlášení bez přihlášení", JSON.stringify(rep.body));
  const { case_id: caseId, tracking_token: token, uploads } = rep.body;
  ok(rep.body.type === "string_foot" && rep.body.urgency === "critical", "automatická triage: šňůrkáč, kritické", `${rep.body.type}/${rep.body.urgency}`);
  ok(!!token && uploads?.length === 1, "vrátil sledovací token a URL pro nahrání fotky");
  const up = await anon.storage.from(uploads[0].bucket).uploadToSignedUrl(uploads[0].path, uploads[0].token, photo(), { contentType: "image/jpeg" });
  await anon.storage.from(uploads[0].bucket).uploadToSignedUrl(uploads[0].thumb_path, uploads[0].thumb_token, photo(), { contentType: "image/jpeg" });
  ok(!up.error, "fotka nahrána přes jednorázové URL", up.error?.message);
  const pubPhoto = await fetch(anon.storage.from("photos-public").getPublicUrl(uploads[0].path).data.publicUrl);
  ok(pubPhoto.status === 200, "veřejná fotka je dostupná");

  step("RLS: veřejnost vidí jen rozostřenou polohu");
  const { data: pubRow } = await anon.from("cases_public").select("*").eq("id", caseId).single();
  const dLat = (pubRow.lat - SPOT.lat) * 111320, dLng = (pubRow.lng - SPOT.lng) * 111320 * Math.cos((SPOT.lat * Math.PI) / 180);
  const blur = Math.hypot(dLat, dLng);
  ok(blur > 60 && blur < 230, `veřejná poloha je posunutá o ~${Math.round(blur)} m`);
  ok(!("reporter_contact" in pubRow) && !("address_text" in pubRow) && !("tracking_token" in pubRow), "veřejný pohled neobsahuje kontakt, adresu ani token");
  ok(pubRow.description === null, "popis vidí jen ověření dobrovolníci");
  const { data: anonDirect } = await anon.from("cases").select("id, lat").eq("id", caseId);
  ok((anonDirect ?? []).length === 0, "anonym nepřečte tabulku cases (přesná poloha)");
  const anonWrite = await anon.from("xp_events").insert({ user_id: MAREK, event_type: "release", points: 999, dedupe_key: "hack" });
  ok(!!anonWrite.error, "anonym nemůže zapsat Zrnka");

  step("2) Notifikace dobrovolníkům v okruhu");
  const notif = await until(async () => (await svc.from("notifications").select("*").eq("user_id", MAREK).eq("case_id", caseId).eq("kind", "new_case")).data?.[0]);
  ok(!!notif, "Marek (1,5 km daleko) má oznámení o novém případu", JSON.stringify(notif));
  ok(notif?.title?.startsWith("Kritické") && notif?.digest_pending === false, "kritický případ jde hned, ne do souhrnu");
  const { data: brno } = await svc.from("notifications").select("id").eq("case_id", caseId).eq("user_id", "00000000-0000-4000-a000-000000000014");
  ok((brno ?? []).length === 0, "dobrovolník z Brna (mimo okruh) oznámení nedostal");
  if (server) {
    const p = await until(() => pushes.find((x) => x.path === "/push/marek"));
    ok(!!p, "Web Push dorazil na endpoint odběru");
    ok(p?.headers["content-encoding"] === "aes128gcm" && /^vapid /.test(p?.headers.authorization ?? ""), "push je šifrovaný (aes128gcm) a podepsaný VAPID");
    ok(p?.headers.urgency === "high", "kritický případ má Urgency: high");
  } else console.log("  · zachytávání pushů vypnuto (PUSH_CAPTURE_CERT není nastaven)");

  step("Nálezce sleduje případ přes token a zapíná si push");
  const finderSub = fakeSub("finder");
  const st = await anon.rpc("subscribe_tracking", { p_token: token, p_endpoint: finderSub.endpoint, p_p256dh: finderSub.p256dh, p_auth: finderSub.auth });
  ok(!st.error, "odběr aktualizací uložen", st.error?.message);
  const t0 = (await anon.rpc("track_case", { p_token: token })).data;
  ok(t0?.status === "new", "sledování ukazuje stav Nové");

  step("3) Převzetí jedním tlačítkem");
  const marek = await login("marek@holubi.test");
  const before = await marek.from("cases").select("lat").eq("id", caseId);
  ok((before.data ?? []).length === 0, "před převzetím Marek přesnou polohu nevidí");
  const claim = await marek.rpc("case_action", { p_case: caseId, p_action: "claim", p_meta: { eta_minutes: 10 } });
  ok(claim.data?.status === "claimed", "„Jedu pro něj“ → Převzato", claim.error?.message);
  const { data: priv } = await marek.from("cases").select("lat, lng, address_text, reporter_contact").eq("id", caseId).single();
  ok(priv?.lat === SPOT.lat && priv?.reporter_contact === "+420 000 999 888", "po převzetí vidí přesnou polohu a kontakt nálezce");
  const eva = await login("eva@holubi.test");
  const claim2 = await eva.rpc("case_action", { p_case: caseId, p_action: "claim" });
  ok(!!claim2.error, "druhé převzetí je odmítnuto", claim2.error?.message);
  const evaPriv = await eva.from("cases").select("lat").eq("id", caseId);
  ok((evaPriv.data ?? []).length === 0, "jiný dobrovolník (nepřiřazený) přesnou polohu nevidí");
  if (server) ok(!!(await until(() => pushes.find((x) => x.path === "/push/finder"))), "nálezce dostal push „Váš holub: Převzato“");
  await marek.from("case_messages").insert({ case_id: caseId, sender_id: MAREK, body: "Jsem na cestě, vydržte." });
  ok(((await marek.from("case_messages").select("id").eq("case_id", caseId)).data ?? []).length === 1, "chat účastníků funguje");
  ok(((await eva.from("case_messages").select("id").eq("case_id", caseId)).data ?? []).length === 0, "chat nevidí nikdo mimo případ");

  step("4) Zabezpečení v krabici");
  await marek.rpc("case_action", { p_case: caseId, p_action: "en_route", p_meta: { eta_minutes: 5 } });
  const sec = await marek.rpc("case_action", { p_case: caseId, p_action: "secured", p_note: "V krabici, klidný." });
  ok(sec.data?.status === "secured", "stav Zabezpečeno v krabici", sec.error?.message);

  step("5) Ošetření šňůrkáče s fotkami před/po");
  const early = await marek.rpc("case_action", { p_case: caseId, p_action: "string_treated" });
  ok(!!early.error, "bez fotky „po“ ošetření zapsat nejde", early.error?.message);
  const path = `${caseId}/${crypto.randomUUID()}.webp`;
  const upA = await marek.storage.from("photos-public").upload(path, photo(), { contentType: "image/jpeg" });
  ok(!upA.error, "účastník nahrál fotku „po“", upA.error?.message);
  const insA = await marek.from("case_photos").insert({ case_id: caseId, storage_path: path, thumb_path: path, kind: "after", is_public: true, uploaded_by: MAREK });
  ok(!insA.error, "fotka zapsána k případu", insA.error?.message);
  const evaUp = await eva.storage.from("photos-public").upload(`${caseId}/x.webp`, photo(), { contentType: "image/jpeg" });
  ok(!!evaUp.error, "cizí dobrovolník k případu fotky nahrát nemůže");
  const treated = await marek.rpc("case_action", { p_case: caseId, p_action: "string_treated", p_note: "Nit odstraněna ze tří prstů." });
  ok(!treated.error, "ošetření šňůrkáče zapsáno", treated.error?.message);

  step("6) Zrnka čekají na ověření – nic se nepřičte samo");
  const pending = await until(async () => { const x = await xpOf("string_foot_treated"); return x.length ? x : null; });
  ok(pending?.[0]?.status === "pending" && pending[0].points === 20 && pending[0].routine === false, "20 Zrnek za šňůrkáče čeká na koordinátora");
  const securedXp = await until(async () => (await xpOf("secured"))[0]);
  const arrivalXp = (await xpOf("claim_arrival"))[0];
  ok(securedXp?.status === "pending" && arrivalXp?.status === "pending", "převzetí+příjezd a zabezpečení čekají na potvrzení");
  ok((await zrnka()) === z0, "Zrnka se bez ověření nezměnila");
  const self = await engineAs(marek, { action: "verify", xp_event_id: pending[0].id });
  ok(self.status === 403, "vlastní Zrnka si ověřit nelze", JSON.stringify(self.body));
  const evaTry = await engineAs(eva, { action: "verify", xp_event_id: pending[0].id });
  ok(evaTry.status === 403, "šňůrkáče nemůže ověřit běžný dobrovolník (jen koordinátor)");
  const evaRoutine = await engineAs(eva, { action: "verify", xp_event_id: securedXp.id });
  ok(evaRoutine.status === 200, "rutinní zabezpečení potvrdí druhá osoba (parťák)", JSON.stringify(evaRoutine.body));
  ok((await zrnka()) === z0 + 10 + BONUS, "+10 Zrnek za zabezpečení (+5 bonus za odznak Připraven k letu)");
  ok(await hasBadge("pripraven-k-letu"), "vyplněný profil → odznak Připraven k letu");
  const direct = await marek.from("xp_events").update({ status: "verified" }).eq("id", pending[0].id).select();
  ok(!!direct.error || (direct.data ?? []).length === 0, "klient nemůže xp_events měnit přímo");
  const directBadge = await marek.from("user_badges").insert({ user_id: MAREK, badge_id: testBadges[0].id });
  ok(!!directBadge.error, "klient si nemůže zapsat odznak");

  step("7) Ověření koordinátorem → Zrnka a odznak Rozmotávač");
  const jana = await login("koordinator.praha@holubi.test");
  const queue = (await jana.from("xp_events").select("id, event_type").eq("status", "pending").eq("user_id", MAREK)).data ?? [];
  ok(queue.some((q) => q.event_type === "string_foot_treated"), "koordinátorka vidí položku ve frontě k ověření");
  const v1 = await engineAs(jana, { action: "verify", xp_event_id: pending[0].id });
  const v2 = await engineAs(jana, { action: "verify", xp_event_id: arrivalXp.id });
  ok(v1.status === 200 && v2.status === 200, "koordinátorka ověřila ošetření i výjezd", JSON.stringify(v1.body));
  ok((await zrnka()) === z0 + BONUS + 10 + 20 + 5, `Zrnka: ${z0} → ${await zrnka()} (+10 +20 +5 a bonus 5)`);
  ok(await hasBadge("rozmotavac"), "odznak Rozmotávač udělen");
  ok(await hasBadge("prvni-vyjezd"), "odznak První výjezd udělen");
  ok(await hasBadge("vanocni-hlidka") === (new Date().getMonth() === 11 && new Date().getDate() >= 20 || (new Date().getMonth() === 0 && new Date().getDate() === 1)), "sezónní Vánoční hlídka jen v sezóně");
  const badgeNotif = (await svc.from("notifications").select("title").eq("user_id", MAREK).eq("kind", "badge")).data ?? [];
  ok(badgeNotif.some((n) => n.title.includes("Rozmotávač")), "oznámení „Nové pírko: Rozmotávač“");
  ok((await xpOf("photo_doc_complete")).length === 1 && (await xpOf("fast_claim")).length === 1, "podklady pro další odznaky (fotodokumentace, rychlé převzetí)");
  const again = await engineAs(jana, { action: "verify", xp_event_id: pending[0].id });
  ok(again.status === 409, "dvojí ověření se nepočítá dvakrát");

  step("8) Péče → vypuštění s letovou kartou");
  await marek.rpc("case_action", { p_case: caseId, p_action: "in_care" });
  await marek.rpc("case_action", { p_case: caseId, p_action: "care_day", p_note: "Koupel nohou, žere sám." });
  await marek.rpc("case_action", { p_case: caseId, p_action: "ready_for_release" });
  const card = await marek.from("flight_cards").insert({ case_id: caseId, rescuer_id: MAREK, pigeon_name: "Niťák", story: "E2E: po týdnu hojení zpátky na Václaváku.", release_lat: SPOT.lat, release_lng: SPOT.lng });
  ok(!card.error, "letová karta vytvořena", card.error?.message);
  const evaCard = await eva.from("flight_cards").insert({ case_id: "00000000-0000-4000-d000-000000000005", rescuer_id: "00000000-0000-4000-a000-000000000012", pigeon_name: "X" });
  ok(!!evaCard.error, "letovou kartu nejde vystavit za někoho jiného");
  const rel = await marek.rpc("case_action", { p_case: caseId, p_action: "released", p_note: "Odletěl k hejnu.", p_meta: { release_lat: SPOT.lat, release_lng: SPOT.lng } });
  ok(rel.data?.status === "released", "stav Vypuštěno", rel.error?.message);
  const relXp = await until(async () => (await xpOf("release"))[0]);
  ok(relXp?.status === "pending" && relXp.points === 25, "25 Zrnek za vypuštění čeká na potvrzení");
  await engineAs(jana, { action: "verify", xp_event_id: relXp.id });
  const careXp = (await xpOf("care_day"))[0];
  if (careXp) await engineAs(jana, { action: "verify", xp_event_id: careXp.id });
  ok((await zrnka()) === z0 + BONUS + 35 + 25 + 5, `Zrnka po vypuštění a dni péče: ${await zrnka()}`);
  ok(await hasBadge("volny-let"), "odznak Volný let udělen");
  ok((await xpOf("release_original_site")).length === 1 && (await xpOf("release_after_severe")).length === 1, "šťastný návrat na původní lokalitu + druhá šance");
  const goal = (await svc.from("team_goals").select("current_rescues").eq("region", "praha").eq("month", month).single()).data;
  ok(goal.current_rescues === 38, `týmový cíl Prahy 37 → ${goal.current_rescues}`);

  step("9) Nálezce vidí šťastný konec a děkuje");
  const t1 = (await anon.rpc("track_case", { p_token: token })).data;
  ok(t1?.status === "released" && t1?.flight_card?.pigeon_name === "Niťák", "sledování ukazuje Vypuštěno a letovou kartu");
  ok(t1?.events?.length >= 6, `časová osa pro nálezce má ${t1?.events?.length} kroků`);
  const k1 = await anon.rpc("kudos_by_token", { p_token: token, p_message: "Děkuju, že jste Niťáka zachránili!" });
  ok(!k1.error, "poděkování odesláno", k1.error?.message);
  const kXp = await until(async () => (await xpOf("kudos"))[0]);
  ok(kXp?.status === "verified" && kXp.points === 3, "+3 Zrnka za poděkování od nálezce");
  const k2 = await anon.rpc("kudos_by_token", { p_token: token, p_message: "ještě jednou" });
  ok(!!k2.error, "strop: jedno poděkování na případ");
  const zEnd = await until(async () => ((await zrnka()) === z0 + BONUS + 68 ? z0 + BONUS + 68 : null), 5000);
  ok(zEnd === z0 + BONUS + 68, `konečný stav: ${await zrnka()} Zrnek (10 + 73) → titul Holoubě`);
  if (server) ok(pushes.filter((x) => x.path === "/push/finder").length >= 5, `nálezce dostal ${pushes.filter((x) => x.path === "/push/finder").length} pushů o změně stavu`);

  step("10) Eskalace nepřevzatého kritického případu");
  const rep2 = await fn("report-case", { lat: 50.0755, lng: 14.4141, public_address: "Náměstí Kinských, Praha 5", description: "E2E eskalace", triage: { trapped: true }, quick_mode: false, photos: [] });
  await svc.from("cases").update({ created_at: new Date(Date.now() - 40 * 60000).toISOString() }).eq("id", rep2.body.case_id);
  const noSecret = await fn("escalate-cases", {});
  ok(noSecret.status === 401, "escalate-cases bez tajemství odmítne");
  const esc = await fn("escalate-cases", {}, { "x-engine-secret": SECRET });
  ok(esc.status === 200 && esc.body.escalated >= 1, `eskalováno případů: ${esc.body.escalated}`, JSON.stringify(esc.body));
  const escNotif = (await svc.from("notifications").select("title").eq("user_id", JANA).eq("case_id", rep2.body.case_id).eq("kind", "escalation")).data ?? [];
  ok(escNotif.length === 1, "koordinátorka regionu dostala eskalaci", escNotif[0]?.title);
  const esc2 = await fn("escalate-cases", {}, { "x-engine-secret": SECRET });
  ok(!(await svc.from("case_events").select("id").eq("case_id", rep2.body.case_id).eq("event_type", "escalated")).data?.[1], "druhý běh cronu neeskaluje znovu", JSON.stringify(esc2.body));

  step("11) Duplicity do 150 m a 2 hodin");
  await svc.from("cases").update({ created_at: new Date().toISOString() }).eq("id", rep2.body.case_id);
  const dups = (await anon.rpc("find_duplicates", { p_lat: 50.0757, p_lng: 14.4143 })).data ?? [];
  ok(dups.some((d) => d.id === rep2.body.case_id), "nálezci se nabídne možný duplicitní případ poblíž");
  const far = (await anon.rpc("find_duplicates", { p_lat: 50.0845, p_lng: 14.4143 })).data ?? [];
  ok(!far.some((d) => d.id === rep2.body.case_id), "kilometr daleko už se nenabízí");
  const tooFar = await fn("report-case", { lat: 50.0782, lng: 14.4141, description: "E2E 300 m vedle", triage: {}, quick_mode: true, merge_into: rep2.body.case_id, photos: [] });
  ok(tooFar.body.merged === false && tooFar.body.case_id !== rep2.body.case_id, "300 m daleko server nesloučí – vznikne nový případ");
  const merged = await fn("report-case", { lat: 50.0757, lng: 14.4143, description: "E2E druhé hlášení", triage: {}, quick_mode: true, merge_into: rep2.body.case_id, photos: [] });
  ok(merged.body.merged === true && merged.body.case_id === rep2.body.case_id, "do 150 m se druhé hlášení sloučí do existujícího případu");

  step("12) Rate limit, health-stats, žebříček");
  let limited = false;
  for (let i = 0; i < 6 && !limited; i++) limited = (await fn("report-case", { lat: 49.2, lng: 16.6, description: "E2E spam", triage: {}, quick_mode: true, photos: [] })).status === 429;
  ok(limited, "šesté anonymní hlášení za hodinu z jedné IP je odmítnuto (429)");
  const hs = await fetch(`${URL_}/functions/v1/health-stats`).then((r) => r.json());
  ok(hs.ok === true && hs.cases_total >= 13 && typeof hs.storage?.percent === "number", `health-stats: ${hs.cases_total} případů, úložiště ${hs.storage?.percent} %`);
  const lb = (await anon.rpc("leaderboard", { p_region: "praha", p_category: "all" })).data ?? [];
  ok(lb.length > 0 && !lb.some((r) => r.user_id === MAREK), "žebříček obsahuje jen ty, kdo se přihlásili (Marek opt-in nemá)");
} catch (e) {
  fails.push(`výjimka: ${e.message}`);
  console.error(e);
} finally {
  server?.close();
}

console.log(`\n${fails.length ? "✗" : "✓"} ${passed} kontrol prošlo, ${fails.length} selhalo`);
if (fails.length) { console.log(fails.map((f) => `  - ${f}`).join("\n")); process.exit(1); }
