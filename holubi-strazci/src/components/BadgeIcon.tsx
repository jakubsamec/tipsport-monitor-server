// Odznaky jako inline SVG: kulatý medailon s pírkem, barva podle stupně, uvnitř ručně kreslený glyf.
import { useId } from "react";

type Tier = "bronze" | "silver" | "gold" | "platinum";

/** Glyfy 24×24, kreslené čarou. */
export const BADGE_GLYPHS: Record<string, string> = {
  grain: "M12 4c3 2.500 4 6 4 9a4 4 0 0 1-8 0c0-3 1-6.500 4-9ZM12 9.500v7",
  backpack: "M8.500 8V7a3.500 3.500 0 0 1 7 0v1M6.500 10a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v8.500a1.500 1.500 0 0 1-1.500 1.500h-8a1.500 1.500 0 0 1-1.500-1.500V10ZM9.500 14h5v3h-5v-3Z",
  cross: "M10 5h4v5h5v4h-5v5h-4v-5H5v-4h5V5Z",
  compass: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM15.500 8.500l-2 4.500-5 2.500 2-4.500 5-2.500Z",
  wing: "M4 16c1-6.500 6-10.500 16-10.500-1 3-3 5-6 6 2 0 3.500-.300 5-.800-1.500 3.500-5 5.500-9 5.500-2 0-4-.200-6-.200Z",
  scissors: "M7 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM7 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM9 8.500l11 9M9 15.500l11-9",
  foot: "M12 3.500V12M12 12l-5.500 6.500M12 12v8.500M12 12l5.500 6.500",
  nest: "M4 12h16c0 4-3.500 7-8 7s-8-3-8-7ZM8.500 12a3.500 3.500 0 0 1 7 0M7 15.500l2.500.800M17 15.500l-2.500.800",
  eye: "M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  chick: "M12 19.500a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM10 12.500h.01M13.500 13.500l3 1-3 1M10.500 7.500l-.500-3M13 7.500l1-2.500",
  moon: "M19.500 14.500a8 8 0 0 1-10-10 8 8 0 1 0 10 10Z",
  sprout: "M12 20.500V12M12 12c0-4-3-6-7-6 0 4 3 6 7 6ZM12 14.500c0-3 2.500-5 6.500-5 0 3-2.500 5-6.500 5Z",
  bolt: "M13 3 5 13.500h6L10 21l9-11h-6V3Z",
  box: "M4 8.500 12 5l8 3.500v7L12 19l-8-3.500v-7ZM4 8.500l8 3.500 8-3.500M12 12v7",
  home: "M4 11.500 12 5l8 6.500V20h-5.500v-5.500h-5V20H4v-8.500Z",
  heart: "M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.300 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10Z",
  hand: "M8 12.500V6.500a1.500 1.500 0 0 1 3 0V11M11 11V5a1.500 1.500 0 0 1 3 0v6M14 11V6.500a1.500 1.500 0 0 1 3 0V14a6 6 0 0 1-6 6c-2.500 0-4-1-5.500-3.500L4 13.500a1.400 1.400 0 0 1 2.400-1.400L8 14",
  car: "M5 16.500V12l1.800-4.500h10.400L19 12v4.500M5 16.500h14M5 16.500v2M19 16.500v2M7.500 13.500h.01M16.500 13.500h.01M5.500 12h13",
  relay: "M4 9h9M10 6l3 3-3 3M20 15h-9M14 12l-3 3 3 3",
  road: "M8 4 5 20M16 4l3 16M12 5v3M12 11v3M12 17v3",
  duo: "M8.500 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM15.500 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 19c0-3 2.500-5 5.500-5s5.500 2 5.500 5M14 14.200c.500-.100 1-.200 1.500-.200 3 0 5.500 2 5.500 5",
  link: "M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1",
  megaphone: "M4 10v4h3l8 4V6l-8 4H4ZM18 9.500a3.500 3.500 0 0 1 0 5M8 14.500 9 19h2",
  egg: "M12 3.500c3.500 0 6.500 5.500 6.500 10a6.500 6.500 0 1 1-13 0c0-4.500 3-10 6.500-10Z",
  loft: "M4 11 12 4l8 7M6 10v10h12V10M12 13a2 2 0 0 1 2 2v2h-4v-2a2 2 0 0 1 2-2Z",
  broom: "M14.500 4 11 11M8 11h6.500l2 9H5l3-9ZM9.500 15v5M12.500 15v5",
  tally: "M6 6v12M10 6v12M14 6v12M18 6v12M4 15.500 20 8.500",
  camera: "M4 8.500A1.500 1.500 0 0 1 5.500 7h2l1.500-2h6l1.500 2h2A1.500 1.500 0 0 1 20 8.500v9a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500v-9ZM12 16a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z",
  shield: "M12 3.500 5 6v5.500c0 4.500 3 7.800 7 9 4-1.200 7-4.500 7-9V6l-7-2.500ZM9 12l2.200 2.200L15.500 10",
  star: "M12 4l2.400 5 5.500.700-4 3.800 1 5.500-4.900-2.700L7.100 19l1-5.500-4-3.800 5.500-.700L12 4Z",
  drop: "M12 3.500c3.500 4 6 7 6 10.500a6 6 0 0 1-12 0c0-3.500 2.500-6.500 6-10.500Z",
  storm: "M7 15a4 4 0 0 1 .500-8 5 5 0 0 1 9.500 1 3.500 3.500 0 0 1 0 7M12.500 12l-2 4h3l-2 4",
  dove: "M4 14.500c0-4.500 3.500-8 8-8 1.800 0 3 .700 4 1.800L20 8l-2.300 2.500c.200.800.300 1.600.300 2.500a6.500 6.500 0 0 1-6.500 6.500H6.500L4 21.500M15.200 9.500h.01M6.500 14.500c2 .500 4.500-.500 6-2.500",
  feather: "M19.500 4.500c-6-1-12 3-12.500 10l-2.500 5M7 14.500c4 .500 9-2 12.500-10M9.500 10.500l5 .500M8 13.500l4 .300",
  cloak: "M12 4a3 3 0 0 1 3 3c0 1-.500 2-1 2.500 3 1 4.500 5 5 10.500H5c.500-5.500 2-9.500 5-10.500-.500-.500-1-1.500-1-2.500a3 3 0 0 1 3-3ZM12 10v10",
  flock: "M3 10c2-1.500 3.500-1.500 5 0 1.500-1.500 3-1.500 5 0M11 16c2-1.500 3.500-1.500 5 0 1.500-1.500 3-1.500 5 0M13 6c1.200-1 2.300-1 3.500 0 1.200-1 2.300-1 3.500 0",
};

const TIER_VAR: Record<Tier, string> = { bronze: "var(--bronze)", silver: "var(--silver)", gold: "var(--gold)", platinum: "var(--platinum)" };

interface Props { icon: string; tier: Tier; earned?: boolean; size?: number; className?: string }

export function BadgeIcon({ icon, tier, earned = true, size = 64, className }: Props) {
  const id = useId().replace(/:/g, "");
  const base = earned ? TIER_VAR[tier] : "var(--line)";
  const glyph = BADGE_GLYPHS[icon] ?? BADGE_GLYPHS.feather;
  const ink = earned ? "#fff" : "var(--muted)";
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          {earned && tier === "platinum" ? (
            <>
              <stop offset="0" stopColor="var(--platinum)" />
              <stop offset="0.55" stopColor="var(--dove)" />
              <stop offset="1" stopColor="var(--accent)" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor={base} />
              <stop offset="1" stopColor={base} stopOpacity={earned ? 0.78 : 1} />
            </>
          )}
        </linearGradient>
      </defs>
      {/* pírko vykukující zpoza medailonu */}
      <path d="M46 44c7 3 11 9 12 16-7 0-13-3-17-9l5-7Z" fill={base} opacity={earned ? 0.55 : 0.6} />
      <path d="M47 47l8 10" stroke={earned ? "#fff" : "var(--surface)"} strokeOpacity="0.7" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="30" cy="30" r="27" fill={`url(#g${id})`} />
      <circle cx="30" cy="30" r="22.500" fill="none" stroke={ink} strokeOpacity={earned ? 0.45 : 0.35} strokeWidth="1.300" strokeDasharray={earned ? undefined : "2 3"} />
      {icon === "hundred" ? (
        <text x="30" y="36" textAnchor="middle" fontSize="16" fontWeight="800" fill={ink} fontFamily="inherit">100</text>
      ) : (
        <g transform="translate(15.6 15.6) scale(1.2)" fill="none" stroke={ink} strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round">
          <path d={glyph} />
        </g>
      )}
    </svg>
  );
}
