// Průvodce první pomocí. Vše je součástí aplikace – funguje i bez signálu.
// Aplikace nediagnostikuje: mluvíme o „podezření na…" a vždy předáváme odborníkovi.
import type { CaseType } from "@/data/types";
import type { IconName } from "@/ui/icons";

export interface FirstAidTopic {
  slug: string;
  title: string;
  /** jedna věta pro seznam a pro souhrn hlášení */
  short: string;
  icon: IconName;
  tone: "danger" | "warn" | "info";
  steps: string[];
  dont: string[];
  /** kdy je nutný veterinář */
  vet?: string;
  sections?: { title: string; items: string[] }[];
  templates?: { title: string; text: string }[];
}

export const CONTACTS = [
  { name: "InOH – pomoc holubům", phone: "+420 705 204 206", tel: "+420705204206", note: "Poradna a pomoc s holuby v nouzi" },
  { name: "Dispečink záchranných stanic", phone: "774 155 155", tel: "+420774155155", note: "Zvíře v nouzi – celá ČR" },
] as const;

export const TOPICS: FirstAidTopic[] = [
  {
    slug: "zraneny",
    title: "Nelétá nebo je zraněný",
    short: "Přikryjte ho látkou, dejte do větrané krabice, do tmy a klidu. Nedávejte jídlo ani vodu.",
    icon: "box",
    tone: "warn",
    steps: [
      "Přistupujte pomalu a zezadu. Přehoďte přes holuba látku (tričko, šátek, ručník).",
      "Uchopte ho oběma rukama přes křídla, jemně, ale jistě.",
      "Vložte ho do krabice s otvory pro vzduch. Na dno dejte látku nebo papírovou utěrku.",
      "Krabici zavřete a dejte na tiché, tmavé a teplé místo. Tma holuba uklidní.",
      "Nahlaste případ a počkejte na dobrovolníka.",
    ],
    dont: [
      "Nedávejte jídlo ani vodu – oslabený pták se může udusit.",
      "Nenechávejte krabici na slunci, v průvanu ani u dětí a zvířat.",
      "Nezkoušejte, jestli poletí, vyhazováním do vzduchu.",
    ],
    vet: "Svěšené křídlo, otevřená rána nebo neschopnost stát patří do rukou veterináře.",
  },
  {
    slug: "snurkac",
    title: "Šňůrkáč – zamotané nohy",
    short: "Zarostlou nit netahejte. Lehké zamotání řeší jen vyškolený dobrovolník, oteklé nebo černé prsty veterinář.",
    icon: "scissors",
    tone: "warn",
    steps: [
      "Vyfoťte nohy zblízka – fotka pomůže odhadnout, kdo má přijet.",
      "Pokud jde holub chytit, dejte ho do krabice (viz „Nelétá nebo je zraněný“).",
      "Pokud chytit nejde, zapamatujte si místo a čas, kdy se tam zdržuje, a nahlaste ho.",
      "Lehké, volné zamotání rozstříhá na místě jen vyškolený dobrovolník s nůžkami a pinzetou.",
    ],
    dont: [
      "Zarostlou nit nikdy netahejte – způsobíte krvácení a bolest.",
      "Nestříhejte nic naslepo, vlas bývá zaříznutý hluboko pod kůží.",
      "Nehoňte holuba, který létá – jen ho vyplašíte z místa, kde ho lze odchytit.",
    ],
    vet: "Oteklé, černé nebo krvácející prsty = veterinář. Na místě se neošetřují.",
  },
  {
    slug: "mlade",
    title: "Mládě na zemi",
    short: "Opeřené mládě pozorujte z dálky – rodiče ho krmí. Neopeřené nebo zraněné patří do krabice a potřebuje pomoc.",
    icon: "egg",
    tone: "info",
    steps: [
      "Nejdřív se podívejte: je opeřené, nebo holé (se žlutým chmýřím)?",
      "Opeřené a nezraněné: nechte ho být a pozorujte z dálky aspoň hodinu. Rodiče ho krmí i na zemi.",
      "Hrozí-li mu auto, pes nebo kočka, přeneste ho o pár metrů na bezpečnější místo – ne domů.",
      "Neopeřené, studené nebo zraněné: dejte ho do krabice vystlané látkou, do tepla, a hned nahlaste.",
      "Je-li hnízdo na dosah a mládě není zraněné, vraťte ho do hnízda. Rodiče ho po dotyku neodmítnou.",
    ],
    dont: [
      "Neodnášejte zdravé opeřené mládě – bereme ho rodičům.",
      "Nekrmte ho a nedávejte mu vodu ani mléko.",
      "Nelezte k hnízdu po římse ani po žebříku bez jištění.",
    ],
    sections: [
      { title: "Jak poznat opeřené mládě", items: ["Má peří na těle i křídlech, může mít zbytky žlutého chmýří.", "Stojí, chodí, poskakuje, zkouší mávat.", "Zobák má delší a měkčí než dospělý holub."] },
      { title: "Vrácení do hnízda", items: ["Jen pokud je hnízdo bezpečně na dosah.", "Mládě zahřejte v dlaních, položte ho doprostřed hnízda.", "Odejděte a z dálky zkontrolujte, že se rodiče vrátili."] },
    ],
    vet: "Holé, studené, krvácející nebo apatické mládě potřebuje pomoc ihned.",
  },
  {
    slug: "kocka",
    title: "Krvácení nebo napadení kočkou",
    short: "Dejte ho do krabice a zajistěte veterináře ještě tentýž den – i když zranění není vidět.",
    icon: "alert",
    tone: "danger",
    steps: [
      "Zabezpečte holuba do krabice, do tmy a klidu.",
      "Silně krvácející ránu jemně přitlačte čistou látkou.",
      "Nahlaste případ jako kritický a napište, že šlo o kočku nebo krvácení.",
      "Veterinář musí holuba vidět ještě tentýž den.",
    ],
    dont: [
      "Nepouštějte ho, i když vypadá v pořádku.",
      "Nedezinfikujte rány lihem ani peroxidem.",
      "Nedávejte jídlo ani vodu.",
    ],
    vet: "Po kontaktu s kočkou vždy veterinář tentýž den. Kočičí sliny jsou pro ptáky nebezpečné i při drobném škrábnutí.",
  },
  {
    slug: "sklo",
    title: "Náraz do skla",
    short: "Tmavá krabice na 2 hodiny. Pak ji venku otevřete – pokud neodletí, potřebuje pomoc.",
    icon: "clock",
    tone: "warn",
    steps: [
      "Omráčeného holuba zvedněte přes látku a dejte do krabice s otvory.",
      "Krabici zavřete a nechte 2 hodiny v klidu, tmě a teple.",
      "Po 2 hodinách krabici otevřete venku, na bezpečném místě blízko nálezu.",
      "Neodletí-li, nahlaste případ – může jít o podezření na vážnější zranění.",
    ],
    dont: [
      "Nepolévejte ho vodou a nekřísejte ho.",
      "Nevyhazujte ho do vzduchu.",
      "Neotvírejte krabici každých pár minut – ruší to.",
    ],
    vet: "Krev ze zobáku, křeče nebo nakloněná hlava = veterinář.",
  },
  {
    slug: "nemocny",
    title: "Vypadá nemocně",
    short: "Jde jen o podezření na nemoc. Izolujte ho od jiných ptáků, umyjte si ruce a předejte odborníkovi.",
    icon: "cross",
    tone: "warn",
    steps: [
      "Příznaky, kterých si všimněte: žluté povlaky v zobáku, zkroucený krk, točení dokola, těžké dýchání, načepýřené peří, apatie.",
      "Dejte ho do samostatné krabice – nikdy k jiným ptákům.",
      "Po každém kontaktu si důkladně umyjte ruce mýdlem.",
      "Nahlaste případ a popište, co vidíte. Diagnózu stanoví až veterinář.",
    ],
    dont: [
      "Nediagnostikujte a nepodávejte léky „pro jistotu“.",
      "Nenoste ho k domácím ptákům ani do voliéry.",
      "Nekrmte ho násilím.",
    ],
    vet: "Nemocný holub patří k veterináři nebo zkušenému pečovateli s karanténou.",
  },
  {
    slug: "uvezneny",
    title: "Uvězněný v síti nebo budově",
    short: "Nelezte za ním. Foťte, kontaktujte majitele budovy a nahlaste případ.",
    icon: "shield",
    tone: "danger",
    steps: [
      "Vaše bezpečnost je první. Nelezte na římsy, střechy ani lešení.",
      "Vyfoťte holuba, síť i celou budovu s číslem popisným.",
      "Zkuste zastihnout majitele, správce nebo recepci budovy a požádejte o přístup.",
      "Nahlaste případ jako kritický. Dobrovolníci se domluví s majitelem nebo s hasiči.",
      "Pokud majitel odmítá pomoci, použijte šablony níže.",
    ],
    dont: [
      "Nelezte za ním bez jištění.",
      "Nestrhávejte síť násilím – holub může spadnout.",
      "Neházejte po síti žádné předměty.",
    ],
    templates: [
      {
        title: "Policie ČR – linka 158",
        text: "Dobrý den, oznamuji podezření na týrání zvířete. Na adrese [ADRESA] je v síti / v budově uvězněný živý holub, který se nemůže sám vyprostit a hrozí mu smrt vyčerpáním. Majitel nebo správce objektu [JMÉNO, pokud znáte] odmítá umožnit vyproštění / není k zastižení. Žádám o součinnost při zajištění přístupu. Fotodokumentaci mám k dispozici. Jméno a telefon: [VAŠE ÚDAJE].",
      },
      {
        title: "Státní veterinární správa (SVS)",
        text: "Dobrý den, podávám podnět k prošetření. Na objektu [ADRESA] jsou instalovány sítě / hroty v takovém stavu, že se v nich opakovaně zachytávají a hynou ptáci. Dne [DATUM] zde byl uvězněn živý holub (fotodokumentace v příloze). Žádám o prověření, zda nedochází k porušení zákona č. 246/1992 Sb., na ochranu zvířat proti týrání, a o uložení nápravy majiteli objektu. S pozdravem [JMÉNO, KONTAKT].",
      },
    ],
  },
];

const BY_TYPE: Record<CaseType, string> = {
  injured: "zraneny", string_foot: "snurkac", nestling: "mlade", fledgling: "mlade", trapped: "uvezneny",
  sick: "nemocny", window_strike: "sklo", cat_attack: "kocka", other: "zraneny",
};

export const topicBySlug = (slug: string) => TOPICS.find((t) => t.slug === slug) ?? null;

/** Okamžité instrukce pro daný typ případu. */
export function firstAidFor(type: CaseType): FirstAidTopic {
  return topicBySlug(BY_TYPE[type]) ?? TOPICS[0];
}
