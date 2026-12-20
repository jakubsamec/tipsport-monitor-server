// Sdílené prvky „Zrnka a pírka": miska zrní a letová karta.
import { useId } from "react";
import { Link } from "react-router-dom";
import type { FlightCard } from "@/data/types";
import { fmtDate } from "@/lib/labels";
import { Icon } from "@/ui";

/** Miska, která se plní zrním podle průběhu k dalšímu titulu (0–1). */
export function GrainBowl({ progress, size = 120 }: { progress: number; size?: number }) {
  const id = useId().replace(/:/g, "");
  const p = Math.max(0, Math.min(1, progress));
  // hladina zrní: 0 → dno misky (y=62), 1 → kopeček nad okrajem (y=26)
  const level = 62 - p * 36;
  const grains: [number, number][] = [];
  for (let row = 0; row < 9; row++) for (let col = 0; col < 13; col++) grains.push([8 + col * 7 + (row % 2) * 3.5, 22 + row * 5.5]);
  return (
    <svg viewBox="0 0 100 80" width={size} height={size * 0.8} role="img" aria-label={`Miska zrní plná z ${Math.round(p * 100)} %`}>
      <defs>
        <clipPath id={`b${id}`}>
          {/* vnitřek misky + kopeček */}
          <path d="M10 36h80c0 20-16 34-40 34S10 56 10 36Zm6 0c8-16 60-16 68 0Z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#b${id})`}>
        <rect x="0" y={level} width="100" height="80" fill="var(--gold)" opacity="0.28" style={{ transition: "y 0.8s ease-out" }} />
        <g style={{ transform: `translateY(${level - 22}px)`, transition: "transform 0.8s ease-out" }}>
          {grains.map(([x, y], i) => (
            <ellipse key={i} cx={x} cy={y} rx="2.6" ry="1.7" fill="var(--gold)" transform={`rotate(${(i * 37) % 180} ${x} ${y})`} />
          ))}
        </g>
      </g>
      <path d="M8 36h84c0 21-17 36-42 36S8 57 8 36Z" fill="none" stroke="var(--dove)" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M38 72h24l3 5H35l3-5Z" fill="var(--dove)" />
    </svg>
  );
}

export function FlightCardItem({ card, compact }: { card: FlightCard; compact?: boolean }) {
  return (
    <article className="overflow-hidden rounded-3xl bg-surface shadow-card">
      {card.photo_url ? (
        <img src={card.photo_url} alt={`Holub ${card.pigeon_name}`} loading="lazy" className="h-40 w-full object-cover" />
      ) : (
        <div className="grid h-24 place-items-center bg-primary-soft text-primary-strong"><Icon name="feather" size={40} /></div>
      )}
      <div className="space-y-1.5 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="truncate text-lg font-bold">{card.pigeon_name}</h3>
          <span className="shrink-0 text-sm text-muted">{fmtDate(card.released_at)}</span>
        </div>
        {card.story && <p className={compact ? "line-clamp-3 text-[0.9375rem]" : "text-[0.9375rem]"}>{card.story}</p>}
        <div className="flex items-center justify-between gap-2 pt-1 text-sm">
          {card.rescuer_name ? <Link to={`/profil/${card.rescuer_id}`} className="truncate font-semibold text-primary-strong">Vypustil(a) {card.rescuer_name}</Link> : <span />}
          <Link to={`/pripad/${card.case_id}`} className="shrink-0 text-muted underline">Příběh případu</Link>
        </div>
      </div>
    </article>
  );
}
