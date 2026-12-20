-- Holubí strážci – RPC (serverová logika volaná klientem), statistiky, cron

-- ───────────────────────── Životní cyklus případu ─────────────────────────
-- Jediná cesta, kterou klient mění stav případu. Hlídá roli i povolené přechody
-- a zapisuje do časové osy (case_events → trigger → badge-engine).
create or replace function public.case_action(
  p_case uuid, p_action text, p_note text default null, p_meta jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c cases%rowtype;
  uid uuid := auth.uid();
  v_helper boolean := is_verified_helper();
  v_coord boolean;
  v_assigned boolean;
  v_new text;
  v_allowed text[];
begin
  if uid is null then raise exception 'Přihlaste se prosím.' using errcode = '28000'; end if;
  select * into c from cases where id = p_case for update;
  if not found then raise exception 'Případ nenalezen.'; end if;
  v_coord := is_coordinator_for(c.region);
  v_assigned := c.assigned_to = uid;

  if p_action = 'verify' then
    if not v_helper then raise exception 'Ověřit případ může jen ověřený dobrovolník.'; end if;
    if c.reporter_id = uid and not v_coord then raise exception 'Vlastní hlášení musí ověřit někdo jiný.'; end if;
    if c.status <> 'new' then raise exception 'Případ už je ověřený.'; end if;
    update cases set status = 'verified', verified_by = uid,
      urgency = coalesce(p_meta ->> 'urgency', urgency), type = coalesce(p_meta ->> 'type', type)
      where id = p_case;
    v_new := 'verified';
    p_meta := p_meta || jsonb_build_object('triage_ok',
      (p_meta ->> 'urgency' is null or p_meta ->> 'urgency' = c.urgency)
      and (p_meta ->> 'type' is null or p_meta ->> 'type' = c.type));

  elsif p_action = 'claim' then
    if not v_helper then raise exception 'Převzít případ může jen ověřený dobrovolník.'; end if;
    if c.assigned_to is not null then raise exception 'Případ už převzal někdo jiný.'; end if;
    if c.status not in ('new','verified') then raise exception 'Případ už nejde převzít.'; end if;
    update cases set status = 'claimed', assigned_to = uid, claimed_at = now(),
      eta_minutes = nullif(p_meta ->> 'eta_minutes', '')::int,
      verified_by = coalesce(verified_by, case when reporter_id is distinct from uid then uid end)
      where id = p_case;
    v_new := 'claimed';
    p_meta := p_meta || jsonb_build_object('minutes_to_claim',
      round(extract(epoch from now() - c.created_at) / 60));

  elsif p_action = 'unclaim' then
    if not (v_assigned or v_coord) then raise exception 'Tohle může jen přiřazený dobrovolník.'; end if;
    if c.status not in ('claimed','en_route') then raise exception 'Případ už nejde vrátit.'; end if;
    update cases set status = 'verified', assigned_to = null, claimed_at = null, eta_minutes = null where id = p_case;
    v_new := 'verified';

  elsif p_action = 'care_day' then
    if not v_assigned then raise exception 'Den péče zapisuje přiřazený pečovatel.'; end if;
    if c.status not in ('in_care','in_treatment') then raise exception 'Případ není v péči.'; end if;
    insert into case_events (case_id, actor_id, event_type, note, meta)
      values (p_case, uid, 'care_day', p_note, p_meta);
    return jsonb_build_object('ok', true, 'status', c.status);

  elsif p_action = 'string_treated' then
    -- ošetření šňůrkáče během záchrany (mimo uzavření „ošetřeno na místě"); vyžaduje fotku před a po
    if not v_assigned then raise exception 'Ošetření zapisuje přiřazený dobrovolník.'; end if;
    if c.type <> 'string_foot' then raise exception 'Tento případ není veden jako šňůrkáč.'; end if;
    if c.status not in ('claimed','en_route','secured','handed_over','in_care','in_treatment') then
      raise exception 'Ošetření teď nejde zapsat (stav: %).', c.status; end if;
    if not exists (select 1 from case_photos where case_id = p_case and kind = 'before')
       or not exists (select 1 from case_photos where case_id = p_case and kind = 'after') then
      raise exception 'K ošetření šňůrkáče přidejte prosím fotku před a po.'; end if;
    insert into case_events (case_id, actor_id, event_type, note, meta)
      values (p_case, uid, 'string_treated', p_note, p_meta);
    return jsonb_build_object('ok', true, 'status', c.status);

  elsif p_action = 'merge' then
    if not v_helper then raise exception 'Sloučit případy může jen ověřený dobrovolník.'; end if;
    if (p_meta ->> 'target') is null or (p_meta ->> 'target')::uuid = p_case then raise exception 'Chybí cílový případ.'; end if;
    update cases set duplicate_of = (p_meta ->> 'target')::uuid, status = 'unconfirmed', closed_at = now() where id = p_case;
    insert into case_events (case_id, actor_id, event_type, note, meta)
      values ((p_meta ->> 'target')::uuid, uid, 'duplicate_merged', 'Sloučeno s dalším hlášením téhož holuba.', jsonb_build_object('from', p_case));
    v_new := 'unconfirmed';

  elsif p_action = 'no_reward' then
    if not v_coord then raise exception 'Jen koordinátor.'; end if;
    update cases set no_reward = true where id = p_case;
    insert into case_events (case_id, actor_id, event_type, note) values (p_case, uid, 'no_reward', p_note);
    return jsonb_build_object('ok', true, 'status', c.status);

  else
    -- stavové přechody přiřazeného dobrovolníka / koordinátora
    v_new := p_action;
    v_allowed := case c.status
      when 'new' then array['unconfirmed','not_saved']
      when 'verified' then array['unconfirmed','not_saved']
      when 'claimed' then array['en_route','secured','treated_on_site','not_saved','unconfirmed']
      when 'en_route' then array['secured','treated_on_site','not_saved','unconfirmed']
      when 'secured' then array['handed_over','in_care','in_treatment','treated_on_site','not_saved']
      when 'handed_over' then array['in_care','in_treatment','not_saved']
      when 'in_care' then array['in_treatment','ready_for_release','not_saved']
      when 'in_treatment' then array['in_care','ready_for_release','not_saved']
      when 'ready_for_release' then array['released','in_care','not_saved']
      else array[]::text[] end;
    if not (v_new = any (v_allowed)) then
      raise exception 'Tento krok teď nejde provést (stav: %).', c.status;
    end if;
    if c.status in ('new','verified') then
      if not v_coord then raise exception 'Nepřevzatý případ může uzavřít jen koordinátor.'; end if;
    elsif not (v_assigned or v_coord) then
      raise exception 'Tohle může jen přiřazený dobrovolník nebo koordinátor.';
    end if;
    update cases set status = v_new,
      eta_minutes = case when v_new = 'en_route' then nullif(p_meta ->> 'eta_minutes', '')::int else eta_minutes end,
      closed_at = case when v_new in ('released','treated_on_site','not_saved','unconfirmed') then now() end
      where id = p_case;
  end if;

  insert into case_events (case_id, actor_id, event_type, note, meta)
    values (p_case, uid, 'status:' || v_new, p_note, coalesce(p_meta, '{}'));
  return jsonb_build_object('ok', true, 'status', v_new);
end $$;
revoke all on function public.case_action(uuid, text, text, jsonb) from public, anon;
grant execute on function public.case_action(uuid, text, text, jsonb) to authenticated;

-- ───────────────────────── Převozy a štafety ─────────────────────────
create or replace function public.transport_action(
  p_action text, p_case uuid default null, p_transport uuid default null,
  p_note text default null, p_distance_km numeric default null, p_facility uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); t transports%rowtype; c cases%rowtype; v_id uuid;
begin
  if uid is null or not is_verified_helper() then raise exception 'Jen pro ověřené dobrovolníky.'; end if;

  if p_action = 'request' then
    select * into c from cases where id = p_case;
    if not found then raise exception 'Případ nenalezen.'; end if;
    if not (c.assigned_to = uid or is_coordinator_for(c.region)) then
      raise exception 'O převoz žádá ten, kdo má holuba u sebe.'; end if;
    insert into transports (case_id, from_user, to_facility_id, note)
      values (p_case, coalesce(c.assigned_to, uid), p_facility, p_note) returning id into v_id;
    insert into case_events (case_id, actor_id, event_type, note, meta)
      values (p_case, uid, 'transport_requested', p_note, jsonb_build_object('transport_id', v_id));
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;

  select * into t from transports where id = p_transport for update;
  if not found then raise exception 'Převoz nenalezen.'; end if;

  if p_action = 'accept' then
    if t.status <> 'requested' then raise exception 'Převoz už si vzal někdo jiný.'; end if;
    if t.from_user = uid then raise exception 'Vlastní žádost nemůžete přijmout.'; end if;
    update transports set to_user = uid, status = 'accepted' where id = t.id;
    insert into case_events (case_id, actor_id, event_type, meta)
      values (t.case_id, uid, 'transport_accepted', jsonb_build_object('transport_id', t.id));
  elsif p_action = 'handover' then
    if t.from_user <> uid then raise exception 'Předávku zapisuje předávající.'; end if;
    if t.status <> 'accepted' then raise exception 'Převoz zatím nikdo nepřijal.'; end if;
    update transports set status = 'handed_over', distance_km = coalesce(p_distance_km, distance_km) where id = t.id;
    insert into case_events (case_id, actor_id, event_type, meta)
      values (t.case_id, uid, 'transport_handed_over', jsonb_build_object('transport_id', t.id));
  elsif p_action = 'confirm' then
    if t.to_user is distinct from uid then raise exception 'Předávku potvrzuje přebírající.'; end if;
    if t.status <> 'handed_over' then raise exception 'Předávka ještě nebyla zapsána.'; end if;
    update transports set status = 'confirmed', confirmed_at = now(),
      distance_km = coalesce(p_distance_km, distance_km) where id = t.id;
    update cases set assigned_to = uid,
      status = case when status = 'secured' then 'handed_over' else status end where id = t.case_id;
    insert into case_events (case_id, actor_id, event_type, meta)
      values (t.case_id, uid, 'transport_confirmed', jsonb_build_object('transport_id', t.id));
  elsif p_action = 'cancel' then
    if t.from_user <> uid and t.to_user is distinct from uid then raise exception 'Zrušit může jen účastník převozu.'; end if;
    if t.status = 'confirmed' then raise exception 'Potvrzený převoz už nejde zrušit.'; end if;
    update transports set status = 'cancelled' where id = t.id;
  else
    raise exception 'Neznámá akce.';
  end if;
  return jsonb_build_object('ok', true, 'id', t.id);
end $$;
revoke all on function public.transport_action(text, uuid, uuid, text, numeric, uuid) from public, anon;
grant execute on function public.transport_action(text, uuid, uuid, text, numeric, uuid) to authenticated;

-- ───────────────────────── Nálezce bez účtu: sledování přes token ─────────────────────────
create or replace function public.track_case(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'type', c.type, 'urgency', c.urgency, 'status', c.status,
    'created_at', c.created_at, 'eta_minutes', c.eta_minutes,
    'assignee_id', c.assigned_to, 'assignee_name', p.display_name,
    'address_text', c.address_text,
    'kudos_sent', exists (select 1 from kudos k where k.case_id = c.id and k.from_user is null),
    'flight_card', (select to_jsonb(f) - 'rescuer_id' from flight_cards f where f.case_id = c.id),
    'events', coalesce((select jsonb_agg(jsonb_build_object('event_type', e.event_type, 'created_at', e.created_at) order by e.created_at)
                        from case_events e where e.case_id = c.id and e.event_type like 'status:%'), '[]'::jsonb))
  from cases c left join profiles p on p.id = c.assigned_to
  where c.tracking_token = p_token
$$;
grant execute on function public.track_case(uuid) to anon, authenticated;

create or replace function public.kudos_by_token(p_token uuid, p_message text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c cases%rowtype;
begin
  select * into c from cases where tracking_token = p_token;
  if not found then raise exception 'Hlášení nenalezeno.'; end if;
  if c.assigned_to is null then raise exception 'Případ zatím nikdo nepřevzal.'; end if;
  if exists (select 1 from kudos where case_id = c.id and from_user is null) then
    raise exception 'Poděkování už jste poslali. Děkujeme!'; end if;
  insert into kudos (from_user, to_user, case_id, message)
    values (null, c.assigned_to, c.id, left(p_message, 500));
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.kudos_by_token(uuid, text) to anon, authenticated;

create or replace function public.subscribe_tracking(p_token uuid, p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
declare v_case uuid;
begin
  select id into v_case from cases where tracking_token = p_token;
  if v_case is null then raise exception 'Hlášení nenalezeno.'; end if;
  insert into push_subscriptions (tracking_case_id, endpoint, p256dh, auth)
    values (v_case, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set tracking_case_id = excluded.tracking_case_id,
    p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
grant execute on function public.subscribe_tracking(uuid, text, text, text) to anon, authenticated;

-- přihlášení k push pro přihlášeného uživatele (endpoint mohl dřív patřit sledování)
create or replace function public.subscribe_push(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Přihlaste se prosím.'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth)
    values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, tracking_case_id = null,
    p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
grant execute on function public.subscribe_push(text, text, text) to authenticated;

-- ───────────────────────── Duplicity ─────────────────────────
-- Veřejná funkce pracuje JEN s rozostřenou polohou (jinak by šla přesná poloha zjistit postupným dotazováním).
-- Proto hledá v širším okruhu (150 m + rozostření) a nálezce kandidáta potvrdí podle fotky.
-- Přesnou kontrolu „do 150 m a 2 hodin" dělá až server při sloučení (duplicate_check, jen service role).
create or replace function public.find_duplicates(p_lat double precision, p_lng double precision)
returns table (id uuid, type text, urgency text, status text, created_at timestamptz, distance_m integer, thumb_path text)
language sql stable security definer set search_path = public as $$
  select c.id, c.type, c.urgency, c.status, c.created_at,
         (round(dist_m(p_lat, p_lng, c.public_lat, c.public_lng) / 100) * 100)::int,
         (select ph.thumb_path from case_photos ph where ph.case_id = c.id and ph.is_public order by ph.created_at limit 1)
  from cases c
  where c.duplicate_of is null
    and c.created_at > now() - interval '2 hours'
    and c.status not in ('released','treated_on_site','not_saved','unconfirmed')
    and c.public_lat between p_lat - 0.004 and p_lat + 0.004
    and c.public_lng between p_lng - 0.006 and p_lng + 0.006
    and dist_m(p_lat, p_lng, c.public_lat, c.public_lng) <= 350
  order by c.created_at desc limit 5
$$;
grant execute on function public.find_duplicates(double precision, double precision) to anon, authenticated;

create or replace function public.duplicate_check(p_case uuid, p_lat double precision, p_lng double precision)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from cases c
    where c.id = p_case and c.duplicate_of is null
      and c.created_at > now() - interval '2 hours'
      and c.status not in ('released','treated_on_site','not_saved','unconfirmed')
      and dist_m(p_lat, p_lng, c.lat, c.lng) <= 150)
$$;
revoke all on function public.duplicate_check(uuid, double precision, double precision) from public, anon, authenticated;

-- ───────────────────────── Správa členů (koordinátor / admin) ─────────────────────────
create or replace function public.set_member(p_user uuid, p_role text, p_verified boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_region text; v_old text;
begin
  select region, role into v_region, v_old from profiles where id = p_user;
  if not found then raise exception 'Uživatel nenalezen.'; end if;
  if is_admin() then
    null;
  elsif is_coordinator_for(v_region) and v_region is not null then
    if p_role in ('coordinator','admin') or v_old in ('coordinator','admin') then
      raise exception 'Koordinátory a adminy spravuje jen admin.'; end if;
  else
    raise exception 'Jen koordinátor regionu nebo admin.';
  end if;
  update profiles set role = p_role, is_verified = p_verified where id = p_user;
end $$;
revoke all on function public.set_member(uuid, text, boolean) from public, anon;
grant execute on function public.set_member(uuid, text, boolean) to authenticated;

-- ───────────────────────── Statistiky (veřejné, jen agregace a rozostřené body) ─────────────────────────
create or replace function public.public_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  with base as (select * from cases where duplicate_of is null),
  closed as (select * from base where status in ('released','treated_on_site','not_saved'))
  select jsonb_build_object(
    'generated_at', now(),
    'cases_total', (select count(*) from base),
    'cases_open', (select count(*) from base where status not in ('released','treated_on_site','not_saved','unconfirmed')),
    'cases_unassigned', (select count(*) from base where status in ('new','verified')),
    'released', (select count(*) from base where status in ('released','treated_on_site')),
    'release_rate', (select case when count(*) = 0 then null
        else round(100.0 * count(*) filter (where status in ('released','treated_on_site')) / count(*)) end from closed),
    'volunteers', (select count(*) from profiles where is_verified and role <> 'finder'),
    'by_type', coalesce((select jsonb_object_agg(type, n) from (select type, count(*) n from base group by type) t), '{}'::jsonb),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from base group by status) t), '{}'::jsonb),
    'by_month', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'cases', n, 'released', r) order by m)
        from (select to_char(date_trunc('month', created_at), 'YYYY-MM') m, count(*) n,
                     count(*) filter (where status in ('released','treated_on_site')) r
              from base where created_at > now() - interval '12 months' group by 1) t), '[]'::jsonb),
    -- hotspoty: mřížka ~500 m, aby nešla dohledat konkrétní adresa
    'string_hotspots', coalesce((select jsonb_agg(jsonb_build_object('lat', glat, 'lng', glng, 'count', n))
        from (select round(lat::numeric * 200) / 200 glat, round(lng::numeric * 133) / 133 glng, count(*) n
              from base where type = 'string_foot' group by 1, 2 order by n desc limit 50) t), '[]'::jsonb),
    'trapped_hotspots', coalesce((select jsonb_agg(jsonb_build_object('lat', glat, 'lng', glng, 'count', n))
        from (select round(lat::numeric * 200) / 200 glat, round(lng::numeric * 133) / 133 glng, count(*) n
              from base where type = 'trapped' group by 1, 2 order by n desc limit 50) t), '[]'::jsonb),
    'releases', coalesce((select jsonb_agg(jsonb_build_object('lat', release_lat, 'lng', release_lng,
          'name', pigeon_name, 'case_id', case_id, 'released_at', released_at))
        from (select * from flight_cards where release_lat is not null order by released_at desc limit 200) f), '[]'::jsonb),
    'eggs_swapped', (select coalesce(sum(eggs_swapped), 0) from loft_logs)
  )
$$;
grant execute on function public.public_stats() to anon, authenticated;

-- statistiky holubníku pro město
create or replace function public.loft_stats(p_loft uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'eggs_swapped_total', (select coalesce(sum(eggs_swapped), 0) from loft_logs where loft_id = p_loft),
    'eggs_swapped_year', (select coalesce(sum(eggs_swapped), 0) from loft_logs
                          where loft_id = p_loft and created_at >= date_trunc('year', now())),
    'last_count', (select pigeon_count from loft_logs where loft_id = p_loft and log_type = 'count'
                   order by created_at desc limit 1),
    'feedings_30d', (select count(*) from loft_logs where loft_id = p_loft and log_type = 'feeding' and created_at > now() - interval '30 days'),
    'cleanings_30d', (select count(*) from loft_logs where loft_id = p_loft and log_type = 'cleaning' and created_at > now() - interval '30 days'),
    'counts', coalesce((select jsonb_agg(jsonb_build_object('date', created_at::date, 'count', pigeon_count) order by created_at)
                        from loft_logs where loft_id = p_loft and log_type = 'count' and pigeon_count is not null), '[]'::jsonb))
$$;
grant execute on function public.loft_stats(uuid) to anon, authenticated;

-- ───────────────────────── Žebříčky (jen opt-in) a Hejno týdne ─────────────────────────
create or replace function public.leaderboard(p_region text default null, p_category text default 'all', p_days integer default 30)
returns table (user_id uuid, display_name text, region text, zrnka_total integer, points bigint)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.region, p.zrnka, coalesce(sum(x.points), 0) as points
  from profiles p
  join xp_events x on x.user_id = p.id and x.status = 'verified'
    and x.created_at > now() - make_interval(days => p_days)
    and (p_category = 'all'
      or (p_category = 'string' and x.event_type = 'string_foot_treated')
      or (p_category = 'transport' and x.event_type = 'transport')
      or (p_category = 'care' and x.event_type in ('care_day','release','nest_return'))
      or (p_category = 'loft' and x.event_type in ('loft_feeding','loft_cleaning','egg_swap','loft_count')))
  where p.opt_in_leaderboard and (p_region is null or p.region = p_region)
  group by p.id having coalesce(sum(x.points), 0) > 0
  order by points desc limit 20
$$;
grant execute on function public.leaderboard(text, text, integer) to anon, authenticated;

-- rotující spotlight: jen pozitivní, jen ti, kdo se chtějí ukazovat (opt-in)
create or replace function public.flock_of_week() returns jsonb
language sql stable security definer set search_path = public as $$
  with w as (
    select x.user_id, p.display_name, p.region, x.event_type, count(*) n
    from xp_events x join profiles p on p.id = x.user_id and p.opt_in_leaderboard
    where x.status = 'verified' and x.created_at > now() - interval '7 days'
      and x.event_type in ('mentorship','transport','string_foot_treated','release')
    group by 1, 2, 3, 4),
  top as (select distinct on (event_type) * from w order by event_type, n desc)
  select coalesce(jsonb_agg(jsonb_build_object('category', event_type, 'user_id', user_id,
           'display_name', display_name, 'region', region, 'count', n)), '[]'::jsonb) from top
$$;
grant execute on function public.flock_of_week() to anon, authenticated;

-- ───────────────────────── Monitor úložiště (jen service role) ─────────────────────────
create or replace function public.storage_usage_bytes() returns bigint
language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects
$$;
revoke all on function public.storage_usage_bytes() from public, anon, authenticated;

-- rate limit pro veřejné nahlášení (volá jen Edge Function se service rolí)
create or replace function public.rate_limit_hit(p_key text, p_max integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_count integer; v_window timestamptz := date_trunc('hour', now());
begin
  insert into rate_limits (key, window_start) values (p_key, v_window)
  on conflict (key, window_start) do update set count = rate_limits.count + 1
  returning count into v_count;
  delete from rate_limits where window_start < now() - interval '1 day';
  return v_count <= p_max;
end $$;
revoke all on function public.rate_limit_hit(text, integer) from public, anon, authenticated;

-- ───────────────────────── Cron: eskalace a souhrny každých 5 minut ─────────────────────────
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('holubi-escalate', '*/5 * * * *',
    $c$select public.call_edge('escalate-cases', '{}'::jsonb)$c$);
exception when others then
  raise notice 'pg_cron není dostupný – eskalace pusťte přes GitHub Actions (%).', sqlerrm;
end $$;
