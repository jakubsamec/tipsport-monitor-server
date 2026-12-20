import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { QUIZ, QUIZ_PASS } from "@shared/quiz.ts";
import { TOPICS, topicBySlug, type FirstAidTopic } from "@/content/firstAid";
import { EmergencyContacts } from "@/components/FirstAidBlock";
import { repo } from "@/data";
import { useAuth } from "@/lib/auth";
import { Button, Card, Empty, Icon, Notice, Page, ProgressBar, Row, RowGroup, Section, cx, useAction, useToast } from "@/ui";

export default function FirstAidScreen() {
  const { topic } = useParams();
  if (topic === "kviz") return <Quiz />;
  const t = topic ? topicBySlug(topic) : null;
  if (topic && t) return <Topic t={t} />;
  return <Index />;
}

function Index() {
  return (
    <Page title="První pomoc" subtitle="Funguje i bez signálu" back>
      <Notice tone="info" title="Nejdřív bezpečí – vaše i holuba">
        Aplikace nestanovuje diagnózu. Popisuje jen první kroky, než dorazí dobrovolník nebo veterinář.
      </Notice>
      <Section title="Co se stalo?">
        <RowGroup>
          {TOPICS.map((t) => (
            <Row key={t.slug} to={`/prvni-pomoc/${t.slug}`} icon={t.icon} title={t.title} subtitle={t.short} tone={t.tone === "danger" ? "danger" : undefined} />
          ))}
        </RowGroup>
      </Section>
      <Section title="Nouzové kontakty">
        <EmergencyContacts />
      </Section>
      <Section title="Pro dobrovolníky">
        <RowGroup>
          <Row to="/prvni-pomoc/kviz" icon="check" title="Kvíz první pomoci" subtitle={`${QUIZ.length} otázek · odznak První pomoc v malíčku`} />
          <Row to="/adresar" icon="cross" title="Adresář veterinářů a stanic" subtitle="Kam s holubem ve vašem okolí" />
        </RowGroup>
      </Section>
    </Page>
  );
}

function Topic({ t }: { t: FirstAidTopic }) {
  const toast = useToast();
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.show("Zkopírováno"); } catch { toast.show("Kopírování se nepovedlo, označte text ručně.", "error"); }
  };
  return (
    <Page title={t.title} back="/prvni-pomoc"
      footer={<Link to="/nahlasit" className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 font-semibold text-on-primary shadow-card"><Icon name="plus" />Nahlásit tohoto holuba</Link>}>
      <p className="text-lg font-semibold">{t.short}</p>
      <Section title="Postup">
        <Card>
          <ol className="space-y-3">
            {t.steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="tabular grid size-8 shrink-0 place-items-center rounded-full bg-primary font-bold text-on-primary">{i + 1}</span>
                <span className="pt-1">{s}</span>
              </li>
            ))}
          </ol>
        </Card>
      </Section>
      <Section title="Čemu se vyhnout">
        <Card className="bg-critical-soft">
          <ul className="space-y-2">
            {t.dont.map((s, i) => (
              <li key={i} className="flex gap-3 font-semibold"><Icon name="close" className="mt-0.5 shrink-0 text-critical" size={22} />{s}</li>
            ))}
          </ul>
        </Card>
      </Section>
      {t.vet && <Notice tone="warn" icon="cross" title="Kdy k veterináři">{t.vet}</Notice>}
      {t.sections?.map((s) => (
        <Section key={s.title} title={s.title}>
          <Card><ul className="list-disc space-y-1.5 pl-5">{s.items.map((x, i) => <li key={i}>{x}</li>)}</ul></Card>
        </Section>
      ))}
      {t.templates && (
        <Section title="Šablony, když majitel nespolupracuje">
          {t.templates.map((tp) => (
            <Card key={tp.title} className="space-y-3">
              <h3 className="font-bold">{tp.title}</h3>
              <p className="rounded-2xl bg-surface-2 p-3 text-[0.9375rem] whitespace-pre-wrap select-text">{tp.text}</p>
              <Button variant="secondary" size="md" icon="share" onClick={() => copy(tp.text)}>Zkopírovat text</Button>
            </Card>
          ))}
        </Section>
      )}
      <Section title="Nouzové kontakty"><EmergencyContacts /></Section>
    </Page>
  );
}

function Quiz() {
  const { user, refreshProfile, profile } = useAuth();
  const [answers, setAnswers] = useState<(number | null)[]>(() => QUIZ.map(() => null));
  const [i, setI] = useState(0);
  const [result, setResult] = useState<{ passed: boolean; correct: number; total: number } | null>(null);
  const { busy, run } = useAction();

  if (!user) {
    return (
      <Page title="Kvíz první pomoci" back="/prvni-pomoc">
        <Empty icon="user" title="Kvíz je pro přihlášené" action={<Link to="/prihlaseni" className="inline-flex min-h-14 items-center rounded-2xl bg-primary px-6 font-semibold text-on-primary">Přihlásit se</Link>}>
          Za úspěšný kvíz získáte odznak První pomoc v malíčku. Průvodce první pomocí je dostupný všem i bez účtu.
        </Empty>
      </Page>
    );
  }

  if (result) {
    return (
      <Page title="Výsledek kvízu" back="/prvni-pomoc">
        <Card className="space-y-2 text-center">
          <p className="tabular text-5xl font-bold text-primary-strong">{result.correct}/{result.total}</p>
          <h2 className="text-xl font-bold">{result.passed ? "Výborně, první pomoc máte v malíčku!" : "Ještě to chce trochu potrénovat"}</h2>
          <p className="text-muted">{result.passed ? "Odznak se objeví na vašem profilu." : `K úspěchu je potřeba aspoň ${QUIZ_PASS} správných odpovědí. Projděte si vysvětlení a zkuste to znovu.`}</p>
        </Card>
        <Section title="Vysvětlení">
          {QUIZ.map((q, k) => {
            const ok = answers[k] === q.correct;
            return (
              <Card key={k} className="space-y-2">
                <div className="flex gap-2">
                  <Icon name={ok ? "check" : "close"} className={cx("mt-0.5 shrink-0", ok ? "text-primary-strong" : "text-critical")} />
                  <h3 className="font-bold">{q.q}</h3>
                </div>
                <p className="font-semibold text-primary-strong">{q.options[q.correct]}</p>
                <p className="text-[0.9375rem] text-muted">{q.why}</p>
              </Card>
            );
          })}
        </Section>
        {!result.passed && <Button block onClick={() => { setAnswers(QUIZ.map(() => null)); setI(0); setResult(null); }}>Zkusit znovu</Button>}
        <Link to="/profil" className="flex min-h-14 items-center justify-center rounded-2xl border-2 border-line bg-surface font-semibold">Na můj profil</Link>
      </Page>
    );
  }

  const q = QUIZ[i];
  const last = i === QUIZ.length - 1;
  const submit = () => run(async () => {
    const r = await repo.submitQuiz(answers.map((a) => a ?? -1));
    setResult(r);
    void refreshProfile();
  });
  return (
    <Page title="Kvíz první pomoci" subtitle={`Otázka ${i + 1} z ${QUIZ.length}`} back="/prvni-pomoc"
      footer={
        <div className="flex gap-3">
          {i > 0 && <Button variant="secondary" onClick={() => setI(i - 1)}>Zpět</Button>}
          {last
            ? <Button block busy={busy} disabled={answers[i] == null} onClick={submit}>Vyhodnotit</Button>
            : <Button block disabled={answers[i] == null} onClick={() => setI(i + 1)}>Další otázka</Button>}
        </div>
      }>
      <ProgressBar value={(i + (answers[i] != null ? 1 : 0)) / QUIZ.length} />
      {profile?.quiz_passed_at && i === 0 && <Notice tone="ok">Kvíz už máte splněný. Můžete si ho ale kdykoli zopakovat.</Notice>}
      <h2 className="text-xl leading-snug font-bold">{q.q}</h2>
      <div className="grid gap-3">
        {q.options.map((o, k) => {
          const on = answers[i] === k;
          return (
            <button key={k} type="button" aria-pressed={on} onClick={() => setAnswers(answers.map((a, x) => (x === i ? k : a)))}
              className={cx("min-h-16 rounded-2xl border-2 px-4 py-3 text-left text-[1.0625rem] font-semibold active:scale-[0.99]", on ? "border-primary bg-primary-soft text-primary-strong" : "border-line bg-surface")}>
              {o}
            </button>
          );
        })}
      </div>
    </Page>
  );
}
