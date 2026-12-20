import type { CaseStatus } from "@/data/types";
import { Icon, cx } from "@/ui";

const STAGES = ["Nahlášeno", "Převzato", "V bezpečí", "V péči", "Na svobodě"];
const STAGE_OF: Record<CaseStatus, number> = {
  new: 0, verified: 0, claimed: 1, en_route: 1, secured: 2, handed_over: 2, in_care: 3, in_treatment: 3,
  ready_for_release: 3, released: 4, treated_on_site: 4, not_saved: -1, unconfirmed: -1,
};

/** Zjednodušený průběh životního cyklu v pěti krocích. */
export function StatusProgress({ status }: { status: CaseStatus }) {
  const at = STAGE_OF[status];
  if (at < 0) return null;
  return (
    <ol className="flex items-start" aria-label="Průběh případu">
      {STAGES.map((s, i) => (
        <li key={s} className="relative flex flex-1 flex-col items-center gap-1 text-center">
          {i > 0 && <span className={cx("absolute top-3.5 right-1/2 h-1 w-full -translate-y-1/2", i <= at ? "bg-primary" : "bg-surface-2")} />}
          <span className={cx("relative z-10 grid size-7 place-items-center rounded-full border-2 text-xs font-bold",
            i < at || at === 4 ? "border-primary bg-primary text-on-primary" : i === at ? "border-primary bg-surface text-primary-strong ring-4 ring-primary-soft" : "border-line bg-surface text-muted")}>
            {i < at || at === 4 ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
          </span>
          <span className={cx("px-0.5 text-[0.6875rem] leading-tight font-semibold", i <= at ? "text-ink" : "text-muted")}>{s}</span>
        </li>
      ))}
    </ol>
  );
}
