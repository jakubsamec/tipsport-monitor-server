import type { ReactNode } from "react";
import type { CasePublic } from "@/data/types";
import { repo } from "@/data";
import { Card, Icon, StatusBadge, UrgencyBadge } from "@/ui";
import { TYPE_LABEL, timeAgo } from "@/lib/labels";

export function CaseThumb({ c, size = 64 }: { c: Pick<CasePublic, "thumb_path" | "urgency">; size?: number }) {
  if (c.thumb_path) {
    return <img src={repo.publicPhotoUrl(c.thumb_path)} alt="" loading="lazy" className="shrink-0 rounded-2xl object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span className="grid shrink-0 place-items-center rounded-2xl bg-surface-2 text-dove" style={{ width: size, height: size }}>
      <Icon name="bird" size={size * 0.45} />
    </span>
  );
}

/** Karta případu do seznamů. */
export function CaseCard({ c, extra, distance }: { c: CasePublic; extra?: ReactNode; distance?: string | null }) {
  return (
    <Card to={`/pripad/${c.id}`}>
      <div className="flex gap-3">
        <CaseThumb c={c} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-lg leading-tight font-bold">{TYPE_LABEL[c.type]}</h3>
            <span className="shrink-0 text-sm text-muted">{timeAgo(c.created_at)}</span>
          </div>
          <p className="truncate text-[0.9375rem] text-muted">
            {c.public_address ?? "Poloha na mapě"}{distance ? ` · ${distance}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <UrgencyBadge urgency={c.urgency} />
            <StatusBadge status={c.status} />
            {c.escalation_level > 0 && !c.assigned_to && <span className="rounded-full bg-critical-soft px-2.5 py-1 text-sm font-bold text-critical">Čeká dlouho</span>}
          </div>
          {c.assignee_name && <p className="truncate text-sm text-muted">Má ho: {c.assignee_name}</p>}
        </div>
      </div>
      {extra}
    </Card>
  );
}
