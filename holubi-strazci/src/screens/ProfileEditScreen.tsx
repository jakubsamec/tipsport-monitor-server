import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { repo } from "@/data";
import type { Availability, Equipment, Skill } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { AVAILABILITY_LABEL, EQUIPMENT_LABEL, SKILL_LABEL } from "@/lib/labels";
import { Button, Card, Chip, Empty, Field, Input, Loading, Notice, Page, Section, Select, Textarea, Toggle, useAction, useAsync } from "@/ui";

function Stepper({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1 font-semibold">{label}</span>
      <Button variant="secondary" size="md" aria-label="Ubrat" onClick={() => onChange(Math.max(0, value - 1))}>−</Button>
      <span className="tabular w-8 text-center text-xl font-bold">{value}</span>
      <Button variant="secondary" size="md" aria-label="Přidat" onClick={() => onChange(Math.min(50, value + 1))}>+</Button>
    </div>
  );
}

export default function ProfileEditScreen() {
  const { user, profile, refreshProfile, loading } = useAuth();
  const nav = useNavigate();
  const act = useAction();
  const q = useAsync(async () => (user ? { regions: await repo.listRegions(), skills: await repo.getSkills(user.id) } : null), [user?.id]);

  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [availability, setAvailability] = useState<Availability>("evenings");
  const [capacity, setCapacity] = useState(0);
  const [current, setCurrent] = useState(0);
  const [stop, setStop] = useState(false);
  const [stopNote, setStopNote] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!profile || !q.data || ready) return;
    setName(profile.display_name === "Nový strážce" ? "" : profile.display_name);
    setRegion(profile.region ?? "");
    setOptIn(profile.opt_in_leaderboard);
    const s = q.data.skills;
    if (s) {
      setSkills(s.skills); setEquipment(s.equipment); setAvailability(s.availability);
      setCapacity(s.care_capacity); setCurrent(s.care_current); setStop(s.stop_status); setStopNote(s.stop_note ?? "");
    }
    setReady(true);
  }, [profile, q.data, ready]);

  if (!user) {
    if (loading) return <Page title="Upravit profil" back><Loading /></Page>;
    return <Page title="Upravit profil" back><Empty icon="user" title="Nejdřív se přihlaste" action={<Link to="/prihlaseni"><Button>Přihlásit se</Button></Link>} /></Page>;
  }
  if (!ready) return <Page title="Upravit profil" back><Loading /></Page>;

  const toggle = <V,>(list: V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const save = async () => {
    if (name.trim().length < 2) throw new Error("Napište prosím jméno nebo přezdívku.");
    await repo.updateProfile({ display_name: name.trim(), region: region || null, opt_in_leaderboard: optIn });
    await repo.saveSkills({ skills, equipment, availability, care_capacity: capacity, care_current: Math.min(current, capacity), stop_status: stop, stop_note: stop ? stopNote.trim() || null : null });
    await refreshProfile();
  };

  return (
    <Page title="Upravit profil" back>
      {profile && !profile.is_verified && (
        <Notice tone="info" title="Nové dobrovolníky ověřuje koordinátor">
          Po uložení dovedností uvidí váš profil koordinátor vašeho regionu a ozve se vám. Do té doby můžete hlásit nálezy a sbírat první Zrnka.
        </Notice>
      )}
      <Section title="O mně">
        <Card className="space-y-4">
          <Field label="Jméno nebo přezdívka" hint="Uvidí ji ostatní u případů a na letových kartách.">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" placeholder="Např. Eva H." />
          </Field>
          <Field label="Region" hint="Adresu nikdy neukládáme – jen kraj.">
            <Select value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">Vyberte kraj…</option>
              {q.data!.regions.map((r) => <option key={r.slug} value={r.slug}>{r.name_cs}</option>)}
            </Select>
          </Field>
          <Toggle checked={optIn} onChange={setOptIn} label="Ukazovat mě v žebříčcích" hint="Dobrovolné. Bez souhlasu se v žebříčcích ani v Hejnu týdne neobjevíte." />
        </Card>
      </Section>

      <Section title="Co umím">
        <Card><div className="flex flex-wrap gap-2">
          {(Object.keys(SKILL_LABEL) as Skill[]).map((s) => <Chip key={s} active={skills.includes(s)} onClick={() => setSkills(toggle(skills, s))}>{SKILL_LABEL[s]}</Chip>)}
        </div></Card>
      </Section>

      <Section title="Co mám s sebou">
        <Card><div className="flex flex-wrap gap-2">
          {(Object.keys(EQUIPMENT_LABEL) as Equipment[]).map((s) => <Chip key={s} active={equipment.includes(s)} onClick={() => setEquipment(toggle(equipment, s))}>{EQUIPMENT_LABEL[s]}</Chip>)}
        </div></Card>
      </Section>

      <Section title="Kdy můžu">
        <Card><div className="flex flex-wrap gap-2">
          {(Object.keys(AVAILABILITY_LABEL) as Availability[]).map((a) => <Chip key={a} active={availability === a} onClick={() => setAvailability(a)}>{AVAILABILITY_LABEL[a]}</Chip>)}
        </div></Card>
      </Section>

      <Section title="Kapacita péče">
        <Card className="space-y-4">
          <Stepper label="Kolik holubů zvládnu mít v péči" value={capacity} onChange={setCapacity} />
          {capacity > 0 && <Stepper label="Kolik jich mám právě teď" value={Math.min(current, capacity)} onChange={(v) => setCurrent(Math.min(v, capacity))} />}
          <Toggle checked={stop} onChange={setStop} label="Stop-stav" hint="Teď nemůžu přijímat další holuby ani výjezdy. Oznámení o nových případech se ztiší." />
          {stop && <Field label="Poznámka pro koordinátora"><Textarea value={stopNote} onChange={(e) => setStopNote(e.target.value)} maxLength={200} placeholder="Např. plná kapacita do konce měsíce" /></Field>}
        </Card>
      </Section>
      {/* tlačítko je v obsahu, ne v patičce – tu by překrývalo středové tlačítko navigace */}
      <Button block busy={act.busy} onClick={async () => { if (await act.run(save, "Profil uložen")) nav("/profil"); }}>Uložit profil</Button>
    </Page>
  );
}
