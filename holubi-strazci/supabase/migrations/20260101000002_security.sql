-- Holubí strážci – pomocné funkce, RLS politiky, veřejné pohledy, storage

-- ───────────────────────── Pomocné funkce ─────────────────────────
create or replace function public.dist_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin')
$$;

-- koordinátor daného regionu nebo admin
create or replace function public.is_coordinator_for(p_region text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid()
      and (role = 'admin' or (role = 'coordinator' and region is not distinct from p_region)))
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('coordinator','admin'))
$$;

-- ověřený člen komunity (dobrovolník, pečovatel, veterinář, správce holubníku, koordinátor, admin)
create or replace function public.is_verified_helper() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and (role in ('coordinator','admin') or (is_verified and role <> 'finder')))
$$;

-- účastník případu = smí vidět přesnou polohu a kontakt nálezce
create or replace function public.is_case_participant(p_case uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from cases c
    where c.id = p_case
      and auth.uid() is not null
      and (c.reporter_id = auth.uid()
        or c.assigned_to = auth.uid()
        or is_coordinator_for(c.region)
        or exists (select 1 from transports t
                   where t.case_id = c.id and t.status in ('accepted','handed_over','confirmed')
                     and (t.from_user = auth.uid() or t.to_user = auth.uid()))))
$$;

-- ───────────────────────── Triggery ─────────────────────────
-- nový uživatel → profil
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, avatar_url)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''),
                   nullif(new.raw_user_meta_data ->> 'full_name', ''),
                   nullif(new.raw_user_meta_data ->> 'name', ''),
                   'Nový strážce'),
          new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- rozostření polohy (~80–200 m náhodným směrem) a přiřazení regionu
create or replace function public.cases_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare ang double precision; d double precision;
begin
  if tg_op = 'INSERT' or new.lat is distinct from old.lat or new.lng is distinct from old.lng then
    ang := random() * 2 * pi();
    d := 80 + random() * 120;
    new.public_lat := round((new.lat + (d * cos(ang)) / 111320.0)::numeric, 5);
    new.public_lng := round((new.lng + (d * sin(ang)) / (111320.0 * cos(radians(new.lat))))::numeric, 5);
    if new.region is null then
      select slug into new.region from regions
      order by dist_m(new.lat, new.lng, center_lat, center_lng) limit 1;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger cases_before_write before insert or update on public.cases
  for each row execute function public.cases_before_write();

-- živé aktualizace: veřejný kanál nese jen id a stav (žádná citlivá data)
create or replace function public.cases_broadcast() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object('id', new.id, 'status', new.status, 'urgency', new.urgency,
                         'assigned', new.assigned_to is not null),
      'case_changed', 'cases', false);
  exception when others then null; -- realtime nesmí shodit zápis
  end;
  return new;
end $$;
create trigger cases_broadcast after insert or update on public.cases
  for each row execute function public.cases_broadcast();

-- zavolání Edge Function přes pg_net (URL a tajemství v app_config; bez nich se nic neděje)
create or replace function public.call_edge(p_function text, p_body jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_secret text;
begin
  select value into v_url from app_config where key = 'functions_url';
  select value into v_secret from app_config where key = 'engine_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(
    url := v_url || '/' || p_function,
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-engine-secret', v_secret),
    timeout_milliseconds := 15000);
exception when others then null;
end $$;
revoke all on function public.call_edge(text, jsonb) from public, anon, authenticated;

create or replace function public.hook_case_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform call_edge('badge-engine', jsonb_build_object('action', 'case_event', 'event_id', new.id));
  return new;
end $$;
create trigger hook_case_event after insert on public.case_events
  for each row execute function public.hook_case_event();

create or replace function public.hook_transport() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    perform call_edge('badge-engine', jsonb_build_object('action', 'transport', 'transport_id', new.id));
  end if;
  return new;
end $$;
create trigger hook_transport after update on public.transports
  for each row execute function public.hook_transport();

create or replace function public.hook_kudos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform call_edge('badge-engine', jsonb_build_object('action', 'kudos', 'kudos_id', new.id));
  return new;
end $$;
create trigger hook_kudos after insert on public.kudos
  for each row execute function public.hook_kudos();

create or replace function public.hook_loft_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform call_edge('badge-engine', jsonb_build_object('action', 'loft_log', 'log_id', new.id));
  return new;
end $$;
create trigger hook_loft_log after insert on public.loft_logs
  for each row execute function public.hook_loft_log();

-- průměrné hodnocení zařízení (hodnotí jen ověření členové – viz RLS)
create or replace function public.facility_rating_refresh() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id uuid := coalesce(new.facility_id, old.facility_id);
begin
  update facilities f set
    community_rating = (select round(avg(rating)::numeric, 1) from facility_reviews where facility_id = v_id),
    rating_count = (select count(*) from facility_reviews where facility_id = v_id)
  where f.id = v_id;
  return null;
end $$;
create trigger facility_rating_refresh after insert or update or delete on public.facility_reviews
  for each row execute function public.facility_rating_refresh();

-- letová karta: veřejná poloha vypuštění se zaokrouhluje (~100 m)
create or replace function public.flight_card_blur() returns trigger
language plpgsql as $$
begin
  new.release_lat := round(new.release_lat::numeric, 3);
  new.release_lng := round(new.release_lng::numeric, 3);
  return new;
end $$;
create trigger flight_card_blur before insert or update on public.flight_cards
  for each row execute function public.flight_card_blur();

-- ───────────────────────── Veřejný pohled na případy ─────────────────────────
-- Pohled běží s právy vlastníka (obchází RLS tabulky cases) a vrací JEN bezpečné sloupce.
-- Přesná poloha, adresa, kontakt, kroužek a sledovací token v něm nejsou.
create view public.cases_public as
  select c.id, c.type, c.urgency, c.status,
         c.public_lat as lat, c.public_lng as lng,
         c.public_address, c.region, c.triage_answers, c.quick_mode,
         c.created_at, c.updated_at, c.claimed_at, c.closed_at,
         c.assigned_to, c.eta_minutes, c.escalation_level,
         (c.reporter_id is not null and c.reporter_id = auth.uid()) as is_mine,
         case when public.is_verified_helper() then c.description end as description,
         case when public.is_verified_helper() then c.reporter_choice end as reporter_choice,
         p.display_name as assignee_name,
         (select ph.thumb_path from public.case_photos ph
           where ph.case_id = c.id and ph.is_public order by ph.created_at limit 1) as thumb_path
  from public.cases c
  left join public.profiles p on p.id = c.assigned_to
  where c.duplicate_of is null;
grant select on public.cases_public to anon, authenticated;

-- ───────────────────────── RLS ─────────────────────────
alter table public.regions enable row level security;
alter table public.profiles enable row level security;
alter table public.volunteer_skills enable row level security;
alter table public.cases enable row level security;
alter table public.case_photos enable row level security;
alter table public.case_events enable row level security;
alter table public.case_messages enable row level security;
alter table public.facilities enable row level security;
alter table public.facility_reviews enable row level security;
alter table public.transports enable row level security;
alter table public.lofts enable row level security;
alter table public.loft_logs enable row level security;
alter table public.loft_shifts enable row level security;
alter table public.danger_spots enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.kudos enable row level security;
alter table public.badge_definitions enable row level security;
alter table public.user_badges enable row level security;
alter table public.xp_events enable row level security;
alter table public.team_goals enable row level security;
alter table public.seasonal_quests enable row level security;
alter table public.flight_cards enable row level security;
alter table public.app_config enable row level security;   -- bez politik = jen service role
alter table public.rate_limits enable row level security;  -- bez politik = jen service role

-- číselníky a veřejný obsah: čtení pro všechny
create policy "regions read" on public.regions for select using (true);
create policy "badge defs read" on public.badge_definitions for select using (true);
create policy "quests read" on public.seasonal_quests for select using (true);
create policy "team goals read" on public.team_goals for select using (true);
create policy "facilities read" on public.facilities for select using (true);
create policy "lofts read" on public.lofts for select using (true);
create policy "flight cards read" on public.flight_cards for select using (true);
create policy "user badges read" on public.user_badges for select using (revoked_at is null or user_id = auth.uid() or public.is_staff());

-- profily: veřejně jen jméno, role, region, titul; žádná adresa v tabulce vůbec není
create policy "profiles read" on public.profiles for select using (true);
create policy "profiles update own" on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
-- klient smí měnit jen neškodné sloupce (roli, ověření ani Zrnka ne)
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, region, avatar_url, opt_in_leaderboard) on public.profiles to authenticated;

create policy "skills read helpers" on public.volunteer_skills for select
  using (user_id = auth.uid() or public.is_verified_helper());
create policy "skills insert own" on public.volunteer_skills for insert with check (user_id = auth.uid());
create policy "skills update own" on public.volunteer_skills for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- případy: přímý přístup (= přesná poloha a kontakt) jen pro účastníky
create policy "cases read participants" on public.cases for select
  using (auth.uid() is not null and (
    reporter_id = auth.uid() or assigned_to = auth.uid() or public.is_coordinator_for(region)
    or exists (select 1 from public.transports t
               where t.case_id = cases.id and t.status in ('accepted','handed_over','confirmed')
                 and (t.from_user = auth.uid() or t.to_user = auth.uid()))));
-- zápis do cases jen přes Edge Function report-case a RPC case_action (security definer)
revoke insert, update, delete on public.cases from anon, authenticated;

create policy "photos read" on public.case_photos for select
  using (is_public or public.is_case_participant(case_id));
create policy "photos insert participants" on public.case_photos for insert
  with check (uploaded_by = auth.uid() and public.is_case_participant(case_id));
create policy "photos update staff" on public.case_photos for update
  using (public.is_staff()) with check (public.is_staff());

create policy "events read" on public.case_events for select
  using (public.is_verified_helper() or public.is_case_participant(case_id));
revoke insert, update, delete on public.case_events from anon, authenticated;

create policy "messages read" on public.case_messages for select
  using (public.is_case_participant(case_id));
create policy "messages send" on public.case_messages for insert
  with check (sender_id = auth.uid() and public.is_case_participant(case_id));

create policy "transports read" on public.transports for select using (public.is_verified_helper());
revoke insert, update, delete on public.transports from anon, authenticated;

create policy "facilities manage staff" on public.facilities for all
  using (public.is_staff()) with check (public.is_staff());
create policy "reviews read" on public.facility_reviews for select using (public.is_verified_helper());
create policy "reviews write" on public.facility_reviews for insert
  with check (user_id = auth.uid() and public.is_verified_helper());
create policy "reviews update" on public.facility_reviews for update
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_verified_helper());

create policy "lofts manage" on public.lofts for all
  using (public.is_staff() or manager_id = auth.uid()) with check (public.is_staff() or manager_id = auth.uid());
create policy "loft logs read" on public.loft_logs for select using (public.is_verified_helper());
create policy "loft logs insert" on public.loft_logs for insert
  with check (user_id = auth.uid() and public.is_verified_helper());
create policy "loft shifts read" on public.loft_shifts for select using (public.is_verified_helper());
create policy "loft shifts insert" on public.loft_shifts for insert
  with check (public.is_verified_helper() and (user_id is null or user_id = auth.uid()));
create policy "loft shifts take" on public.loft_shifts for update
  using (public.is_verified_helper() and (user_id is null or user_id = auth.uid() or public.is_staff()))
  with check (user_id is null or user_id = auth.uid() or public.is_staff());

create policy "danger read" on public.danger_spots for select using (is_verified or created_by = auth.uid() or public.is_verified_helper());
create policy "danger insert" on public.danger_spots for insert
  with check (created_by = auth.uid() and (not is_verified or public.is_staff()));
create policy "danger verify" on public.danger_spots for update using (public.is_staff()) with check (public.is_staff());

create policy "notifications own" on public.notifications for select using (user_id = auth.uid());
create policy "notifications mark read" on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, delete on public.notifications from anon, authenticated;

create policy "prefs own" on public.notification_prefs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "push own" on public.push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid() and tracking_case_id is null);

create policy "kudos read" on public.kudos for select using (true);
create policy "kudos send" on public.kudos for insert
  with check (from_user = auth.uid() and to_user <> auth.uid());

-- Zrnka a odznaky zapisuje VÝHRADNĚ server (service role v Edge Function badge-engine)
create policy "xp read" on public.xp_events for select
  using (user_id = auth.uid() or public.is_staff()
         or (status = 'pending' and routine and public.is_verified_helper()));
revoke insert, update, delete on public.xp_events from anon, authenticated;
revoke insert, update, delete on public.user_badges from anon, authenticated;
revoke insert, update, delete on public.badge_definitions from anon, authenticated;
revoke insert, update, delete on public.team_goals from anon, authenticated;
revoke insert, update, delete on public.seasonal_quests from anon, authenticated;
revoke all on public.app_config from anon, authenticated;
revoke all on public.rate_limits from anon, authenticated;

create policy "flight cards insert" on public.flight_cards for insert
  with check (rescuer_id = auth.uid() and exists (
    select 1 from public.cases c where c.id = case_id and c.assigned_to = auth.uid()));
create policy "flight cards update" on public.flight_cards for update
  using (rescuer_id = auth.uid()) with check (rescuer_id = auth.uid());

-- ───────────────────────── Storage ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos-public', 'photos-public', true, 716800, array['image/webp','image/jpeg']),
       ('photos-private', 'photos-private', false, 716800, array['image/webp','image/jpeg'])
on conflict (id) do nothing;

-- cesta je vždy {case_id}/{soubor}; veřejné fotky jsou už na klientu zbavené EXIF a rozmazané
create policy "public photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos-public' and public.is_case_participant(((storage.foldername(name))[1])::uuid));
create policy "private photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos-private' and public.is_case_participant(((storage.foldername(name))[1])::uuid));
create policy "private photos read" on storage.objects for select to authenticated
  using (bucket_id = 'photos-private' and public.is_case_participant(((storage.foldername(name))[1])::uuid));

-- ───────────────────────── Realtime ─────────────────────────
alter publication supabase_realtime add table public.case_events, public.case_messages,
  public.transports, public.notifications;
