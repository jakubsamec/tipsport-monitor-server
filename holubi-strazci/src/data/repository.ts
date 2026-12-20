// Rozhraní datové vrstvy. UI zná JEN toto rozhraní – žádný import Supabase mimo supabaseRepo.ts.
// Přesun backendu na Cloudflare Workers + D1 + R2 = napsat druhou implementaci tohoto rozhraní
// a přepnout ji v src/data/index.ts. Obrazovky se nemění.
import type * as T from "./types";

export type Unsubscribe = () => void;

export interface Repository {
  // ── přihlášení ──
  getSession(): Promise<T.SessionUser | null>;
  onAuthChange(cb: (user: T.SessionUser | null) => void): Unsubscribe;
  signInWithGoogle(): Promise<void>;
  signInWithPassword(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, displayName: string): Promise<void>;
  signOut(): Promise<void>;

  // ── profily a členové ──
  listRegions(): Promise<T.Region[]>;
  getProfile(id: string): Promise<T.Profile | null>;
  updateProfile(patch: Partial<Pick<T.Profile, "display_name" | "region" | "avatar_url" | "opt_in_leaderboard">>): Promise<void>;
  getSkills(userId: string): Promise<T.VolunteerSkills | null>;
  saveSkills(skills: Omit<T.VolunteerSkills, "user_id">): Promise<void>;
  /** Jen pro ověřené členy: přehled dobrovolníků a kapacit. */
  listMembers(opts?: { region?: string | null }): Promise<T.Member[]>;
  /** Koordinátor/admin: ověření člena a změna role. */
  setMember(userId: string, role: T.Role, verified: boolean): Promise<void>;

  // ── případy ──
  listCases(filter?: T.CaseFilter): Promise<T.CasePublic[]>;
  /** Případy, které jsem nahlásil nebo které mám na starosti. */
  listMyCases(): Promise<T.CasePublic[]>;
  getCase(id: string): Promise<T.CaseDetail | null>;
  findDuplicates(lat: number, lng: number): Promise<T.DuplicateCandidate[]>;
  /** Veřejné nahlášení (i bez účtu). Při výpadku sítě vyhodí chybu – volající použije offline frontu. */
  reportCase(input: T.ReportInput): Promise<T.ReportResult>;
  caseAction(caseId: string, action: T.CaseAction, note?: string | null, meta?: Record<string, unknown>): Promise<T.CaseStatus>;
  listEvents(caseId: string): Promise<T.CaseEvent[]>;
  listMessages(caseId: string): Promise<T.CaseMessage[]>;
  sendMessage(caseId: string, body: string): Promise<void>;
  listPhotos(caseId: string): Promise<T.CasePhoto[]>;
  addPhoto(caseId: string, photo: T.ProcessedPhoto): Promise<{ storage_path: string }>;
  /** URL veřejné fotky / náhledu z cesty v úložišti. */
  publicPhotoUrl(path: string): string;
  /** Živé změny seznamu případů (nese jen id a stav). */
  subscribeCases(cb: (change: { id: string; status: T.CaseStatus }) => void): Unsubscribe;
  /** Živé změny v detailu případu (časová osa, chat, převozy). */
  subscribeCase(caseId: string, cb: (what: "event" | "message" | "transport") => void): Unsubscribe;

  // ── nálezce bez účtu ──
  trackCase(token: string): Promise<T.TrackedCase | null>;
  kudosByToken(token: string, message: string): Promise<void>;
  subscribeTracking(token: string, sub: T.PushSub): Promise<void>;

  // ── převozy a štafety ──
  listTransports(caseId: string): Promise<T.Transport[]>;
  /** Otevřené žádosti o převoz (čekají na řidiče). */
  listOpenTransports(): Promise<(T.Transport & { case: T.CasePublic | null })[]>;
  requestTransport(caseId: string, note?: string | null, facilityId?: string | null): Promise<void>;
  transportAction(transportId: string, action: "accept" | "handover" | "confirm" | "cancel", distanceKm?: number | null): Promise<void>;

  // ── adresář, holubníky, nebezpečná místa ──
  listFacilities(): Promise<T.Facility[]>;
  rateFacility(facilityId: string, rating: number, note?: string | null): Promise<void>;
  listLofts(): Promise<T.Loft[]>;
  listLoftLogs(loftId: string, limit?: number): Promise<T.LoftLog[]>;
  addLoftLog(log: { loft_id: string; log_type: T.LoftLogType; eggs_swapped?: number | null; pigeon_count?: number | null; note?: string | null }): Promise<void>;
  listShifts(loftId: string): Promise<T.LoftShift[]>;
  /** Zapsat se na směnu (userId = já) nebo se odepsat (null). */
  setShift(shiftId: string, take: boolean): Promise<void>;
  addShift(loftId: string, date: string, type: "feeding" | "cleaning"): Promise<void>;
  loftStats(loftId: string): Promise<T.LoftStats>;
  listDangerSpots(): Promise<T.DangerSpot[]>;
  addDangerSpot(spot: { lat: number; lng: number; kind: T.DangerKind; note?: string | null }): Promise<void>;

  // ── Zrnka a pírka ──
  listBadgeDefs(): Promise<T.BadgeDef[]>;
  listUserBadges(userId: string): Promise<T.UserBadge[]>;
  /** Moje události Zrnek (všechny stavy) – podklad pro průběh odznaků. */
  listMyXpEvents(): Promise<T.XpEvent[]>;
  /** Fronta „k ověření": koordinátor vidí vše ve svém regionu, dobrovolník rutinní události ostatních. */
  listVerificationQueue(): Promise<T.XpEvent[]>;
  verifyXp(xpEventId: string, approve: boolean): Promise<void>;
  /** Koordinátor: ruční udělení (mentorship, buddy, connector, outreach). */
  grantFact(userId: string, eventType: string, note?: string | null): Promise<void>;
  grantBadge(userId: string, badgeSlug: string): Promise<void>;
  revokeBadge(userBadgeId: string): Promise<void>;
  /** Kvíz první pomoci – vyhodnocuje server. Vrací počet správných odpovědí. */
  submitQuiz(answers: number[]): Promise<{ passed: boolean; correct: number; total: number }>;
  listFlightCards(opts?: { rescuerId?: string; limit?: number }): Promise<T.FlightCard[]>;
  createFlightCard(card: { case_id: string; pigeon_name: string; story?: string | null; photo_path?: string | null; release_lat?: number | null; release_lng?: number | null }): Promise<void>;
  listKudos(userId: string): Promise<T.Kudos[]>;
  sendKudos(toUser: string, caseId: string | null, message: string): Promise<void>;
  getTeamGoal(region: string): Promise<T.TeamGoal | null>;
  listQuests(): Promise<T.SeasonalQuest[]>;
  leaderboard(region: string | null, category: T.LeaderboardCategory): Promise<T.LeaderboardRow[]>;
  flockOfWeek(): Promise<T.FlockSpot[]>;
  publicStats(): Promise<T.PublicStats>;

  // ── notifikace ──
  listNotifications(): Promise<T.AppNotification[]>;
  markNotificationsRead(): Promise<void>;
  subscribeNotifications(userId: string, cb: () => void): Unsubscribe;
  getPrefs(): Promise<T.NotificationPrefs | null>;
  savePrefs(prefs: Omit<T.NotificationPrefs, "user_id">): Promise<void>;
  subscribePush(sub: T.PushSub): Promise<void>;
  unsubscribePush(endpoint: string): Promise<void>;
}
