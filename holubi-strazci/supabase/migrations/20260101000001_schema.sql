-- Holubí strážci – schéma databáze
-- Výčty jsou záměrně text + CHECK (snadný pozdější přesun na Cloudflare D1 / SQLite).

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;

-- ───────────────────────── Regiony a profily ─────────────────────────
create table public.regions (
  slug text primary key,
  name_cs text not null,
  center_lat double precision not null,
  center_lng double precision not null
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Nový strážce',
  role text not null default 'finder'
    check (role in ('finder','volunteer','caregiver','coordinator','vet','loft_manager','admin')),
  region text references public.regions (slug),
  avatar_url text,
  is_verified boolean not null default false,
  opt_in_leaderboard boolean not null default false,
  zrnka integer not null default 0,
  quiz_passed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.volunteer_skills (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- dovednosti: string_foot, capture, transport_car, baby_feeding, quarantine
  skills text[] not null default '{}',
  -- vybavení: box, net, scissors, gloves, car, carrier, first_aid
  equipment text[] not null default '{}',
  availability text not null default 'evenings'
    check (availability in ('anytime','daytime','evenings','weekends','emergency_only')),
  care_capacity integer not null default 0 check (care_capacity >= 0),
  care_current integer not null default 0 check (care_current >= 0),
  stop_status boolean not null default false,
  stop_note text,
  updated_at timestamptz not null default now()
);

-- ───────────────────────── Případy ─────────────────────────
create table public.cases (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  reporter_contact text,
  reporter_choice text check (reporter_choice in ('wait','box','deliver')),
  type text not null default 'other'
    check (type in ('injured','string_foot','nestling','fledgling','trapped','sick','window_strike','cat_attack','other')),
  urgency text not null default 'normal' check (urgency in ('critical','urgent','normal','watch')),
  status text not null default 'new'
    check (status in ('new','verified','claimed','en_route','secured','handed_over','in_care','in_treatment',
                      'ready_for_release','released','treated_on_site','not_saved','unconfirmed')),
  lat double precision not null,
  lng double precision not null,
  public_lat double precision,
  public_lng double precision,
  address_text text,
  public_address text,
  location_note text,
  description text,
  triage_answers jsonb not null default '{}',
  ring_number text,
  quick_mode boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  assigned_to uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  eta_minutes integer,
  closed_at timestamptz,
  verified_by uuid references public.profiles (id) on delete set null,
  region text references public.regions (slug),
  duplicate_of uuid references public.cases (id) on delete set null,
  escalation_level integer not null default 0,
  escalated_at timestamptz,
  no_reward boolean not null default false,
  tracking_token uuid not null default gen_random_uuid() unique
);
create index cases_status_idx on public.cases (status, created_at desc);
create index cases_region_idx on public.cases (region);
create index cases_assigned_idx on public.cases (assigned_to);
create index cases_geo_idx on public.cases (lat, lng);

create table public.case_photos (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  storage_path text not null,
  thumb_path text,
  kind text not null default 'before' check (kind in ('before','after','release','location')),
  is_public boolean not null default true,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index case_photos_case_idx on public.case_photos (case_id);

create table public.case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  event_type text not null,
  note text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index case_events_case_idx on public.case_events (case_id, created_at);

create table public.case_messages (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index case_messages_case_idx on public.case_messages (case_id, created_at);

-- ───────────────────────── Zařízení, holubníky, nebezpečná místa ─────────────────────────
create table public.facilities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('vet','rescue')),
  lat double precision not null,
  lng double precision not null,
  address text,
  phone text,
  opening_hours text,
  accepts_pigeons boolean not null default true,
  community_rating numeric(2,1),
  rating_count integer not null default 0,
  not_recommended boolean not null default false,
  warning_note text,
  region text references public.regions (slug)
);

create table public.facility_reviews (
  facility_id uuid not null references public.facilities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  note text,
  created_at timestamptz not null default now(),
  primary key (facility_id, user_id)
);

create table public.transports (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid references public.profiles (id) on delete set null,
  to_facility_id uuid references public.facilities (id) on delete set null,
  status text not null default 'requested'
    check (status in ('requested','accepted','handed_over','confirmed','cancelled')),
  note text,
  distance_km numeric(6,1),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index transports_case_idx on public.transports (case_id);

create table public.lofts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lat double precision not null,
  lng double precision not null,
  address text,
  manager_id uuid references public.profiles (id) on delete set null,
  region text references public.regions (slug)
);

create table public.loft_logs (
  id uuid primary key default gen_random_uuid(),
  loft_id uuid not null references public.lofts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  log_type text not null check (log_type in ('feeding','cleaning','egg_swap','count','health')),
  eggs_swapped integer check (eggs_swapped >= 0),
  pigeon_count integer check (pigeon_count >= 0),
  note text,
  created_at timestamptz not null default now()
);
create index loft_logs_loft_idx on public.loft_logs (loft_id, created_at desc);

create table public.loft_shifts (
  id uuid primary key default gen_random_uuid(),
  loft_id uuid not null references public.lofts (id) on delete cascade,
  shift_date date not null,
  shift_type text not null check (shift_type in ('feeding','cleaning')),
  user_id uuid references public.profiles (id) on delete set null,
  unique (loft_id, shift_date, shift_type)
);

create table public.danger_spots (
  id uuid primary key default gen_random_uuid(),
  lat double precision not null,
  lng double precision not null,
  kind text not null check (kind in ('net','spikes','glass','glue','building','other')),
  note text,
  created_by uuid references public.profiles (id) on delete set null,
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- ───────────────────────── Notifikace ─────────────────────────
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  url text,
  case_id uuid references public.cases (id) on delete cascade,
  digest_pending boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.notification_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- výchozí bod pro okruh (např. domov, zaokrouhleno klientem) – nikdy se nezobrazuje ostatním
  base_lat double precision,
  base_lng double precision,
  radius_km integer not null default 5 check (radius_km in (2,5,10,25)),
  case_types text[] not null default '{}',          -- prázdné = všechny typy
  quiet_from smallint not null default 22 check (quiet_from between 0 and 23),
  quiet_to smallint not null default 7 check (quiet_to between 0 and 23),
  quiet_enabled boolean not null default true,
  digest_normal boolean not null default true,       -- běžné případy jen v souhrnu
  badges_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  tracking_case_id uuid references public.cases (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  check (user_id is not null or tracking_case_id is not null)
);

-- ───────────────────────── Zrnka a pírka ─────────────────────────
create table public.kudos (
  id uuid primary key default gen_random_uuid(),
  from_user uuid references public.profiles (id) on delete set null,
  to_user uuid not null references public.profiles (id) on delete cascade,
  case_id uuid references public.cases (id) on delete set null,
  message text check (length(message) <= 500),
  created_at timestamptz not null default now(),
  check (from_user is null or from_user <> to_user)
);
create index kudos_to_idx on public.kudos (to_user, created_at desc);

create table public.badge_definitions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_cs text not null,
  category text not null,
  tier text not null default 'bronze' check (tier in ('bronze','silver','gold','platinum')),
  icon text not null default 'feather',
  description_cs text not null,
  criteria jsonb not null default '{"t":"manual"}',
  xp_reward integer not null default 0,
  is_seasonal boolean not null default false,
  season_start date,
  season_end date,
  sort_order integer not null default 0
);

create table public.user_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge_id uuid not null references public.badge_definitions (id) on delete cascade,
  earned_at timestamptz not null default now(),
  case_id uuid references public.cases (id) on delete set null,
  verified_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles (id) on delete set null,
  unique (user_id, badge_id)
);

create table public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  case_id uuid references public.cases (id) on delete set null,
  event_type text not null,
  points integer not null default 0,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  routine boolean not null default true,       -- rutinní = stačí potvrzení druhou osobou
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  region text references public.regions (slug),
  meta jsonb not null default '{}',
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, event_type, dedupe_key)
);
create index xp_events_user_idx on public.xp_events (user_id, status);
create index xp_events_pending_idx on public.xp_events (status, region) where status = 'pending';

create table public.team_goals (
  id uuid primary key default gen_random_uuid(),
  region text not null references public.regions (slug),
  month date not null,
  target_rescues integer not null,
  current_rescues integer not null default 0,
  reward_text text,
  completed_at timestamptz,
  unique (region, month)
);

create table public.seasonal_quests (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_cs text not null,
  description_cs text,
  starts_on date not null,
  ends_on date not null,
  criteria jsonb not null default '{}',
  badge_id uuid references public.badge_definitions (id) on delete set null
);

create table public.flight_cards (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null unique references public.cases (id) on delete cascade,
  rescuer_id uuid not null references public.profiles (id) on delete cascade,
  pigeon_name text not null,
  photo_path text,
  story text,
  release_lat double precision,
  release_lng double precision,
  released_at timestamptz not null default now()
);

-- ───────────────────────── Interní tabulky (jen service role) ─────────────────────────
create table public.app_config (key text primary key, value text not null);
create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 1,
  primary key (key, window_start)
);
