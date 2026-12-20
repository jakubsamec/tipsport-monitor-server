import { useState } from "react";
import { Link } from "react-router-dom";
import { repo } from "@/data";
import type { XpEvent } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/labels";
import { XP_RULES } from "@shared/rules.ts";
import { Avatar, Button, Card, Empty, Icon, Loading, Notice, Page, Section, useAsync, useToast } from "@/ui";

function Item({ e, canVerify, onDone }: { e: XpEvent; canVerify: boolean; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<"ok" | "no" | null>(null);
  const rule = XP_RULES[e.event_type];
  const go = async (approve: boolean) => {
    setBusy(approve ? "ok" : "no");
    try {
      await repo.verifyXp(e.id, approve);
      toast.show(approve ? `Potvrzeno. ${e.user_name ?? "Parťák"} má radost.` : "Zamítnuto");
      onDone();
    } catch (err) {
      toast.show((err as Error).message, "error");
    } finally { setBusy(null); }
  };
  const meta = e.meta as { note?: string; distance_km?: number };
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-3">
        <Link to={`/profil/${e.user_id}`}><Avatar name={e.user_name ?? "?"} /></Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{rule?.label ?? e.event_type}</p>
          <p className="truncate text-sm text-muted">{e.user_name ?? "Dobrovolník"} · {timeAgo(e.created_at)}</p>
        </div>
        {e.points > 0 && <span className="tabular shrink-0 rounded-full bg-primary-soft px-2.5 py-1 text-sm font-bold text-primary-strong">+{e.points}</span>}
      </div>
      {(meta.note || meta.distance_km != null) && (
        <p className="text-[0.9375rem] text-muted">{meta.note}{meta.distance_km != null ? ` Vzdálenost ${meta.distance_km} km.` : ""}</p>
      )}
      {e.case_id && (
        <Link to={`/pripad/${e.case_id}`} className="flex min-h-11 items-center gap-2 font-semibold text-primary-strong">
          <Icon name="eye" size={20} />Prohlédnout případ a fotky
        </Link>
      )}
      {canVerify ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="md" busy={busy === "no"} disabled={!!busy} onClick={() => go(false)}>Nesedí</Button>
          <Button size="md" icon="check" busy={busy === "ok"} disabled={!!busy} onClick={() => go(true)}>Potvrdit</Button>
        </div>
      ) : <p className="text-sm text-muted">Tohle ověřuje koordinátor regionu.</p>}
    </Card>
  );
}

export default function VerifyQueueScreen() {
  const { user, isHelper, isStaff, loading } = useAuth();
  const q = useAsync(async () => (isHelper ? { queue: await repo.listVerificationQueue(), mine: (await repo.listMyXpEvents()).filter((e) => e.status === "pending") } : null), [isHelper, user?.id]);

  if (loading) return <Page title="K ověření" back><Loading /></Page>;
  if (!isHelper) {
    return (
      <Page title="K ověření" back>
        <Empty icon="shield" title="Jen pro ověřené členy">Zrnka a pírka se udělují až po potvrzení druhou osobou. Potvrzovat mohou ověření dobrovolníci a koordinátoři.</Empty>
      </Page>
    );
  }
  const queue = q.data?.queue ?? [];
  const forCoordinator = queue.filter((e) => !e.routine);
  const routine = queue.filter((e) => e.routine);

  return (
    <Page title="K ověření" back subtitle={isStaff ? "Fronta koordinátora" : "Potvrď parťákovi"}>
      <Notice tone="info">
        Zrnka připisuje server až po potvrzení. Rutinní kroky stačí potvrdit kýmkoli z hejna, ošetření šňůrkáčů a mláďata ověřuje koordinátor podle fotek.
      </Notice>
      {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <Notice tone="warn" title="Nepodařilo se načíst">{q.error}</Notice> : (
        <>
          {isStaff && (
            <Section title={`Ověřuje koordinátor · ${forCoordinator.length}`}>
              {forCoordinator.length === 0 ? <Card><p className="text-muted">Nic nečeká. Díky za rychlost.</p></Card>
                : <div className="space-y-3">{forCoordinator.map((e) => <Item key={e.id} e={e} canVerify onDone={q.reload} />)}</div>}
            </Section>
          )}
          <Section title={`Potvrď parťákovi · ${routine.length}`}>
            {routine.length === 0 ? <Empty icon="check" title="Všechno potvrzeno">Až někdo z hejna dokončí krok, objeví se tu.</Empty>
              : <div className="space-y-3">{routine.map((e) => <Item key={e.id} e={e} canVerify onDone={q.reload} />)}</div>}
          </Section>
          {(q.data?.mine.length ?? 0) > 0 && (
            <Section title="Moje čekající Zrnka">
              <Card className="divide-y divide-line py-1">
                {q.data!.mine.map((e) => (
                  <div key={e.id} className="flex min-h-12 items-center gap-2 py-2">
                    <Icon name="clock" size={18} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate">{XP_RULES[e.event_type]?.label ?? e.event_type}</span>
                    <span className="shrink-0 text-sm text-muted">{e.routine ? "čeká na parťáka" : "čeká na koordinátora"}</span>
                    {e.points > 0 && <span className="tabular shrink-0 font-bold">+{e.points}</span>}
                  </div>
                ))}
              </Card>
            </Section>
          )}
        </>
      )}
    </Page>
  );
}
