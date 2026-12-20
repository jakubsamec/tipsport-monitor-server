-- Holubí strážci – číselníky: kraje ČR, definice odznaků, sezónní výzvy

insert into public.regions (slug, name_cs, center_lat, center_lng) values
  ('praha', 'Hlavní město Praha', 50.0755, 14.4378),
  ('stredocesky', 'Středočeský kraj', 49.8782, 14.9363),
  ('jihocesky', 'Jihočeský kraj', 48.9745, 14.4743),
  ('plzensky', 'Plzeňský kraj', 49.7384, 13.3736),
  ('karlovarsky', 'Karlovarský kraj', 50.2306, 12.8712),
  ('ustecky', 'Ústecký kraj', 50.6607, 14.0323),
  ('liberecky', 'Liberecký kraj', 50.7663, 15.0543),
  ('kralovehradecky', 'Královéhradecký kraj', 50.2104, 15.8252),
  ('pardubicky', 'Pardubický kraj', 50.0343, 15.7812),
  ('vysocina', 'Kraj Vysočina', 49.3961, 15.5912),
  ('jihomoravsky', 'Jihomoravský kraj', 49.1951, 16.6068),
  ('olomoucky', 'Olomoucký kraj', 49.5938, 17.2509),
  ('zlinsky', 'Zlínský kraj', 49.2265, 17.6670),
  ('moravskoslezsky', 'Moravskoslezský kraj', 49.8209, 18.2625)
on conflict (slug) do nothing;

-- Kritéria (vyhodnocuje sdílený modul supabase/functions/_shared/rules.ts):
--   {"t":"events","events":[…],"count":N}  – počet OVĚŘENÝCH událostí daných typů (season:true = jen v sezóně odznaku)
--   {"t":"weeks","events":[…],"weeks":N}   – počet různých týdnů s ověřenou událostí
--   {"t":"profile"} {"t":"quiz"} {"t":"day","month":6,"day":13} {"t":"anniversary","years":1}
--   {"t":"team","target":50} – měsíční cíl regionu; {"t":"team_total","target":100} – celkem v regionu
--   {"t":"manual"} – uděluje koordinátor
insert into public.badge_definitions
  (slug, name_cs, category, tier, icon, description_cs, criteria, xp_reward, is_seasonal, season_start, season_end, sort_order) values
-- První kroky
('prvni-zrnko', 'První zrnko', 'first_steps', 'bronze', 'grain', 'Vaše první ověřené nahlášení holuba v nouzi.', '{"t":"events","events":["report_verified"],"count":1}', 0, false, null, null, 10),
('pripraven-k-letu', 'Připraven k letu', 'first_steps', 'bronze', 'backpack', 'Vyplněný profil, dovednosti a vybavení do terénu.', '{"t":"profile"}', 5, false, null, null, 11),
('prvni-pomoc-v-malicku', 'První pomoc v malíčku', 'first_steps', 'bronze', 'cross', 'Úspěšně zvládnutý kvíz první pomoci.', '{"t":"quiz"}', 5, false, null, null, 12),
('prvni-vyjezd', 'První výjezd', 'first_steps', 'bronze', 'compass', 'Poprvé jste převzali případ a dorazili na místo.', '{"t":"events","events":["claim_arrival"],"count":1}', 0, false, null, null, 13),
('volny-let', 'Volný let', 'first_steps', 'silver', 'wing', 'První holub, kterého jste vrátili zpátky na oblohu.', '{"t":"events","events":["release"],"count":1}', 0, false, null, null, 14),
-- Šňůrkáči
('rozmotavac', 'Rozmotávač', 'string_foot', 'bronze', 'scissors', 'První ověřené ošetření šňůrkáče s fotkou před a po.', '{"t":"events","events":["string_foot_treated"],"count":1}', 0, false, null, null, 20),
('zlate-nuzky', 'Zlaté nůžky', 'string_foot', 'silver', 'scissors', '5 ověřených ošetření šňůrkáčů.', '{"t":"events","events":["string_foot_treated"],"count":5}', 0, false, null, null, 21),
('mistr-paratku', 'Mistr pařátků', 'string_foot', 'gold', 'foot', '15 ověřených ošetření šňůrkáčů.', '{"t":"events","events":["string_foot_treated"],"count":15}', 0, false, null, null, 22),
('zachrance-prstu', 'Zachránce prstů', 'string_foot', 'gold', 'foot', '30 ověřených ošetření šňůrkáčů.', '{"t":"events","events":["string_foot_treated"],"count":30}', 0, false, null, null, 23),
('legenda-paratku', 'Legenda pařátků', 'string_foot', 'platinum', 'foot', '50 ověřených ošetření šňůrkáčů. Díky vám chodí půl města po svých.', '{"t":"events","events":["string_foot_treated"],"count":50}', 0, false, null, null, 24),
-- Mláďata
('hlidac-hnizd', 'Hlídač hnízd', 'babies', 'silver', 'nest', 'Vrátili jste mládě zpět do hnízda.', '{"t":"events","events":["nest_return"],"count":1}', 0, false, null, null, 30),
('moudre-oko', 'Moudré oko', 'babies', 'silver', 'eye', 'Správně jste poznali opeřené mládě, které má zůstat u rodičů.', '{"t":"events","events":["fledgling_left"],"count":1}', 0, false, null, null, 31),
('chuva-holoubat', 'Chůva holoubat', 'babies', 'gold', 'chick', '5 mláďat dochovaných až do vypuštění.', '{"t":"events","events":["fledgling_raised"],"count":5}', 0, false, null, null, 32),
('nocni-krmeni', 'Noční krmení', 'babies', 'silver', 'moon', 'Péče o mládě i v noci.', '{"t":"events","events":["night_feeding"],"count":1}', 0, false, null, null, 33),
('jarni-vlna', 'Jarní vlna', 'babies', 'gold', 'sprout', '10 mláďat dochovaných během jarní sezóny.', '{"t":"events","events":["fledgling_raised"],"count":10,"season":true}', 0, true, '2000-03-01', '2000-06-30', 34),
-- Záchrana a péče
('rychla-kridla', 'Rychlá křídla', 'rescue', 'silver', 'bolt', '5× převzetí případu do 15 minut od nahlášení.', '{"t":"events","events":["fast_claim"],"count":5}', 0, false, null, null, 40),
('krabice-zivota', 'Krabice života', 'rescue', 'silver', 'box', '10× bezpečné zabezpečení holuba do krabice.', '{"t":"events","events":["secured"],"count":10}', 0, false, null, null, 41),
('stastny-navrat', 'Šťastný návrat', 'rescue', 'gold', 'home', '5× vypuštění na původní lokalitě.', '{"t":"events","events":["release_original_site"],"count":5}', 0, false, null, null, 42),
('druha-sance', 'Druhá šance', 'rescue', 'gold', 'heart', 'Vypuštění holuba po těžkém zranění.', '{"t":"events","events":["release_after_severe"],"count":1}', 0, false, null, null, 43),
('klidna-ruka', 'Klidná ruka', 'rescue', 'silver', 'hand', '3 doporučení od parťáků z terénu.', '{"t":"events","events":["peer_kudos"],"count":3}', 0, false, null, null, 44),
-- Převozy
('holubi-taxi', 'Holubí taxi', 'transport', 'bronze', 'car', 'První potvrzený převoz.', '{"t":"events","events":["transport"],"count":1}', 0, false, null, null, 50),
('kridla-na-kolech', 'Křídla na kolech', 'transport', 'gold', 'car', '10 potvrzených převozů.', '{"t":"events","events":["transport"],"count":10}', 0, false, null, null, 51),
('stafeta-srdce', 'Štafeta srdce', 'transport', 'silver', 'relay', 'Účast ve štafetě tří a více lidí.', '{"t":"events","events":["relay_3plus"],"count":1}', 0, false, null, null, 52),
('dlouha-cesta', 'Dlouhá cesta', 'transport', 'silver', 'road', 'Převoz delší než 30 km.', '{"t":"events","events":["long_transport"],"count":1}', 0, false, null, null, 53),
-- Komunita
('partak', 'Parťák', 'community', 'bronze', 'duo', 'Doprovodili jste nováčka na jeho první výjezd.', '{"t":"events","events":["buddy"],"count":1}', 0, false, null, null, 60),
('mentor-hejna', 'Mentor hejna', 'community', 'gold', 'duo', '3 nováčci, které jste dovedli k prvnímu vypuštění.', '{"t":"events","events":["mentorship"],"count":3}', 0, false, null, null, 61),
('spojka', 'Spojka', 'community', 'silver', 'link', '5× jste propojili nálezce s pečovatelem.', '{"t":"events","events":["connector"],"count":5}', 0, false, null, null, 62),
('srdce-komunity', 'Srdce komunity', 'community', 'gold', 'heart', '20 poděkování od nálezců.', '{"t":"events","events":["kudos"],"count":20}', 0, false, null, null, 63),
('osvetar', 'Osvětář', 'community', 'bronze', 'megaphone', 'Osvěta: přednáška, článek nebo leták, který pomohl holubům.', '{"t":"events","events":["outreach"],"count":1}', 0, false, null, null, 64),
-- Holubníky
('strazce-hnizd', 'Strážce hnízd', 'loft', 'silver', 'egg', '10 výměn vajec za atrapy.', '{"t":"events","events":["egg_swap"],"count":10}', 0, false, null, null, 70),
('spravce-domova', 'Správce domova', 'loft', 'silver', 'loft', 'Směny v holubníku ve 4 různých týdnech.', '{"t":"weeks","events":["loft_feeding","loft_cleaning"],"weeks":4}', 0, false, null, null, 71),
('cisty-domov', 'Čistý domov', 'loft', 'silver', 'broom', '10 úklidů holubníku.', '{"t":"events","events":["loft_cleaning"],"count":10}', 0, false, null, null, 72),
('pocitac-hejna', 'Počítač hejna', 'loft', 'bronze', 'tally', '5 sčítání holubů.', '{"t":"events","events":["loft_count"],"count":5}', 0, false, null, null, 73),
-- Kvalita
('peclivy-kronikar', 'Pečlivý kronikář', 'quality', 'silver', 'camera', '10 případů s kompletní fotodokumentací.', '{"t":"events","events":["photo_doc_complete"],"count":10}', 0, false, null, null, 80),
('oko-na-detail', 'Oko na detail', 'quality', 'silver', 'eye', '10× triage, kterou koordinátor nemusel opravovat.', '{"t":"events","events":["triage_correct"],"count":10}', 0, false, null, null, 81),
('nikdy-nezapadne', 'Nikdy nezapadne', 'quality', 'gold', 'shield', 'Celý kvartál bez jediné eskalace převzatého případu.', '{"t":"manual"}', 0, false, null, null, 82),
-- Sezónní
('vanocni-hlidka', 'Vánoční hlídka', 'seasonal', 'silver', 'star', 'Výjezd k holubovi mezi 20. prosincem a Novým rokem.', '{"t":"events","events":["claim_arrival"],"count":1,"season":true}', 0, true, '2000-12-20', '2000-01-01', 90),
('letni-voda', 'Letní voda', 'seasonal', 'bronze', 'drop', '3 letní výjezdy nebo směny v holubníku během veder.', '{"t":"events","events":["claim_arrival","loft_feeding"],"count":3,"season":true}', 0, true, '2000-07-01', '2000-08-31', 91),
('bourkovy-zasah', 'Bouřkový zásah', 'seasonal', 'silver', 'storm', 'Pomoc po bouřce či vichřici.', '{"t":"manual"}', 0, true, null, null, 92),
('den-holubu', 'Den holubů', 'seasonal', 'silver', 'dove', 'Ověřená pomoc 13. června, na Den holubů.', '{"t":"day","month":6,"day":13}', 0, true, '2000-06-13', '2000-06-13', 93),
('vyrocni-pirko', 'Výroční pírko', 'seasonal', 'silver', 'feather', 'Rok mezi Holubími strážci.', '{"t":"anniversary","years":1}', 0, false, null, null, 94),
('neviditelny-hrdina', 'Neviditelný hrdina', 'seasonal', 'gold', 'cloak', 'Za práci, která není vidět: telefony, koordinace, papíry.', '{"t":"manual"}', 0, false, null, null, 95),
-- Týmové
('spolecny-let', 'Společný let', 'team', 'gold', 'flock', 'Váš region zvládl 50 záchran za měsíc – a vy jste u toho byli.', '{"t":"team","target":50}', 0, false, null, null, 100),
('hejno-v-akci', 'Hejno v akci', 'team', 'silver', 'flock', 'Společná akce regionu (odchyt, úklid, osvěta).', '{"t":"manual"}', 0, false, null, null, 101),
('stovka-regionu', 'Stovka regionu', 'team', 'platinum', 'hundred', 'Váš region má na kontě 100 zachráněných holubů.', '{"t":"team_total","target":100}', 0, false, null, null, 102)
on conflict (slug) do nothing;

insert into public.seasonal_quests (slug, name_cs, description_cs, starts_on, ends_on, criteria, badge_id) values
('vanocni-hlidka-2026', 'Vánoční hlídka', 'Svátky jsou pro holuby tiché a hladové. Vyjeďte mezi 20. 12. a 1. 1. aspoň k jednomu případu.',
  '2026-12-20', '2027-01-01', '{"t":"events","events":["claim_arrival"],"count":1}',
  (select id from public.badge_definitions where slug = 'vanocni-hlidka')),
('jarni-vlna-2027', 'Jarní vlna mláďat', 'Jaro je sezóna holoubat. Dochovejte společně co nejvíc mláďat až do vypuštění.',
  '2027-03-01', '2027-06-30', '{"t":"events","events":["fledgling_raised"],"count":10}',
  (select id from public.badge_definitions where slug = 'jarni-vlna')),
('den-holubu-2027', 'Den holubů', '13. června slavíme Den holubů. Každá ověřená pomoc ten den se počítá.',
  '2027-06-13', '2027-06-13', '{"t":"day","month":6,"day":13}',
  (select id from public.badge_definitions where slug = 'den-holubu'))
on conflict (slug) do nothing;
