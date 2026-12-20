// report-case: veřejné nahlášení případu (i bez účtu).
// Turnstile + rate limit → triage → zápis případu (service role) → podepsané URL pro nahrání fotek → notifikace.
import { admin, handler, HttpError, json, userFromReq } from "../_shared/util.ts";
import { triage, type TriageAnswers } from "../_shared/rules.ts";
import { notifyNewCase } from "../_shared/push.ts";

const clip = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

async function verifyTurnstile(token: unknown, ip: string): Promise<boolean> {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!secret) return true; // vývoj bez Turnstile
  if (typeof token !== "string" || !token) return false;
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", body: new URLSearchParams({ secret, response: token, remoteip: ip }),
  });
  return !!(await res.json()).success;
}

Deno.serve(handler(async (req) => {
  if (req.method !== "POST") throw new HttpError(405, "Použijte POST.");
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) throw new HttpError(400, "Neplatná data.");
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 47.5 || lat > 51.5 || lng < 11.5 || lng > 19.5) {
    throw new HttpError(400, "Poloha je mimo Česko. Posuňte prosím pin na místo nálezu.");
  }
  const db = admin();
  const user = await userFromReq(req, db);
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";

  // přihlášené uživatele známe; anonymní musí projít Turnstile
  if (!user && !(await verifyTurnstile(b.turnstile_token, ip))) {
    throw new HttpError(403, "Nepodařilo se ověřit, že nejste robot. Zkuste to prosím znovu.");
  }
  const key = user ? `report:u:${user.id}` : `report:ip:${await sha256(ip + (Deno.env.get("ENGINE_SECRET") ?? ""))}`;
  const { data: allowed } = await db.rpc("rate_limit_hit", { p_key: key, p_max: user ? 20 : 5 });
  if (allowed === false) throw new HttpError(429, "Za poslední hodinu přišlo z tohoto zařízení hodně hlášení. Zkuste to prosím později, nebo zavolejte na nouzovou linku.");

  const answers = (b.triage && typeof b.triage === "object" ? b.triage : {}) as TriageAnswers;
  const quick = !!b.quick_mode;
  const t = triage(answers);
  // rychlý režim nemá odpovědi – ať se na něj někdo brzy podívá
  const urgency = quick && Object.keys(answers).length === 0 ? "urgent" : t.urgency;
  const photos = (Array.isArray(b.photos) ? b.photos : []).slice(0, 4) as { kind?: string; is_public?: boolean }[];

  let caseId: string;
  let token: string | null = null;
  let merged = false;

  // sloučení: nálezce potvrdil, že jde o holuba z existujícího hlášení; server ověří přesně 150 m a 2 hodiny
  const mergeOk = typeof b.merge_into === "string" &&
    (await db.rpc("duplicate_check", { p_case: b.merge_into, p_lat: lat, p_lng: lng })).data === true;

  if (mergeOk) {
    caseId = b.merge_into as string;
    merged = true;
    await db.from("case_events").insert({
      case_id: caseId, actor_id: user?.id ?? null, event_type: "duplicate_report",
      note: clip(b.description, 1000) ?? clip(b.location_note, 300) ?? "Další nálezce hlásí téhož holuba.",
    });
  } else {
    const { data: c, error } = await db.from("cases").insert({
      reporter_id: user?.id ?? null,
      reporter_contact: clip(b.reporter_contact, 120),
      reporter_choice: ["wait", "box", "deliver"].includes(b.reporter_choice as string) ? b.reporter_choice : null,
      type: t.type, urgency, lat, lng,
      address_text: clip(b.address_text, 200), public_address: clip(b.public_address, 200),
      location_note: clip(b.location_note, 300), description: clip(b.description, 1000),
      triage_answers: answers, ring_number: clip(b.ring_number, 40), quick_mode: quick,
    }).select("id, tracking_token, type, urgency, lat, lng, public_address, region, reporter_id").single();
    if (error || !c) throw new Error(error?.message ?? "insert failed");
    caseId = c.id;
    token = c.tracking_token;
    await db.from("case_events").insert({ case_id: caseId, actor_id: user?.id ?? null, event_type: "status:new", note: "Případ nahlášen." });
    await notifyNewCase(db, c).catch((e) => console.error("notify", e));
  }

  // fotky: klient je už zmenšil, zbavil EXIF a rozmazal; my jen vydáme jednorázové URL k nahrání
  const uploads = [];
  for (const p of photos) {
    const isPublic = p.is_public !== false;
    const bucket = isPublic ? "photos-public" : "photos-private";
    const name = crypto.randomUUID();
    const path = `${caseId}/${name}.webp`, thumb_path = `${caseId}/${name}_thumb.webp`;
    const [a, th] = await Promise.all([
      db.storage.from(bucket).createSignedUploadUrl(path),
      db.storage.from(bucket).createSignedUploadUrl(thumb_path),
    ]);
    if (a.error || th.error) throw new Error(a.error?.message ?? th.error?.message);
    await db.from("case_photos").insert({
      case_id: caseId, storage_path: path, thumb_path, is_public: isPublic, uploaded_by: user?.id ?? null,
      kind: ["before", "after", "release", "location"].includes(p.kind ?? "") ? p.kind : "before",
    });
    uploads.push({ bucket, path, token: a.data.token, thumb_path, thumb_token: th.data.token });
  }

  return json({ case_id: caseId, tracking_token: token, merged, type: t.type, urgency, uploads });
}));
