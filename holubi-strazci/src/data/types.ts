import type { BadgeDef, CaseType, TriageAnswers, Urgency } from "@shared/rules.ts";
export type { BadgeDef, CaseType, TriageAnswers, Urgency };

export type Role = "finder" | "volunteer" | "caregiver" | "coordinator" | "vet" | "loft_manager" | "admin";
export type CaseStatus =
  | "new" | "verified" | "claimed" | "en_route" | "secured" | "handed_over" | "in_care" | "in_treatment"
  | "ready_for_release" | "released" | "treated_on_site" | "not_saved" | "unconfirmed";
export type PhotoKind = "before" | "after" | "release" | "location";
export type ReporterChoice = "wait" | "box" | "deliver";
export type Skill = "string_foot" | "capture" | "transport_car" | "baby_feeding" | "quarantine";
export type Equipment = "box" | "net" | "scissors" | "gloves" | "car" | "carrier" | "first_aid";
export type Availability = "anytime" | "daytime" | "evenings" | "weekends" | "emergency_only";

export interface SessionUser { id: string; email: string | null }

export interface Region { slug: string; name_cs: string; center_lat: number; center_lng: number }

export interface Profile {
  id: string;
  display_name: string;
  role: Role;
  region: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  opt_in_leaderboard: boolean;
  zrnka: number;
  quiz_passed_at: string | null;
  created_at: string;
}

export interface VolunteerSkills {
  user_id: string;
  skills: Skill[];
  equipment: Equipment[];
  availability: Availability;
  care_capacity: number;
  care_current: number;
  stop_status: boolean;
  stop_note: string | null;
}

export interface Member extends Profile { skills: VolunteerSkills | null }

/** Veřejná podoba případu – poloha je rozostřená (~200 m), bez kontaktu a přesné adresy. */
export interface CasePublic {
  id: string;
  type: CaseType;
  urgency: Urgency;
  status: CaseStatus;
  lat: number;
  lng: number;
  public_address: string | null;
  region: string | null;
  triage_answers: TriageAnswers;
  quick_mode: boolean;
  created_at: string;
  updated_at: string;
  claimed_at: string | null;
  closed_at: string | null;
  assigned_to: string | null;
  assignee_name: string | null;
  eta_minutes: number | null;
  escalation_level: number;
  is_mine: boolean;
  /** jen pro ověřené dobrovolníky */
  description: string | null;
  reporter_choice: ReporterChoice | null;
  thumb_path: string | null;
}

/** Citlivá část případu – vidí jen přiřazený dobrovolník, koordinátor regionu, admin a nálezce sám. */
export interface CasePrivate {
  id: string;
  lat: number;
  lng: number;
  address_text: string | null;
  location_note: string | null;
  description: string | null;
  reporter_id: string | null;
  reporter_contact: string | null;
  reporter_choice: ReporterChoice | null;
  ring_number: string | null;
  verified_by: string | null;
  no_reward: boolean;
}

export interface CaseDetail { pub: CasePublic; priv: CasePrivate | null }

export interface CaseEvent {
  id: string;
  case_id: string;
  actor_id: string | null;
  actor_name?: string | null;
  /** "status:<stav>" nebo care_day, transport_requested, transport_accepted, transport_handed_over, transport_confirmed, escalated, duplicate_merged, duplicate_report, no_reward */
  event_type: string;
  note: string | null;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface CaseMessage { id: string; case_id: string; sender_id: string; sender_name?: string | null; body: string; created_at: string }

export interface CasePhoto {
  id: string;
  case_id: string;
  kind: PhotoKind;
  is_public: boolean;
  url: string;
  thumb_url: string;
  created_at: string;
}

export interface ProcessedPhoto { full: Blob; thumb: Blob; kind: PhotoKind; is_public: boolean }

export interface ReportInput {
  lat: number;
  lng: number;
  address_text?: string | null;
  public_address?: string | null;
  location_note?: string | null;
  description?: string | null;
  triage: TriageAnswers;
  ring_number?: string | null;
  reporter_contact?: string | null;
  reporter_choice?: ReporterChoice | null;
  quick_mode: boolean;
  /** nálezce potvrdil, že jde o stejného holuba jako existující případ */
  merge_into?: string | null;
  turnstile_token?: string | null;
  photos: ProcessedPhoto[];
}

export interface ReportResult {
  case_id: string;
  /** null při sloučení s existujícím případem */
  tracking_token: string | null;
  merged: boolean;
  type: CaseType;
  urgency: Urgency;
}

export interface DuplicateCandidate {
  id: string; type: CaseType; urgency: Urgency; status: CaseStatus; created_at: string; distance_m: number; thumb_url: string | null;
}

export interface TrackedCase {
  id: string; type: CaseType; urgency: Urgency; status: CaseStatus; created_at: string;
  eta_minutes: number | null; assignee_id: string | null; assignee_name: string | null; address_text: string | null;
  kudos_sent: boolean;
  flight_card: Omit<FlightCard, "rescuer_id" | "rescuer_name" | "photo_url"> | null;
  events: { event_type: string; created_at: string }[];
}

export type CaseAction =
  | "verify" | "claim" | "unclaim" | "care_day" | "string_treated" | "merge" | "no_reward"
  | "en_route" | "secured" | "handed_over" | "in_care" | "in_treatment" | "ready_for_release"
  | "released" | "treated_on_site" | "not_saved" | "unconfirmed";

export type TransportStatus = "requested" | "accepted" | "handed_over" | "confirmed" | "cancelled";
export interface Transport {
  id: string; case_id: string; from_user: string; from_name?: string | null; to_user: string | null; to_name?: string | null;
  to_facility_id: string | null; status: TransportStatus; note: string | null; distance_km: number | null;
  created_at: string; confirmed_at: string | null;
}

export interface Facility {
  id: string; name: string; kind: "vet" | "rescue"; lat: number; lng: number; address: string | null; phone: string | null;
  opening_hours: string | null; accepts_pigeons: boolean; community_rating: number | null; rating_count: number;
  not_recommended: boolean; warning_note: string | null; region: string | null;
}

export interface Loft { id: string; name: string; lat: number; lng: number; address: string | null; manager_id: string | null; region: string | null }
export type LoftLogType = "feeding" | "cleaning" | "egg_swap" | "count" | "health";
export interface LoftLog {
  id: string; loft_id: string; user_id: string; user_name?: string | null; log_type: LoftLogType;
  eggs_swapped: number | null; pigeon_count: number | null; note: string | null; created_at: string;
}
export interface LoftShift { id: string; loft_id: string; shift_date: string; shift_type: "feeding" | "cleaning"; user_id: string | null; user_name?: string | null }
export interface LoftStats {
  eggs_swapped_total: number; eggs_swapped_year: number; last_count: number | null; feedings_30d: number; cleanings_30d: number;
  counts: { date: string; count: number }[];
}

export type DangerKind = "net" | "spikes" | "glass" | "glue" | "building" | "other";
export interface DangerSpot { id: string; lat: number; lng: number; kind: DangerKind; note: string | null; is_verified: boolean; created_at: string }

export interface AppNotification { id: string; kind: string; title: string; body: string | null; url: string | null; case_id: string | null; read_at: string | null; created_at: string }

export interface NotificationPrefs {
  user_id: string;
  base_lat: number | null;
  base_lng: number | null;
  radius_km: 2 | 5 | 10 | 25;
  case_types: CaseType[];
  quiet_from: number;
  quiet_to: number;
  quiet_enabled: boolean;
  digest_normal: boolean;
  badges_enabled: boolean;
}

export interface PushSub { endpoint: string; p256dh: string; auth: string }

export interface Kudos { id: string; from_user: string | null; from_name?: string | null; to_user: string; case_id: string | null; message: string | null; created_at: string }

export interface UserBadge { id: string; user_id: string; badge_id: string; earned_at: string; case_id: string | null; verified_by: string | null; revoked_at: string | null }

export interface XpEvent {
  id: string; user_id: string; user_name?: string | null; case_id: string | null; event_type: string; points: number;
  status: "pending" | "verified" | "rejected"; routine: boolean; verified_by: string | null; verified_at: string | null;
  region: string | null; meta: Record<string, unknown>; created_at: string;
}

export interface TeamGoal { id: string; region: string; month: string; target_rescues: number; current_rescues: number; reward_text: string | null; completed_at: string | null }
export interface SeasonalQuest { id: string; slug: string; name_cs: string; description_cs: string | null; starts_on: string; ends_on: string; criteria: Record<string, unknown>; badge_id: string | null }

export interface FlightCard {
  id: string; case_id: string; rescuer_id: string; rescuer_name?: string | null; pigeon_name: string;
  photo_path: string | null; photo_url: string | null; story: string | null;
  release_lat: number | null; release_lng: number | null; released_at: string;
}

export interface LeaderboardRow { user_id: string; display_name: string; region: string | null; zrnka_total: number; points: number }
export type LeaderboardCategory = "all" | "string" | "transport" | "care" | "loft";
export interface FlockSpot { category: "mentorship" | "transport" | "string_foot_treated" | "release"; user_id: string; display_name: string; region: string | null; count: number }

export interface PublicStats {
  generated_at: string; cases_total: number; cases_open: number; cases_unassigned: number; released: number; release_rate: number | null;
  volunteers: number; by_type: Record<string, number>; by_status: Record<string, number>;
  by_month: { month: string; cases: number; released: number }[];
  string_hotspots: { lat: number; lng: number; count: number }[];
  trapped_hotspots: { lat: number; lng: number; count: number }[];
  releases: { lat: number; lng: number; name: string; case_id: string; released_at: string }[];
  eggs_swapped: number;
}

export interface CaseFilter { status?: CaseStatus[]; onlyOpen?: boolean; onlyUnassigned?: boolean; types?: CaseType[]; region?: string | null; limit?: number }
