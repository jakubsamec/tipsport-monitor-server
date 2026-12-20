import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { repo } from "@/data";
import type { Member, Role, Skill } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { AVAILABILITY_LABEL, EQUIPMENT_LABEL, ROLE_LABEL, SKILL_LABEL } from "@/lib/labels";
import { titleFor } from "@shared/rules.ts";
import { Avatar, Button, Card, Chip, Empty, Field, Loading, Notice, Page, ProgressBar, Section, Select, Sheet, Toggle, cx, useAction, useAsync } from "@/ui";

const ASSIGNABLE: Role[] = ["volunteer", "caregiver", "loft_manager", "vet"];

function MemberCard({ m, onManage }: { m: Member; onManage?: () => void }) {
  const s = m.skills;
  const free = s ? Math.max(0, s.care_capacity - s.care_current) : 0;
  return (
    <Card className="space-y-2.5">
      <div className="flex items-center gap-3">
        <Link to={`/profil/${m.id}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={m.display_name} url={m.avatar_url} />
          <span className="min-w-0">
            <span className="block truncate font-bold">{m.display_name}</span>
            <span className="block truncate text-sm text-muted">{ROLE_LABEL[m.role]} · {titleFor(m.zrnka).current.name}</span>
          </span>
        </Link>
        {s?.stop_status && <span className="shrink-0 rounded-full bg-urgent-soft px-2.5 py-1 text-sm font-bold text-urgent">Stop-stav</span>}
        {onManage && <Button variant="secondary" size="sm" onClick={onManage}>Spravovat</Button>}
      </div>
      {s?.stop_status && s.stop_note && <p className="text-sm text-muted">{s.stop_note}</p>}
      {s && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {s.skills.map((k) => <span key={k} className="rounded-full bg-primary-soft px-2.5 py-1 text-sm font-semibold text-primary-strong">{SKILL_LABEL[k]}</span>)}
            {s.equipment.map((k) => <span key={k} className="rounded-full bg-surface-2 px-2.5 py-1 text-sm text-muted">{EQUIPMENT_LABEL[k]}</span>)}
          </div>
          <p className="text-sm text-muted">Dostupnost: <span className="font-semibold text-ink">{AVAILABILITY_LABEL[s.availability]}</span></p>
          {s.care_capacity > 0 && (
            <div className="space-y-1">
              <div className="tabular flex justify-between text-sm">
                <span className="text-muted">V péči {s.care_current} z {s.care_capacity}</span>
                <span className={cx("font-bold", free > 0 && !s.stop_status ? "text-primary-strong" : "text-muted")}>{free > 0 && !s.stop_status ? `volno ${free}` : "plno"}</span>
              </div>
              <ProgressBar value={s.care_current / s.care_capacity} tone={free === 0 ? "gold" : "primary"} />
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export default function VolunteersScreen() {
  const { profile, isHelper, isStaff, loading } = useAuth();
  const act = useAction();
  const [region, setRegion] = useState<string | null>(null);
  const [skill, setSkill] = useState<Skill | null>(null);
  const [onlyFree, setOnlyFree] = useState(false);
  const [manage, setManage] = useState<Member | null>(null);
  const [role, setRole] = useState<Role>("volunteer");
  const [verified, setVerified] = useState(true);
  const effRegion = region ?? profile?.region ?? "";

  const q = useAsync(async () => (isHelper ? { members: await repo.listMembers({ region: effRegion || null }), regions: await repo.listRegions() } : null), [isHelper, effRegion]);

  const { pending, list, freeTotal } = useMemo(() => {
    const all = q.data?.members ?? [];
    const pending = all.filter((m) => !m.is_verified && m.role !== "coordinator" && m.role !== "admin");
    let list = all.filter((m) => !pending.includes(m));
    if (skill) list = list.filter((m) => m.skills?.skills.includes(skill));
    if (onlyFree) list = list.filter((m) => m.skills && !m.skills.stop_status && m.skills.care_capacity > m.skills.care_current);
    const freeTotal = all.reduce((s, m) => s + (m.skills && !m.skills.stop_status ? Math.max(0, m.skills.care_capacity - m.skills.care_current) : 0), 0);
    return { pending, list, freeTotal };
  }, [q.data, skill, onlyFree]);

  if (loading) return <Page title="Dobrovolníci a kapacity" back><Loading /></Page>;
  if (!isHelper) {
    return (
      <Page title="Dobrovolníci a kapacity" back>
        <Empty icon="users" title="Jen pro ověřené členy"
          action={<Link to={profile ? "/profil/upravit" : "/prihlaseni"}><Button>{profile ? "Doplnit profil" : "Přihlásit se"}</Button></Link>}>
          Přehled dobrovolníků a volných míst v péči vidí jen ověření členové hejna. Vyplňte dovednosti a koordinátor vás ověří.
        </Empty>
      </Page>
    );
  }
  const openManage = (m: Member) => { setManage(m); setRole(ASSIGNABLE.includes(m.role) ? m.role : "volunteer"); setVerified(true); };

  return (
    <Page title="Dobrovolníci a kapacity" back subtitle={q.data ? `Volných míst v péči: ${freeTotal}` : undefined}>
      <Select value={effRegion} onChange={(e) => setRegion(e.target.value)} aria-label="Region">
        <option value="">Všechny regiony</option>
        {q.data?.regions.map((r) => <option key={r.slug} value={r.slug}>{r.name_cs}</option>)}
      </Select>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip active={onlyFree} onClick={() => setOnlyFree(!onlyFree)} icon="box">Volná kapacita</Chip>
        {(Object.keys(SKILL_LABEL) as Skill[]).map((s) => <Chip key={s} active={skill === s} onClick={() => setSkill(skill === s ? null : s)}>{SKILL_LABEL[s]}</Chip>)}
      </div>

      {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <Notice tone="warn" title="Nepodařilo se načíst">{q.error}</Notice> : (
        <>
          {isStaff && pending.length > 0 && (
            <Section title={`Čekají na ověření · ${pending.length}`}>
              <div className="space-y-3">{pending.map((m) => <MemberCard key={m.id} m={m} onManage={() => openManage(m)} />)}</div>
            </Section>
          )}
          <Section title={`Členové · ${list.length}`}>
            {list.length === 0 ? <Empty icon="users" title="Nikdo neodpovídá filtru">Zkuste zrušit filtr nebo vybrat jiný region.</Empty>
              : <div className="space-y-3">{list.map((m) => <MemberCard key={m.id} m={m} onManage={isStaff && m.role !== "coordinator" && m.role !== "admin" ? () => openManage(m) : undefined} />)}</div>}
          </Section>
        </>
      )}

      <Sheet open={!!manage} onClose={() => setManage(null)} title={manage?.display_name}
        footer={<Button block busy={act.busy} onClick={async () => {
          if (manage && await act.run(() => repo.setMember(manage.id, verified ? role : manage.role, verified), verified ? "Člen ověřen" : "Ověření odebráno")) { setManage(null); await q.reload(); }
        }}>Uložit</Button>}>
        <Field label="Role">
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ASSIGNABLE.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
        </Field>
        <Toggle checked={verified} onChange={setVerified} label="Ověřený člen" hint="Ověření členové smí přebírat případy a po převzetí vidí přesnou polohu a kontakt nálezce." />
        {!manage?.region && <Notice tone="warn">Člen nemá vyplněný region. Ověřit ho může jen admin – poproste ho, ať si region doplní v profilu.</Notice>}
      </Sheet>
    </Page>
  );
}
