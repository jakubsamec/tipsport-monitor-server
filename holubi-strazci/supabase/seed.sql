-- Holubí strážci – UKÁZKOVÁ data (smyšlená). Heslo všech ukázkových účtů: holubi123
-- Všechna zařízení a holubníky jsou fiktivní – před ostrým provozem je nahraďte skutečnými.

-- ───────────────────────── Účty ─────────────────────────
create temporary table seed_users (id uuid, email text, name text, role text, region text, verified boolean, opt_in boolean) on commit drop;
insert into seed_users values
  ('00000000-0000-4000-a000-000000000001', 'admin@holubi.test', 'Admin Hejna', 'admin', 'praha', true, false),
  ('00000000-0000-4000-a000-000000000002', 'koordinator.praha@holubi.test', 'Jana Sokolová', 'coordinator', 'praha', true, false),
  ('00000000-0000-4000-a000-000000000003', 'koordinator.brno@holubi.test', 'Radek Vrána', 'coordinator', 'jihomoravsky', true, false),
  ('00000000-0000-4000-a000-000000000011', 'eva@holubi.test', 'Eva Holubová', 'volunteer', 'praha', true, true),
  ('00000000-0000-4000-a000-000000000012', 'tomas@holubi.test', 'Tomáš Křídlo', 'volunteer', 'praha', true, true),
  ('00000000-0000-4000-a000-000000000013', 'lucie@holubi.test', 'Lucie Zrnková', 'volunteer', 'praha', true, true),
  ('00000000-0000-4000-a000-000000000014', 'petr@holubi.test', 'Petr Letec', 'volunteer', 'jihomoravsky', true, true),
  ('00000000-0000-4000-a000-000000000015', 'anna@holubi.test', 'Anna Pírková', 'volunteer', 'jihomoravsky', true, false),
  ('00000000-0000-4000-a000-000000000016', 'marek@holubi.test', 'Marek Nováček', 'volunteer', 'praha', true, false),
  ('00000000-0000-4000-a000-000000000021', 'hana@holubi.test', 'Hana Hnízdilová', 'caregiver', 'praha', true, true),
  ('00000000-0000-4000-a000-000000000022', 'ondrej@holubi.test', 'Ondřej Peříčko', 'caregiver', 'jihomoravsky', true, false),
  ('00000000-0000-4000-a000-000000000023', 'vera@holubi.test', 'Věra Krmná', 'caregiver', 'praha', true, true),
  ('00000000-0000-4000-a000-000000000031', 'nalezce@holubi.test', 'Karel Nálezce', 'finder', 'praha', false, false);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
  extensions.crypt('holubi123', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('display_name', name),
  now() - interval '400 days', now(), '', '', '', ''
from seed_users on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
  'email', now(), now(), now()
from seed_users on conflict do nothing;

update public.profiles p set display_name = s.name, role = s.role, region = s.region,
  is_verified = s.verified, opt_in_leaderboard = s.opt_in, created_at = now() - interval '400 days'
from seed_users s where s.id = p.id;
update public.profiles set created_at = now() - interval '20 days' where id = '00000000-0000-4000-a000-000000000016';

insert into public.volunteer_skills (user_id, skills, equipment, availability, care_capacity, care_current, stop_status, stop_note) values
  ('00000000-0000-4000-a000-000000000011', '{string_foot,capture,transport_car}', '{box,net,scissors,gloves,car}', 'anytime', 2, 1, false, null),
  ('00000000-0000-4000-a000-000000000012', '{capture,transport_car}', '{box,car,carrier}', 'evenings', 0, 0, false, null),
  ('00000000-0000-4000-a000-000000000013', '{string_foot,capture}', '{box,scissors,gloves}', 'weekends', 1, 0, false, null),
  ('00000000-0000-4000-a000-000000000014', '{string_foot,transport_car}', '{box,scissors,car}', 'evenings', 0, 0, false, null),
  ('00000000-0000-4000-a000-000000000015', '{capture}', '{box,gloves}', 'daytime', 0, 0, false, null),
  ('00000000-0000-4000-a000-000000000016', '{capture}', '{box}', 'weekends', 0, 0, false, null),
  ('00000000-0000-4000-a000-000000000021', '{baby_feeding,quarantine,string_foot}', '{box,carrier,first_aid}', 'anytime', 8, 5, false, null),
  ('00000000-0000-4000-a000-000000000022', '{baby_feeding,quarantine}', '{box,first_aid}', 'evenings', 4, 4, true, 'Plná kapacita do konce měsíce'),
  ('00000000-0000-4000-a000-000000000023', '{baby_feeding}', '{box,carrier}', 'daytime', 3, 1, false, null)
on conflict (user_id) do nothing;

insert into public.notification_prefs (user_id, base_lat, base_lng, radius_km) values
  ('00000000-0000-4000-a000-000000000011', 50.083, 14.428, 10),
  ('00000000-0000-4000-a000-000000000012', 50.075, 14.450, 5),
  ('00000000-0000-4000-a000-000000000013', 50.100, 14.400, 5),
  ('00000000-0000-4000-a000-000000000014', 49.195, 16.608, 10),
  ('00000000-0000-4000-a000-000000000015', 49.200, 16.600, 5),
  ('00000000-0000-4000-a000-000000000016', 50.060, 14.430, 5),
  ('00000000-0000-4000-a000-000000000002', 50.080, 14.430, 25),
  ('00000000-0000-4000-a000-000000000003', 49.195, 16.608, 25)
on conflict (user_id) do nothing;

-- ───────────────────────── Historie Zrnek (ověřená) ─────────────────────────
create temporary table seed_xp (user_id uuid, event_type text, n int, points int) on commit drop;
insert into seed_xp values
  -- Eva: Holubí anděl
  ('00000000-0000-4000-a000-000000000011', 'string_foot_treated', 31, 20), ('00000000-0000-4000-a000-000000000011', 'release', 20, 25),
  ('00000000-0000-4000-a000-000000000011', 'secured', 30, 10), ('00000000-0000-4000-a000-000000000011', 'claim_arrival', 30, 5),
  ('00000000-0000-4000-a000-000000000011', 'transport', 12, 15), ('00000000-0000-4000-a000-000000000011', 'care_day', 40, 5),
  ('00000000-0000-4000-a000-000000000011', 'mentorship', 3, 15), ('00000000-0000-4000-a000-000000000011', 'kudos', 18, 3),
  ('00000000-0000-4000-a000-000000000011', 'report_verified', 12, 5), ('00000000-0000-4000-a000-000000000011', 'fast_claim', 7, 0),
  ('00000000-0000-4000-a000-000000000011', 'release_original_site', 6, 0), ('00000000-0000-4000-a000-000000000011', 'photo_doc_complete', 11, 0),
  -- Tomáš: Ochránce hejna (převozy)
  ('00000000-0000-4000-a000-000000000012', 'transport', 22, 15), ('00000000-0000-4000-a000-000000000012', 'secured', 18, 10),
  ('00000000-0000-4000-a000-000000000012', 'claim_arrival', 20, 5), ('00000000-0000-4000-a000-000000000012', 'release', 4, 25),
  ('00000000-0000-4000-a000-000000000012', 'long_transport', 2, 0), ('00000000-0000-4000-a000-000000000012', 'relay_3plus', 1, 0),
  ('00000000-0000-4000-a000-000000000012', 'kudos', 6, 3), ('00000000-0000-4000-a000-000000000012', 'fast_claim', 3, 0),
  -- Lucie: Strážce
  ('00000000-0000-4000-a000-000000000013', 'string_foot_treated', 6, 20), ('00000000-0000-4000-a000-000000000013', 'secured', 9, 10),
  ('00000000-0000-4000-a000-000000000013', 'claim_arrival', 12, 5), ('00000000-0000-4000-a000-000000000013', 'release', 3, 25),
  ('00000000-0000-4000-a000-000000000013', 'egg_swap', 4, 10), ('00000000-0000-4000-a000-000000000013', 'report_verified', 5, 5),
  -- Petr: Mladý letec
  ('00000000-0000-4000-a000-000000000014', 'string_foot_treated', 3, 20), ('00000000-0000-4000-a000-000000000014', 'transport', 3, 15),
  ('00000000-0000-4000-a000-000000000014', 'claim_arrival', 6, 5), ('00000000-0000-4000-a000-000000000014', 'secured', 4, 10),
  -- Anna: Holoubě
  ('00000000-0000-4000-a000-000000000015', 'claim_arrival', 3, 5), ('00000000-0000-4000-a000-000000000015', 'secured', 3, 10),
  ('00000000-0000-4000-a000-000000000015', 'report_verified', 4, 5),
  -- Marek: Pírko (nováček)
  ('00000000-0000-4000-a000-000000000016', 'report_verified', 2, 5),
  -- pečovatelé
  ('00000000-0000-4000-a000-000000000021', 'care_day', 120, 5), ('00000000-0000-4000-a000-000000000021', 'release', 24, 25),
  ('00000000-0000-4000-a000-000000000021', 'fledgling_raised', 7, 0), ('00000000-0000-4000-a000-000000000021', 'night_feeding', 9, 0),
  ('00000000-0000-4000-a000-000000000021', 'nest_return', 2, 20), ('00000000-0000-4000-a000-000000000021', 'kudos', 21, 3),
  ('00000000-0000-4000-a000-000000000022', 'care_day', 60, 5), ('00000000-0000-4000-a000-000000000022', 'release', 9, 25),
  ('00000000-0000-4000-a000-000000000023', 'care_day', 30, 5), ('00000000-0000-4000-a000-000000000023', 'release', 4, 25),
  ('00000000-0000-4000-a000-000000000023', 'loft_feeding', 8, 10), ('00000000-0000-4000-a000-000000000023', 'loft_cleaning', 5, 10);

insert into public.xp_events (user_id, event_type, points, status, routine, verified_by, verified_at, region, dedupe_key, created_at)
select s.user_id, s.event_type, s.points, 'verified', true,
  '00000000-0000-4000-a000-000000000002', now() - make_interval(days => g * 5 + 1),
  (select region from public.profiles where id = s.user_id),
  'seed-' || g, now() - make_interval(days => (g * 5 + 1) % 330, hours => g % 7)
from seed_xp s, generate_series(1, s.n) g
on conflict do nothing;

update public.profiles p set zrnka = coalesce(
  (select sum(points) from public.xp_events x where x.user_id = p.id and x.status = 'verified'), 0);

-- odznaky podle počtu ověřených událostí
insert into public.user_badges (user_id, badge_id, earned_at, verified_by)
select p.id, b.id, now() - make_interval(days => (b.sort_order * 3) % 200 + 2), '00000000-0000-4000-a000-000000000002'
from public.profiles p cross join public.badge_definitions b
where b.criteria ->> 't' = 'events' and not coalesce((b.criteria ->> 'season')::boolean, false)
  and (select count(*) from public.xp_events x
       where x.user_id = p.id and x.status = 'verified'
         and x.event_type in (select jsonb_array_elements_text(b.criteria -> 'events')))
      >= (b.criteria ->> 'count')::int
on conflict do nothing;
-- profilové a kvízové odznaky zkušeným
update public.profiles set quiz_passed_at = now() - interval '100 days'
  where id in ('00000000-0000-4000-a000-000000000011', '00000000-0000-4000-a000-000000000012',
               '00000000-0000-4000-a000-000000000013', '00000000-0000-4000-a000-000000000021');
insert into public.user_badges (user_id, badge_id, earned_at)
select p.id, b.id, now() - interval '100 days'
from public.profiles p, public.badge_definitions b
where b.slug in ('pripraven-k-letu', 'prvni-pomoc-v-malicku', 'vyrocni-pirko') and p.quiz_passed_at is not null
on conflict do nothing;

-- ───────────────────────── Zařízení (fiktivní) ─────────────────────────
insert into public.facilities (id, name, kind, lat, lng, address, phone, opening_hours, accepts_pigeons, not_recommended, warning_note, region) values
  ('00000000-0000-4000-b000-000000000001', 'Veterina U Holubice (ukázka)', 'vet', 50.0876, 14.4532, 'Praha 3 – Žižkov', '+420 000 000 001', 'Po–Pá 8–19, So 9–13', true, false, null, 'praha'),
  ('00000000-0000-4000-b000-000000000002', 'Záchranná stanice Křídla (ukázka)', 'rescue', 50.0336, 14.4070, 'Praha 4 – Braník', '+420 000 000 002', 'denně 8–18, příjem po telefonu', true, false, null, 'praha'),
  ('00000000-0000-4000-b000-000000000003', 'Veterinární klinika Lužánky (ukázka)', 'vet', 49.2069, 16.6079, 'Brno-střed', '+420 000 000 003', 'Po–Ne 0–24 (pohotovost)', true, false, null, 'jihomoravsky'),
  ('00000000-0000-4000-b000-000000000004', 'Veterina Na Růžku (ukázka)', 'vet', 50.0672, 14.4010, 'Praha 5 – Smíchov', '+420 000 000 004', 'Po–Pá 9–17', false, true, 'Podle zkušeností komunity holuby nepřijímá nebo rovnou doporučuje utracení. Volejte raději jinam.', 'praha')
on conflict (id) do nothing;

insert into public.facility_reviews (facility_id, user_id, rating, note) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000011', 5, 'Vstřícní, holuby berou i bez objednání.'),
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000012', 4, 'Dobrá péče, delší čekání.'),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000021', 5, 'Skvělá spolupráce.'),
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-a000-000000000014', 4, 'Noční příjem funguje.'),
  ('00000000-0000-4000-b000-000000000004', '00000000-0000-4000-a000-000000000013', 1, 'Odmítli nás.')
on conflict do nothing;

-- ───────────────────────── Holubníky (fiktivní) ─────────────────────────
insert into public.lofts (id, name, lat, lng, address, manager_id, region) values
  ('00000000-0000-4000-c000-000000000001', 'Holubník Letná (ukázka)', 50.0967, 14.4200, 'Letenské sady, Praha 7', '00000000-0000-4000-a000-000000000023', 'praha'),
  ('00000000-0000-4000-c000-000000000002', 'Holubník Lužánky (ukázka)', 49.2078, 16.6090, 'Park Lužánky, Brno', '00000000-0000-4000-a000-000000000022', 'jihomoravsky')
on conflict (id) do nothing;

insert into public.loft_logs (loft_id, user_id, log_type, eggs_swapped, pigeon_count, note, created_at)
select '00000000-0000-4000-c000-000000000001', '00000000-0000-4000-a000-000000000023',
  (array['feeding','cleaning','egg_swap','count','feeding','health'])[1 + g % 6],
  case when g % 6 = 2 then 4 + g % 5 end, case when g % 6 = 3 then 60 + g end,
  case when g % 6 = 5 then 'Jeden holub kulhá, sledovat.' end,
  now() - make_interval(days => g * 3)
from generate_series(1, 24) g;
insert into public.loft_logs (loft_id, user_id, log_type, eggs_swapped, pigeon_count, created_at)
select '00000000-0000-4000-c000-000000000002', '00000000-0000-4000-a000-000000000022',
  (array['feeding','egg_swap','count'])[1 + g % 3],
  case when g % 3 = 1 then 3 + g % 4 end, case when g % 3 = 2 then 35 + g end,
  now() - make_interval(days => g * 4)
from generate_series(1, 12) g;

insert into public.loft_shifts (loft_id, shift_date, shift_type, user_id)
select '00000000-0000-4000-c000-000000000001', current_date + g, t,
  case when g in (0, 2) then '00000000-0000-4000-a000-000000000023'::uuid end
from generate_series(0, 6) g, unnest(array['feeding','cleaning']) t
where t = 'feeding' or g % 3 = 0
on conflict do nothing;

insert into public.danger_spots (lat, lng, kind, note, created_by, is_verified) values
  (50.0835, 14.4252, 'net', 'Potrhaná síť ve dvoře pasáže – holubi se chytají za nohy.', '00000000-0000-4000-a000-000000000011', true),
  (50.0755, 14.4140, 'spikes', 'Hroty na římse, pod nimi hnízdo.', '00000000-0000-4000-a000-000000000013', true),
  (49.1925, 16.6120, 'glass', 'Prosklená zastávka, časté nárazy.', '00000000-0000-4000-a000-000000000014', true);

-- ───────────────────────── 12 ukázkových případů (Praha 8, Brno 4) ─────────────────────────
insert into public.cases (id, reporter_id, reporter_contact, reporter_choice, type, urgency, status, lat, lng,
  address_text, public_address, location_note, description, triage_answers, ring_number, created_at,
  assigned_to, claimed_at, verified_by, closed_at, eta_minutes) values
  ('00000000-0000-4000-d000-000000000001', null, '+420 000 111 222', 'wait', 'trapped', 'critical', 'new', 50.0833, 14.4253,
   'Vodičkova 30, Praha 1', 'Vodičkova, Praha 1', 'Dvůr pasáže, síť ve 2. patře', 'Holub visí za nohu v síti a třepe se.',
   '{"flies":false,"trapped":true}', null, now() - interval '12 minutes', null, null, null, null, null),
  ('00000000-0000-4000-d000-000000000002', '00000000-0000-4000-a000-000000000031', null, 'box', 'string_foot', 'urgent', 'verified', 50.0879, 14.4208,
   'Staroměstské náměstí 1, Praha 1', 'Staroměstské náměstí, Praha 1', 'U kašny, chodí mezi lidmi', 'Šňůrka na obou nohách, jedna noha oteklá.',
   '{"flies":true,"string_feet":true}', null, now() - interval '50 minutes', null, null, '00000000-0000-4000-a000-000000000002', null, null),
  ('00000000-0000-4000-d000-000000000003', null, null, 'wait', 'fledgling', 'watch', 'new', 50.0755, 14.4141,
   'Náměstí Kinských 3, Praha 5', 'Náměstí Kinských, Praha 5', 'Pod římsou u vchodu', 'Opeřené mládě sedí na zemi, rodiče jsou poblíž.',
   '{"flies":false,"baby":"feathered"}', null, now() - interval '95 minutes', null, null, null, null, null),
  ('00000000-0000-4000-d000-000000000004', '00000000-0000-4000-a000-000000000016', null, 'box', 'injured', 'urgent', 'en_route', 50.1005, 14.3950,
   'Dejvická 12, Praha 6', 'Dejvická, Praha 6', 'V krabici u trafiky', 'Nelétá, svěšené křídlo.',
   '{"flies":false}', null, now() - interval '40 minutes', '00000000-0000-4000-a000-000000000012', now() - interval '30 minutes', '00000000-0000-4000-a000-000000000012', null, 15),
  ('00000000-0000-4000-d000-000000000005', null, '+420 000 333 444', 'box', 'cat_attack', 'critical', 'secured', 50.0620, 14.4460,
   'Na Pankráci 40, Praha 4', 'Na Pankráci, Praha 4', 'Vnitroblok', 'Napadla ho kočka, krvácí z křídla.',
   '{"flies":false,"bleeding":true,"cat_attack":true}', null, now() - interval '3 hours', '00000000-0000-4000-a000-000000000011', now() - interval '170 minutes', '00000000-0000-4000-a000-000000000011', null, null),
  ('00000000-0000-4000-d000-000000000006', null, null, 'deliver', 'nestling', 'critical', 'in_care', 50.0910, 14.4400,
   'Křižíkova 20, Praha 8', 'Křižíkova, Praha 8', null, 'Holé mládě spadlé z hnízda, studené.',
   '{"baby":"unfeathered"}', null, now() - interval '6 days', '00000000-0000-4000-a000-000000000021', now() - interval '6 days', '00000000-0000-4000-a000-000000000002', null, null),
  ('00000000-0000-4000-d000-000000000007', '00000000-0000-4000-a000-000000000013', null, 'wait', 'string_foot', 'urgent', 'released', 50.0790, 14.4300,
   'Karlovo náměstí 10, Praha 2', 'Karlovo náměstí, Praha 2', 'Park u zastávky', 'Vlasec kolem prstů, chodí po patě.',
   '{"flies":true,"string_feet":true}', null, now() - interval '20 days', '00000000-0000-4000-a000-000000000011', now() - interval '20 days', '00000000-0000-4000-a000-000000000002', now() - interval '12 days', null),
  ('00000000-0000-4000-d000-000000000008', null, null, 'box', 'window_strike', 'urgent', 'treated_on_site', 50.1040, 14.4500,
   'Dělnická 5, Praha 7', 'Dělnická, Praha 7', 'Před výlohou', 'Narazil do skla, omráčený.',
   '{"flies":false,"window_strike":true}', null, now() - interval '9 days', '00000000-0000-4000-a000-000000000013', now() - interval '9 days', '00000000-0000-4000-a000-000000000013', now() - interval '9 days' + interval '3 hours', null),
  ('00000000-0000-4000-d000-000000000009', null, '+420 000 555 666', 'wait', 'string_foot', 'urgent', 'new', 49.1951, 16.6080,
   'Náměstí Svobody 8, Brno', 'Náměstí Svobody, Brno', 'U orloje', 'Zamotané obě nohy, skáče.',
   '{"flies":true,"string_feet":true}', null, now() - interval '25 minutes', null, null, null, null, null),
  ('00000000-0000-4000-d000-000000000010', null, null, 'box', 'sick', 'urgent', 'in_treatment', 49.1905, 16.6130,
   'Nádražní 4, Brno', 'Nádražní, Brno', null, 'Podezření na nemoc: zkroucený krk, točí se dokola.',
   '{"flies":false,"sick_signs":true}', 'CZ 21 0458 1234', now() - interval '4 days', '00000000-0000-4000-a000-000000000022', now() - interval '4 days', '00000000-0000-4000-a000-000000000003', null, null),
  ('00000000-0000-4000-d000-000000000011', '00000000-0000-4000-a000-000000000015', null, 'wait', 'nestling', 'critical', 'released', 49.2010, 16.5990,
   'Veveří 30, Brno', 'Veveří, Brno', 'Balkon ve 3. patře', 'Mládě vypadlé z hnízda, vráceno a později dochováno.',
   '{"baby":"unfeathered"}', null, now() - interval '45 days', '00000000-0000-4000-a000-000000000022', now() - interval '45 days', '00000000-0000-4000-a000-000000000003', now() - interval '14 days', null),
  ('00000000-0000-4000-d000-000000000012', null, null, 'wait', 'other', 'normal', 'not_saved', 49.1870, 16.6000,
   'Křídlovická 12, Brno', 'Křídlovická, Brno', null, 'Sedí načepýřený u zdi, nereaguje.',
   '{"flies":false}', null, now() - interval '30 days', '00000000-0000-4000-a000-000000000014', now() - interval '30 days', '00000000-0000-4000-a000-000000000014', now() - interval '29 days', null)
on conflict (id) do nothing;

insert into public.case_events (case_id, actor_id, event_type, note, created_at)
select c.id, null, 'status:new', 'Případ nahlášen.', c.created_at from public.cases c;
insert into public.case_events (case_id, actor_id, event_type, note, created_at)
select c.id, c.verified_by, 'status:verified', null, c.created_at + interval '4 minutes' from public.cases c where c.verified_by is not null;
insert into public.case_events (case_id, actor_id, event_type, note, created_at)
select c.id, c.assigned_to, 'status:claimed', 'Jedu pro něj.', c.claimed_at from public.cases c where c.claimed_at is not null;
insert into public.case_events (case_id, actor_id, event_type, note, created_at)
select c.id, c.assigned_to, 'status:' || c.status,
  case c.status when 'released' then 'Vypuštěn zpět k hejnu.' when 'treated_on_site' then 'Po dvou hodinách v krabici odletěl sám.'
    when 'not_saved' then 'Bohužel se ho nepodařilo zachránit. Děkujeme, že jste to zkusili.' when 'secured' then 'V krabici, v klidu a ve tmě.'
    when 'in_care' then 'Krmení po 3 hodinách, přibírá.' when 'in_treatment' then 'Předán veterináři, léčba zahájena.' end,
  coalesce(c.closed_at, c.claimed_at + interval '40 minutes')
from public.cases c where c.claimed_at is not null and c.status not in ('claimed', 'en_route');
update public.cases set status = status; -- srovná updated_at

insert into public.case_messages (case_id, sender_id, body, created_at) values
  ('00000000-0000-4000-d000-000000000004', '00000000-0000-4000-a000-000000000016', 'Dal jsem ho do krabice od bot, je v klidu.', now() - interval '28 minutes'),
  ('00000000-0000-4000-d000-000000000004', '00000000-0000-4000-a000-000000000012', 'Super, díky! Jsem na cestě, do čtvrt hodiny tam budu.', now() - interval '26 minutes');

insert into public.flight_cards (case_id, rescuer_id, pigeon_name, story, release_lat, release_lng, released_at) values
  ('00000000-0000-4000-d000-000000000007', '00000000-0000-4000-a000-000000000011', 'Vlásek',
   'Vlasec měl zařezaný do tří prstů. Po týdnu hojení a koupelích se vrátil na Karlák – a první, co udělal, bylo, že si došel pro zrní.',
   50.0790, 14.4300, now() - interval '12 days'),
  ('00000000-0000-4000-d000-000000000011', '00000000-0000-4000-a000-000000000022', 'Balkónek',
   'Holé mládě z balkonu na Veveří. Měsíc krmení stříkačkou, pak voliéra a první nesmělé kroužení nad Lužánkami.',
   49.2075, 16.6085, now() - interval '14 days')
on conflict do nothing;

insert into public.kudos (from_user, to_user, case_id, message, created_at) values
  (null, '00000000-0000-4000-a000-000000000011', '00000000-0000-4000-d000-000000000007', 'Děkuju, že jste přijela tak rychle. Vlásek se má díky vám dobře!', now() - interval '12 days'),
  ('00000000-0000-4000-a000-000000000012', '00000000-0000-4000-a000-000000000021', '00000000-0000-4000-d000-000000000006', 'Hanko, díky za noční krmení. Jsi poklad.', now() - interval '5 days'),
  ('00000000-0000-4000-a000-000000000015', '00000000-0000-4000-a000-000000000022', '00000000-0000-4000-d000-000000000011', 'Balkónek letí! Díky moc.', now() - interval '14 days');

-- ───────────────────────── Týmový cíl ─────────────────────────
insert into public.team_goals (region, month, target_rescues, current_rescues, reward_text) values
  ('praha', date_trunc('month', now())::date, 50, 37, 'Společný brunch hejna a nové přepravky pro celý region'),
  ('jihomoravsky', date_trunc('month', now())::date, 20, 8, 'Sada nůžek a pinzet pro každého dobrovolníka')
on conflict (region, month) do nothing;
