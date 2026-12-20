import { Link } from "react-router-dom";
import { CONTACTS, type FirstAidTopic } from "@/content/firstAid";
import { Icon, cx } from "@/ui";

/** Kompaktní okamžité instrukce (souhrn hlášení, sledování). */
export function FirstAidBlock({ topic, compact }: { topic: FirstAidTopic; compact?: boolean }) {
  const steps = compact ? topic.steps.slice(0, 3) : topic.steps;
  return (
    <div className="space-y-3 rounded-3xl bg-surface p-4 shadow-card">
      <div className="flex items-center gap-3">
        <span className={cx("grid size-11 shrink-0 place-items-center rounded-2xl", topic.tone === "danger" ? "bg-critical-soft text-critical" : "bg-primary-soft text-primary-strong")}>
          <Icon name={topic.icon} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-wide text-muted uppercase">Co udělat hned</p>
          <h3 className="text-lg leading-tight font-bold">{topic.title}</h3>
        </div>
      </div>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-on-primary">{i + 1}</span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
      <p className="flex gap-2 rounded-2xl bg-critical-soft p-3 text-[0.9375rem] font-semibold">
        <Icon name="close" size={20} className="mt-0.5 shrink-0 text-critical" />{topic.dont[0]}
      </p>
      {topic.vet && <p className="text-[0.9375rem] text-muted">{topic.vet}</p>}
      <Link to={`/prvni-pomoc/${topic.slug}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary-strong">
        Celý postup<Icon name="chevron" size={18} />
      </Link>
    </div>
  );
}

export function EmergencyContacts() {
  return (
    <div className="grid gap-3">
      {CONTACTS.map((c) => (
        <a key={c.tel} href={`tel:${c.tel}`} className="flex min-h-16 items-center gap-3 rounded-3xl bg-surface p-4 shadow-card active:scale-[0.99]">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-on-primary"><Icon name="phone" /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{c.name}</span>
            <span className="tabular block text-lg font-bold text-primary-strong">{c.phone}</span>
            <span className="block truncate text-sm text-muted">{c.note}</span>
          </span>
        </a>
      ))}
    </div>
  );
}
