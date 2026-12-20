# Holubí strážci

PWA pro komunitu dobrovolníků, kteří v Česku zachraňují městské holuby. Nálezce nahlásí holuba do minuty
(i bez účtu), dobrovolníci v okolí dostanou push, případ si převezmou jedním tlačítkem a dovedou ho až
k vypuštění. Motivaci drží systém **Zrnka a pírka** – body a odznaky, které uděluje výhradně server po ověření
druhou osobou.

Celé řešení běží na bezplatných službách:

| Vrstva | Služba |
| --- | --- |
| Frontend | React + Vite + TypeScript + Tailwind, PWA (offline, instalace na plochu) |
| Hosting | Cloudflare Pages (free) |
| Backend | Supabase Free – Postgres, Auth, Storage, Realtime, Edge Functions |
| Mapa | Leaflet + dlaždice OpenStreetMap, adresy přes Nominatim (cache, max 1 dotaz/s) |
| Push | Web Push s VAPID klíči přes service worker |
| Anti-spam | Cloudflare Turnstile + rate limit na veřejném nahlášení |

## Obsah repozitáře

```
src/
  data/            datová vrstva (repository pattern): repository.ts = rozhraní, supabaseRepo.ts = implementace
  screens/         obrazovky (mapa, nahlášení, detail případu, komunita, profil, …)
  ui/              design systém (tlačítka, listy, mapa, ikony)
  lib/             poloha, fotky (komprese, rozmazání), offline fronta, push
  content/         offline průvodce první pomocí
  sw.ts            service worker (precache, dlaždice, push)
supabase/
  migrations/      schéma, RLS, RPC, číselníky (kraje, odznaky, sezónní výzvy)
  seed.sql         ukázková data (smyšlená)
  functions/       Edge Functions: report-case, badge-engine, escalate-cases, send-push, health-stats
    _shared/rules.ts   pravidla Zrnek, tituly, odznaky, triage – sdílí je server i frontend
.github/workflows/ keep-alive (denně) a záloha databáze (týdně)
tests/e2e.mjs      end-to-end test celého příběhu jednoho holuba
```

## Jak to drží pohromadě (stručně)

- **Soukromí.** Tabulka `cases` má RLS: přesnou polohu, adresu a kontakt nálezce přečte jen přiřazený dobrovolník,
  koordinátor regionu, admin a nálezce sám. Všichni ostatní čtou pohled `cases_public`, kde je poloha posunutá
  o 80–200 m náhodným směrem. Profily neobsahují žádnou adresu; výchozí bod pro okruh notifikací je v samostatné
  tabulce, kterou vidí jen její vlastník.
- **Stav případu** mění klient jen přes RPC `case_action` / `transport_action` (hlídají roli i povolené přechody).
- **Zrnka a odznaky** zapisuje pouze Edge Function `badge-engine` se service rolí. Klient nemá na `xp_events`
  ani `user_badges` žádné právo zápisu. Každá změna stavu vytvoří záznam v `case_events` → trigger přes `pg_net`
  zavolá `badge-engine` → vzniknou Zrnka ve stavu *čeká na ověření* → koordinátor (u rutinních věcí druhá
  ověřená osoba) je potvrdí ve frontě → teprve pak se přičtou (denní strop 100) a vyhodnotí se odznaky.
- **Eskalace.** `pg_cron` každých 5 minut volá `escalate-cases`: kritický případ bez převzetí 30 minut,
  ostatní 2 hodiny → koordinátor + dvojnásobný okruh. Tatáž funkce posílá souhrny běžných případů.
- **Fotky** se v prohlížeči zmenší na 1600 px / ~300 kB WebP + náhled 320 px. Překreslením přes canvas zmizí EXIF
  včetně GPS. Obličeje se rozmažou automaticky tam, kde prohlížeč umí `FaceDetector` (Chrome na Androidu);
  všude jinde – a vždy u SPZ – nálezce ťukne na místo, které se má rozmazat. Automatická detekce SPZ v aplikaci není.
- **Offline.** Aplikace je celá v precache (včetně první pomoci). Hlášení bez signálu se uloží do IndexedDB a odešle
  po připojení.

---

## Nasazení krok za krokem

Počítejte asi s hodinou. Potřebujete účet na GitHubu, Supabase, Cloudflare a Google Cloud (vše zdarma) a Node 20+.

### 1. Supabase projekt

1. Na [supabase.com](https://supabase.com) založte projekt (region *Central EU (Frankfurt)*). Heslo k databázi si uložte.
2. Nainstalujte závislosti a přihlaste CLI:
   ```bash
   npm install
   npx supabase login
   npx supabase link --project-ref VAS_PROJECT_REF
   ```
3. Spusťte migrace (schéma, RLS, kraje, odznaky, sezónní výzvy):
   ```bash
   npx supabase db push
   ```
   Chcete-li i ukázková data (12 případů, 13 účtů s heslem `holubi123`, fiktivní zařízení a holubníky):
   ```bash
   npx supabase db push --include-seed
   ```
   Ukázková data jsou smyšlená. Před ostrým provozem je smažte nebo seed vůbec nepouštějte.
4. V *Database → Extensions* zkontrolujte, že jsou zapnuté `pg_net` a `pg_cron` (migrace je zapíná sama).

### 2. Tajemství a Edge Functions

1. Vygenerujte VAPID klíče a náhodné tajemství:
   ```bash
   npm run vapid            # vypíše Public Key a Private Key
   openssl rand -hex 32     # ENGINE_SECRET
   ```
2. Nastavte tajemství funkcí (viz `.env.example`):
   ```bash
   npx supabase secrets set ENGINE_SECRET=... VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... \
     VAPID_SUBJECT=mailto:vas@email.cz TURNSTILE_SECRET_KEY=... APP_URL=https://vase-app.pages.dev STORAGE_LIMIT_MB=1024
   ```
3. Nasaďte funkce:
   ```bash
   npx supabase functions deploy
   ```
4. Propojte databázi s funkcemi (triggery a cron pak vědí, kam volat). V *SQL Editoru* spusťte:
   ```sql
   insert into app_config (key, value) values
     ('functions_url', 'https://VAS_PROJECT_REF.supabase.co/functions/v1'),
     ('engine_secret', 'STEJNÝ_ENGINE_SECRET_JAKO_VÝŠE')
   on conflict (key) do update set value = excluded.value;
   ```
   Bez tohoto kroku aplikace funguje, ale nepřipisují se Zrnka a neběží eskalace.

### 3. Přihlašování (Google OAuth + e-mail)

1. V [Google Cloud Console](https://console.cloud.google.com/apis/credentials) vytvořte *OAuth client ID* typu
   *Web application*. Do *Authorized redirect URIs* vložte `https://VAS_PROJECT_REF.supabase.co/auth/v1/callback`.
2. V Supabase *Authentication → Providers → Google* vložte Client ID a Client Secret.
3. V *Authentication → URL Configuration* nastavte *Site URL* na adresu aplikace (`https://vase-app.pages.dev`)
   a do *Redirect URLs* přidejte tutéž adresu (a `http://localhost:5173` pro vývoj).
4. E-mail + heslo je zapnuté ve výchozím stavu. Na free tarifu má vestavěné odesílání e-mailů nízký limit;
   pro více registrací nastavte vlastní SMTP.

### 4. Cloudflare Turnstile

V Cloudflare *Turnstile → Add widget* přidejte doménu aplikace. *Site key* patří do `VITE_TURNSTILE_SITE_KEY`,
*Secret key* do `TURNSTILE_SECRET_KEY` (krok 2). Bez klíčů se ověření přeskočí – to je v pořádku jen pro vývoj.

### 5. První admin

Zaregistrujte se v aplikaci a v *SQL Editoru* si nastavte roli:
```sql
update profiles set role = 'admin', is_verified = true where id = (select id from auth.users where email = 'vas@email.cz');
```
Další koordinátory a dobrovolníky už ověřujete v aplikaci (*Více → Dobrovolníci a kapacity*).

### 6. Cloudflare Pages

1. *Workers & Pages → Create → Pages → Connect to Git* a vyberte repozitář.
2. Build command `npm run build`, output directory `dist`. (Leží-li aplikace v podsložce, nastavte *Root directory*.)
3. Proměnné prostředí (Production i Preview):
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_TURNSTILE_SITE_KEY`, `NODE_VERSION=22`.
4. Po nasazení otevřete aplikaci v telefonu a přidejte si ji na plochu. Na iPhonu fungují push oznámení
   až po přidání na plochu (iOS 16.4+).

### 7. GitHub Actions: keep-alive a zálohy

Supabase Free pozastaví projekt po týdnu bez provozu. Workflow `keep-alive.yml` volá denně `health-stats`
(zároveň hlídá úložiště a při 80 % upozorní adminy), `backup.yml` jednou týdně uloží export databáze jako artifact.

Workflow musí ležet v `.github/workflows/` **v kořeni repozitáře**. V *Settings → Secrets and variables → Actions* nastavte:

| Secret | Hodnota |
| --- | --- |
| `SUPABASE_FUNCTIONS_URL` | `https://VAS_PROJECT_REF.supabase.co/functions/v1` |
| `ENGINE_SECRET` | stejné tajemství jako v kroku 2 |
| `SUPABASE_DB_URL` | connection string (*Project Settings → Database → Session pooler*) |
| `BACKUP_PASSPHRASE` | doporučeno – záloha se zašifruje (`gpg --decrypt soubor.tar.gz.gpg`) |

Záloha obsahuje osobní údaje (kontakty nálezců, přesné polohy). **Repozitář musí být soukromý.**
Obnova: `psql "$DB_URL" -f roles.sql -f schema.sql -f data.sql`. Fotky ve Storage záloha neobsahuje.

---

## Lokální vývoj

Potřebujete Docker.

```bash
npm install
npm run db:start                       # lokální Supabase (první spuštění stahuje image)
cp .env.example .env.local             # VITE_SUPABASE_URL=http://127.0.0.1:54321 + anon klíč z `npx supabase status`
cp .env.example supabase/functions/.env   # ponechte jen část pro Edge Functions (ENGINE_SECRET, VAPID_*, …)
npm run db:reset                       # migrace + ukázková data
npm run functions:serve                # Edge Functions (nechte běžet)
npm run dev                            # http://localhost:5173
```

Triggery najdou lokální funkce po tomto příkazu (test ho dělá sám):
```sql
insert into app_config values ('functions_url', 'http://kong:8000/functions/v1'), ('engine_secret', 'HODNOTA_ENGINE_SECRET');
```

Ukázkové účty (heslo `holubi123`): `koordinator.praha@holubi.test`, `eva@holubi.test` (Holubí anděl),
`marek@holubi.test` (nováček), `hana@holubi.test` (pečovatelka), `admin@holubi.test`, `nalezce@holubi.test`.

### Testy

```bash
npm run typecheck
ENGINE_SECRET=... npm run test:e2e
```
`tests/e2e.mjs` projde proti běžícímu lokálnímu Supabase celý scénář: nahlášení kritického případu bez účtu →
oznámení dobrovolníkům v okruhu → převzetí → zabezpečení → ošetření šňůrkáče s fotkami → ověření koordinátorem →
Zrnka a odznak Rozmotávač → vypuštění s letovou kartou → poděkování od nálezce. K tomu kontroluje RLS (kdo co
nevidí a nezapíše), eskalaci, duplicity, rate limit a `health-stats`.
Test po sobě neuklízí rate limit ani eskalované ukázkové případy – před dalším ručním zkoušením pusťte `npm run db:reset`.

## Zrnka a pírka

| Čin | Zrnka | Kdo ověřuje |
| --- | --- | --- |
| Ověřené nahlášení | 5 | ten, kdo případ ověří nebo převezme |
| Převzetí a příjezd | 5 | druhá osoba |
| Zabezpečení do krabice | 10 | druhá osoba |
| Převoz | 15 + 1 za každé 2 km (max +15) | přebírající potvrzením předávky |
| Ošetření šňůrkáče (fotka před/po) | 20 | koordinátor |
| Vrácení mláděte do hnízda | 20 | koordinátor |
| Den péče | 5 (max 10 dní na případ) | druhá osoba |
| Vypuštění | 25 | druhá osoba |
| Opeřené mládě správně ponecháno rodičům | 15 | koordinátor |
| Mentorství | 15 | uděluje koordinátor |
| Směna / úklid / výměna vajec v holubníku | 10 (sčítání 5) | druhá osoba |
| Poděkování od nálezce | 3 (jednou na případ) | automaticky |

Denní strop je 100 Zrnek. Žádná Zrnka nejsou za duplicitní případy, za případ označený koordinátorem jako
„bez odměny“ (např. odnesení zdravého opeřeného mláděte) ani za vlastní případ, který neověřil nikdo jiný.
Tituly: Pírko 0 · Holoubě 50 · Mladý letec 150 · Strážce 350 · Ochránce hejna 700 · Vrchní strážce 1200 ·
Holubí anděl 2000 · Legenda hejna 3500. Odznaky nikdy nemění přístup k přesným polohám – ten se řídí jen rolí
a účastí na případu. Pravidla jsou v `supabase/functions/_shared/rules.ts`, definice odznaků v migraci
`…_reference_data.sql`.

## Limity free tarifů a co s nimi

- **Supabase Storage 1 GB** ≈ 3 000 fotek po 300 kB + náhledy. Při 80 % přijde adminům upozornění.
- **Supabase Edge Functions** 500 000 volání měsíčně; cron po 5 minutách jich spotřebuje asi 9 000.
- **Nominatim** je sdílená služba: aplikace posílá nejvýš 1 dotaz za sekundu, jen při nahlášení, a výsledky cachuje.
  Při větším provozu přejděte na vlastní geokodér.
- **Dlaždice OSM** se cachují v service workeru; pro velký provoz zvažte vlastního poskytovatele dlaždic.

## Přesun backendu jinam (Cloudflare Workers + D1 + R2)

UI importuje jen `repo` z `src/data`. Stačí napsat novou implementaci rozhraní `Repository`
(`src/data/repository.ts`) a přepnout ji v `src/data/index.ts`. Schéma používá text + `CHECK` místo
Postgres výčtů, pravidla hry jsou čistý TypeScript bez závislostí (`_shared/rules.ts`), takže je Worker převezme beze změny.
Co bude potřeba nahradit: RLS (kontroly ve Workeru), Realtime (Durable Objects / SSE) a `pg_cron` (Cron Triggers).

## Bezpečnostní poznámky

- Nouzové kontakty v první pomoci (InOH, dispečink záchranných stanic) před spuštěním ověřte.
- Aplikace nediagnostikuje. Texty používají „podezření na…“ a vždy odkazují na veterináře.
- Hodnocení a označení „nedoporučeno“ u skutečných zařízení jsou citlivá – označení nastavuje jen koordinátor.

## Známá omezení první verze

- Nahlášení přijímá **fotky, ne video** (úložiště free tarifu by video rychle zaplnilo).
- Rozmazání SPZ je ruční (ťuknutím do fotky); automaticky se rozmazávají jen obličeje a jen v prohlížečích s `FaceDetector`.
- Žádost o převoz míří na dobrovolníky; výběr konkrétního zařízení jako cíle převozu v UI zatím není (databáze ho umí).
- Odznak „Nikdy nezapadne“ a několik komunitních odznaků uděluje koordinátor ručně.
- Workflow v `.github/workflows/` fungují až v kořeni vlastního repozitáře aplikace.
