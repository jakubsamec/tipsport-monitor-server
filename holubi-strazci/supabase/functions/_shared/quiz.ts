// Kvíz první pomoci. Otázky čte frontend, správnost vyhodnocuje server (badge-engine).
export interface QuizQuestion { q: string; options: string[]; correct: number; why: string }

export const QUIZ_PASS = 7;

export const QUIZ: QuizQuestion[] = [
  { q: "Našli jste holuba, který nelétá. Co uděláte jako první?",
    options: ["Dám mu napít a nakrmím ho", "Přikryju ho látkou, dám do větrané krabice, do tmy a klidu", "Nechám ho být, poradí si"],
    correct: 1, why: "Tma a klid snižují stres. Jídlo ani vodu nedávejte – oslabený pták se může udusit." },
  { q: "Holub má kolem prstů zarostlou nit. Jak postupovat?",
    options: ["Nit rychle strhnu", "Zarostlou nit netahám – patří do rukou vyškoleného dobrovolníka nebo veterináře", "Ustřihnu prst, ať netrpí"],
    correct: 1, why: "Tahání zarostlé niti způsobí krvácení a bolest. Oteklé, černé nebo krvácející prsty patří veterináři." },
  { q: "Na zemi sedí opeřené mládě, vypadá zdravě a rodiče jsou poblíž.",
    options: ["Odnesu ho domů", "Pozoruji z dálky – rodiče ho krmí", "Dám ho do krabice a zavolám policii"],
    correct: 1, why: "Opeřená mláďata se učí létat na zemi. Odnesení zdravého mláděte mu ubližuje." },
  { q: "Holuba napadla kočka, ale nevidíte žádné zranění.",
    options: ["Je v pořádku, pustím ho", "Potřebuje veterináře ještě tentýž den", "Stačí ho týden pozorovat"],
    correct: 1, why: "Kočičí sliny obsahují bakterie, které bez antibiotik ptáka zabijí do 48 hodin – i při drobném škrábnutí." },
  { q: "Holub narazil do skla a je omráčený.",
    options: ["Tmavá krabice na 2 hodiny, pak zkusit vypustit", "Polít studenou vodou", "Vyhodit do vzduchu, ať se rozletí"],
    correct: 0, why: "Po otřesu potřebuje klid a tmu. Pokud po 2 hodinách neodletí, potřebuje pomoc." },
  { q: "Holub visí v síti ve třetím patře.",
    options: ["Vylezu za ním po římse", "Nelezu – fotím, kontaktuji majitele budovy a hlásím případ", "Hodím po síti kámen"],
    correct: 1, why: "Vaše bezpečnost je první. Pomůže majitel budovy, hasiči nebo zkušení dobrovolníci." },
  { q: "Holub má žluté povlaky v zobáku a těžce dýchá. Co platí?",
    options: ["Je to jistě trichomoniáza, koupím lék", "Jde o podezření na nemoc: izolovat od jiných ptáků, umýt si ruce, předat odborníkovi", "Nic mu není"],
    correct: 1, why: "Aplikace ani dobrovolník nediagnostikuje. Říkáme „podezření na…“ a předáváme veterináři." },
  { q: "Neopeřené mládě vypadlo z hnízda a hnízdo je na dosah.",
    options: ["Vrátím ho do hnízda – rodiče ho přijmou", "Rodiče ho po dotyku člověka odmítnou", "Nechám ho na zemi"],
    correct: 0, why: "Holubi mají slabý čich a mládě po dotyku neodmítnou. Vrácení do hnízda je nejlepší pomoc." },
];
