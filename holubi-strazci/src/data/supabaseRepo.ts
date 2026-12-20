// Implementace Repository nad Supabase (Postgres + Auth + Storage + Realtime + Edge Functions).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Repository, Unsubscribe } from "./repository";
import type * as T from "./types";

const PUBLIC_BUCKET = "photos-public";
const PRIVATE_BUCKET = "photos-private";

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message);
}

export function createSupabaseRepo(url: string, anonKey: string): Repository {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  const uid = async () => (await sb.auth.getSession()).data.session?.user.id ?? null;
  const requireUid = async () => {
    const id = await uid();
    if (!id) throw new Error("Přihlaste se prosím.");
    return id;
  };
  const pubUrl = (path: string) => sb.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl;

  /** Doplní jména k řádkům podle sloupce s id uživatele. */
  async function withNames<R extends object>(rows: R[], pairs: [idKey: keyof R, nameKey: string][]): Promise<R[]> {
    const ids = [...new Set(rows.flatMap((r) => pairs.map(([k]) => r[k] as string | null)).filter(Boolean))] as string[];
    if (!ids.length) return rows;
    const { data } = await sb.from("profiles").select("id, display_name").in("id", ids);
    const map = new Map((data ?? []).map((p) => [p.id as string, p.display_name as string]));
    return rows.map((r) => {
      const extra: Record<string, unknown> = {};
      for (const [k, nk] of pairs) extra[nk] = r[k] ? map.get(r[k] as string) ?? null : null;
      return { ...r, ...extra } as R;
    });
  }

  async function engine<R = unknown>(body: Record<string, unknown>): Promise<R> {
    const { data, error } = await sb.functions.invoke("badge-engine", { body });
    if (error) {
      // FunctionsHttpError nese odpověď serveru s českou hláškou
      const ctx = (error as { context?: Response }).context;
      let msg = error.message;
      try { const j = await ctx?.json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
      throw new Error(msg);
    }
    return data as R;
  }

  const repo: Repository = {
    // ── přihlášení ──
    async getSession() {
      const { data } = await sb.auth.getSession();
      const u = data.session?.user;
      return u ? { id: u.id, email: u.email ?? null } : null;
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, session) => {
        const u = session?.user;
        cb(u ? { id: u.id, email: u.email ?? null } : null);
      });
      return () => data.subscription.unsubscribe();
    },
    async signInWithGoogle() {
      const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
      fail(error);
    },
    async signInWithPassword(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === "Invalid login credentials" ? "Nesprávný e-mail nebo heslo." : error.message);
    },
    async signUp(email, password, displayName) {
      const { error } = await sb.auth.signUp({ email, password, options: { data: { display_name: displayName }, emailRedirectTo: window.location.origin } });
      fail(error);
    },
    async signOut() {
      await sb.auth.signOut();
    },

    // ── profily ──
    async listRegions() {
      const { data, error } = await sb.from("regions").select("*").order("name_cs");
      fail(error);
      return data as T.Region[];
    },
    async getProfile(id) {
      const { data, error } = await sb.from("profiles").select("*").eq("id", id).maybeSingle();
      fail(error);
      return data as T.Profile | null;
    },
    async updateProfile(patch) {
      const id = await requireUid();
      const { error } = await sb.from("profiles").update(patch).eq("id", id);
      fail(error);
      // doplněný profil může splnit odznak „Připraven k letu"
      engine({ action: "evaluate" }).catch(() => {});
    },
    async getSkills(userId) {
      const { data, error } = await sb.from("volunteer_skills").select("*").eq("user_id", userId).maybeSingle();
      fail(error);
      return data as T.VolunteerSkills | null;
    },
    async saveSkills(skills) {
      const id = await requireUid();
      const { error } = await sb.from("volunteer_skills").upsert({ ...skills, user_id: id, updated_at: new Date().toISOString() });
      fail(error);
      engine({ action: "evaluate" }).catch(() => {});
    },
    async listMembers(opts) {
      let q = sb.from("profiles").select("*").neq("role", "finder").order("zrnka", { ascending: false }).limit(300);
      if (opts?.region) q = q.eq("region", opts.region);
      const { data, error } = await q;
      fail(error);
      const profiles = data as T.Profile[];
      // i čekající na ověření (role finder s vyplněnými dovednostmi) – uvidí je jen koordinátor díky RLS
      const { data: skills } = await sb.from("volunteer_skills").select("*");
      const sm = new Map((skills ?? []).map((s) => [s.user_id, s as T.VolunteerSkills]));
      const known = new Set(profiles.map((p) => p.id));
      const pendingIds = [...sm.keys()].filter((id) => !known.has(id));
      if (pendingIds.length) {
        let pq = sb.from("profiles").select("*").in("id", pendingIds);
        if (opts?.region) pq = pq.eq("region", opts.region);
        const { data: pending } = await pq;
        profiles.push(...((pending ?? []) as T.Profile[]));
      }
      return profiles.map((p) => ({ ...p, skills: sm.get(p.id) ?? null }));
    },
    async setMember(userId, role, verified) {
      const { error } = await sb.rpc("set_member", { p_user: userId, p_role: role, p_verified: verified });
      fail(error);
    },

    // ── případy ──
    async listCases(filter) {
      let q = sb.from("cases_public").select("*").order("created_at", { ascending: false }).limit(filter?.limit ?? 300);
      if (filter?.status?.length) q = q.in("status", filter.status);
      if (filter?.onlyOpen) q = q.not("status", "in", "(released,treated_on_site,not_saved,unconfirmed)");
      if (filter?.onlyUnassigned) q = q.is("assigned_to", null).in("status", ["new", "verified"]);
      if (filter?.types?.length) q = q.in("type", filter.types);
      if (filter?.region) q = q.eq("region", filter.region);
      const { data, error } = await q;
      fail(error);
      return data as T.CasePublic[];
    },
    async listMyCases() {
      const id = await requireUid();
      const { data, error } = await sb.from("cases_public").select("*").or(`assigned_to.eq.${id},is_mine.eq.true`).order("updated_at", { ascending: false }).limit(200);
      fail(error);
      return data as T.CasePublic[];
    },
    async getCase(id) {
      const { data: pub, error } = await sb.from("cases_public").select("*").eq("id", id).maybeSingle();
      fail(error);
      if (!pub) return null;
      let priv: T.CasePrivate | null = null;
      if (await uid()) {
        const { data } = await sb.from("cases")
          .select("id, lat, lng, address_text, location_note, description, reporter_id, reporter_contact, reporter_choice, ring_number, verified_by, no_reward")
          .eq("id", id).maybeSingle();
        priv = (data as T.CasePrivate | null) ?? null;
      }
      return { pub: pub as T.CasePublic, priv };
    },
    async findDuplicates(lat, lng) {
      const { data, error } = await sb.rpc("find_duplicates", { p_lat: lat, p_lng: lng });
      fail(error);
      return ((data ?? []) as (Omit<T.DuplicateCandidate, "thumb_url"> & { thumb_path: string | null })[]).map((d) => ({
        ...d, thumb_url: d.thumb_path ? pubUrl(d.thumb_path) : null,
      }));
    },
    async reportCase(input) {
      const { photos, ...rest } = input;
      const { data, error } = await sb.functions.invoke("report-case", {
        body: { ...rest, photos: photos.map((p) => ({ kind: p.kind, is_public: p.is_public })) },
      });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        let msg: string | null = null;
        try { msg = (await ctx?.json())?.error ?? null; } catch { /* ignore */ }
        // bez odpovědi serveru = výpadek sítě → volající zařadí hlášení do offline fronty
        const e = new Error(msg ?? "Síť není dostupná.") as Error & { offline?: boolean };
        e.offline = !msg;
        throw e;
      }
      const res = data as T.ReportResult & { uploads: { bucket: string; path: string; token: string; thumb_path: string; thumb_token: string }[] };
      await Promise.all(res.uploads.map(async (u, i) => {
        const p = photos[i];
        if (!p) return;
        await sb.storage.from(u.bucket).uploadToSignedUrl(u.path, u.token, p.full, { contentType: p.full.type });
        await sb.storage.from(u.bucket).uploadToSignedUrl(u.thumb_path, u.thumb_token, p.thumb, { contentType: p.thumb.type });
      }));
      return { case_id: res.case_id, tracking_token: res.tracking_token, merged: res.merged, type: res.type, urgency: res.urgency };
    },
    async caseAction(caseId, action, note, meta) {
      const { data, error } = await sb.rpc("case_action", { p_case: caseId, p_action: action, p_note: note ?? null, p_meta: meta ?? {} });
      fail(error);
      return (data as { status: T.CaseStatus }).status;
    },
    async listEvents(caseId) {
      const { data, error } = await sb.from("case_events").select("*").eq("case_id", caseId).order("created_at");
      fail(error);
      return withNames(data as T.CaseEvent[], [["actor_id", "actor_name"]]);
    },
    async listMessages(caseId) {
      const { data, error } = await sb.from("case_messages").select("*").eq("case_id", caseId).order("created_at");
      fail(error);
      return withNames(data as T.CaseMessage[], [["sender_id", "sender_name"]]);
    },
    async sendMessage(caseId, body) {
      const id = await requireUid();
      const { error } = await sb.from("case_messages").insert({ case_id: caseId, sender_id: id, body: body.trim() });
      fail(error);
    },
    async listPhotos(caseId) {
      const { data, error } = await sb.from("case_photos").select("*").eq("case_id", caseId).order("created_at");
      fail(error);
      const rows = data as { id: string; case_id: string; kind: T.PhotoKind; is_public: boolean; storage_path: string; thumb_path: string | null; created_at: string }[];
      return Promise.all(rows.map(async (r) => {
        let url: string, thumb_url: string;
        if (r.is_public) {
          url = pubUrl(r.storage_path);
          thumb_url = r.thumb_path ? pubUrl(r.thumb_path) : url;
        } else {
          const paths = [r.storage_path, r.thumb_path ?? r.storage_path];
          const { data: signed } = await sb.storage.from(PRIVATE_BUCKET).createSignedUrls(paths, 3600);
          url = signed?.[0]?.signedUrl ?? "";
          thumb_url = signed?.[1]?.signedUrl ?? url;
        }
        return { id: r.id, case_id: r.case_id, kind: r.kind, is_public: r.is_public, url, thumb_url, created_at: r.created_at };
      }));
    },
    async addPhoto(caseId, photo) {
      const id = await requireUid();
      const bucket = photo.is_public ? PUBLIC_BUCKET : PRIVATE_BUCKET;
      const name = crypto.randomUUID();
      const storage_path = `${caseId}/${name}.webp`;
      const thumb_path = `${caseId}/${name}_thumb.webp`;
      const up1 = await sb.storage.from(bucket).upload(storage_path, photo.full, { contentType: photo.full.type });
      fail(up1.error);
      const up2 = await sb.storage.from(bucket).upload(thumb_path, photo.thumb, { contentType: photo.thumb.type });
      fail(up2.error);
      const { error } = await sb.from("case_photos").insert({ case_id: caseId, storage_path, thumb_path, kind: photo.kind, is_public: photo.is_public, uploaded_by: id });
      fail(error);
      return { storage_path };
    },
    publicPhotoUrl: pubUrl,
    subscribeCases(cb) {
      const ch = sb.channel("cases", { config: { broadcast: { self: false } } })
        .on("broadcast", { event: "case_changed" }, (msg) => cb(msg.payload as { id: string; status: T.CaseStatus }))
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },
    subscribeCase(caseId, cb) {
      const filter = `case_id=eq.${caseId}`;
      const ch = sb.channel(`case-${caseId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "case_events", filter }, () => cb("event"))
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "case_messages", filter }, () => cb("message"))
        .on("postgres_changes", { event: "*", schema: "public", table: "transports", filter }, () => cb("transport"))
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },

    // ── nálezce bez účtu ──
    async trackCase(token) {
      const { data, error } = await sb.rpc("track_case", { p_token: token });
      fail(error);
      return (data as T.TrackedCase | null) ?? null;
    },
    async kudosByToken(token, message) {
      const { error } = await sb.rpc("kudos_by_token", { p_token: token, p_message: message });
      fail(error);
    },
    async subscribeTracking(token, sub) {
      const { error } = await sb.rpc("subscribe_tracking", { p_token: token, p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth });
      fail(error);
    },

    // ── převozy ──
    async listTransports(caseId) {
      const { data, error } = await sb.from("transports").select("*").eq("case_id", caseId).order("created_at");
      fail(error);
      return withNames(data as T.Transport[], [["from_user", "from_name"], ["to_user", "to_name"]]);
    },
    async listOpenTransports() {
      const { data, error } = await sb.from("transports").select("*").eq("status", "requested").order("created_at", { ascending: false });
      fail(error);
      const rows = await withNames(data as T.Transport[], [["from_user", "from_name"]]);
      const ids = [...new Set(rows.map((r) => r.case_id))];
      const { data: cases } = ids.length ? await sb.from("cases_public").select("*").in("id", ids) : { data: [] };
      const cm = new Map(((cases ?? []) as T.CasePublic[]).map((c) => [c.id, c]));
      return rows.map((r) => ({ ...r, case: cm.get(r.case_id) ?? null }));
    },
    async requestTransport(caseId, note, facilityId) {
      const { error } = await sb.rpc("transport_action", { p_action: "request", p_case: caseId, p_note: note ?? null, p_facility: facilityId ?? null });
      fail(error);
    },
    async transportAction(transportId, action, distanceKm) {
      const { error } = await sb.rpc("transport_action", { p_action: action, p_transport: transportId, p_distance_km: distanceKm ?? null });
      fail(error);
    },

    // ── adresář, holubníky ──
    async listFacilities() {
      const { data, error } = await sb.from("facilities").select("*").order("name");
      fail(error);
      return (data as T.Facility[]).map((f) => ({ ...f, community_rating: f.community_rating == null ? null : Number(f.community_rating) }));
    },
    async rateFacility(facilityId, rating, note) {
      const id = await requireUid();
      const { error } = await sb.from("facility_reviews").upsert({ facility_id: facilityId, user_id: id, rating, note: note ?? null });
      fail(error);
    },
    async listLofts() {
      const { data, error } = await sb.from("lofts").select("*").order("name");
      fail(error);
      return data as T.Loft[];
    },
    async listLoftLogs(loftId, limit = 100) {
      const { data, error } = await sb.from("loft_logs").select("*").eq("loft_id", loftId).order("created_at", { ascending: false }).limit(limit);
      fail(error);
      return withNames(data as T.LoftLog[], [["user_id", "user_name"]]);
    },
    async addLoftLog(log) {
      const id = await requireUid();
      const { error } = await sb.from("loft_logs").insert({ ...log, user_id: id });
      fail(error);
    },
    async listShifts(loftId) {
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await sb.from("loft_shifts").select("*").eq("loft_id", loftId).gte("shift_date", today).order("shift_date").limit(60);
      fail(error);
      return withNames(data as T.LoftShift[], [["user_id", "user_name"]]);
    },
    async setShift(shiftId, take) {
      const id = await requireUid();
      const { error } = await sb.from("loft_shifts").update({ user_id: take ? id : null }).eq("id", shiftId);
      fail(error);
    },
    async addShift(loftId, date, type) {
      const { error } = await sb.from("loft_shifts").insert({ loft_id: loftId, shift_date: date, shift_type: type });
      fail(error);
    },
    async loftStats(loftId) {
      const { data, error } = await sb.rpc("loft_stats", { p_loft: loftId });
      fail(error);
      return data as T.LoftStats;
    },
    async listDangerSpots() {
      const { data, error } = await sb.from("danger_spots").select("*");
      fail(error);
      return data as T.DangerSpot[];
    },
    async addDangerSpot(spot) {
      const id = await requireUid();
      const { error } = await sb.from("danger_spots").insert({ ...spot, created_by: id });
      fail(error);
    },

    // ── Zrnka a pírka ──
    async listBadgeDefs() {
      const { data, error } = await sb.from("badge_definitions").select("*").order("sort_order");
      fail(error);
      return data as T.BadgeDef[];
    },
    async listUserBadges(userId) {
      const { data, error } = await sb.from("user_badges").select("*").eq("user_id", userId).is("revoked_at", null);
      fail(error);
      return data as T.UserBadge[];
    },
    async listMyXpEvents() {
      const id = await requireUid();
      const { data, error } = await sb.from("xp_events").select("*").eq("user_id", id).order("created_at", { ascending: false }).limit(2000);
      fail(error);
      return data as T.XpEvent[];
    },
    async listVerificationQueue() {
      const id = await requireUid();
      const { data, error } = await sb.from("xp_events").select("*").eq("status", "pending").neq("user_id", id).order("created_at").limit(200);
      fail(error);
      return withNames(data as T.XpEvent[], [["user_id", "user_name"]]);
    },
    async verifyXp(xpEventId, approve) {
      await engine({ action: approve ? "verify" : "reject", xp_event_id: xpEventId });
    },
    async grantFact(userId, eventType, note) {
      await engine({ action: "grant", user_id: userId, event_type: eventType, note: note ?? null });
    },
    async grantBadge(userId, badgeSlug) {
      await engine({ action: "grant_badge", user_id: userId, slug: badgeSlug });
    },
    async revokeBadge(userBadgeId) {
      await engine({ action: "revoke_badge", user_badge_id: userBadgeId });
    },
    async submitQuiz(answers) {
      return engine<{ passed: boolean; correct: number; total: number }>({ action: "quiz", answers });
    },
    async listFlightCards(opts) {
      let q = sb.from("flight_cards").select("*").order("released_at", { ascending: false }).limit(opts?.limit ?? 60);
      if (opts?.rescuerId) q = q.eq("rescuer_id", opts.rescuerId);
      const { data, error } = await q;
      fail(error);
      const rows = await withNames(data as T.FlightCard[], [["rescuer_id", "rescuer_name"]]);
      return rows.map((r) => ({ ...r, photo_url: r.photo_path ? pubUrl(r.photo_path) : null }));
    },
    async createFlightCard(card) {
      const id = await requireUid();
      const { error } = await sb.from("flight_cards").upsert({ ...card, rescuer_id: id }, { onConflict: "case_id" });
      fail(error);
    },
    async listKudos(userId) {
      const { data, error } = await sb.from("kudos").select("*").eq("to_user", userId).order("created_at", { ascending: false }).limit(50);
      fail(error);
      return withNames(data as T.Kudos[], [["from_user", "from_name"]]);
    },
    async sendKudos(toUser, caseId, message) {
      const id = await requireUid();
      const { error } = await sb.from("kudos").insert({ from_user: id, to_user: toUser, case_id: caseId, message });
      fail(error);
    },
    async getTeamGoal(region) {
      const month = new Date().toISOString().slice(0, 7) + "-01";
      const { data, error } = await sb.from("team_goals").select("*").eq("region", region).eq("month", month).maybeSingle();
      fail(error);
      return data as T.TeamGoal | null;
    },
    async listQuests() {
      const { data, error } = await sb.from("seasonal_quests").select("*").order("starts_on");
      fail(error);
      return data as T.SeasonalQuest[];
    },
    async leaderboard(region, category) {
      const { data, error } = await sb.rpc("leaderboard", { p_region: region, p_category: category });
      fail(error);
      return data as T.LeaderboardRow[];
    },
    async flockOfWeek() {
      const { data, error } = await sb.rpc("flock_of_week");
      fail(error);
      return (data ?? []) as T.FlockSpot[];
    },
    async publicStats() {
      const { data, error } = await sb.rpc("public_stats");
      fail(error);
      return data as T.PublicStats;
    },

    // ── notifikace ──
    async listNotifications() {
      const { data, error } = await sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(50);
      fail(error);
      return data as T.AppNotification[];
    },
    async markNotificationsRead() {
      const id = await requireUid();
      const { error } = await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", id).is("read_at", null);
      fail(error);
    },
    subscribeNotifications(userId, cb) {
      const ch = sb.channel(`notif-${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, () => cb())
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },
    async getPrefs() {
      const id = await requireUid();
      const { data, error } = await sb.from("notification_prefs").select("*").eq("user_id", id).maybeSingle();
      fail(error);
      return data as T.NotificationPrefs | null;
    },
    async savePrefs(prefs) {
      const id = await requireUid();
      const { error } = await sb.from("notification_prefs").upsert({ ...prefs, user_id: id, updated_at: new Date().toISOString() });
      fail(error);
    },
    async subscribePush(sub) {
      const { error } = await sb.rpc("subscribe_push", { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth });
      fail(error);
    },
    async unsubscribePush(endpoint) {
      const { error } = await sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
      fail(error);
    },
  };

  return repo as Repository;
}

export type { Unsubscribe };
