import { useEffect } from "react";
import { Link } from "react-router-dom";
import { repo } from "@/data";
import type { AppNotification } from "@/data/types";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/labels";
import { Button, Empty, Icon, Loading, Notice, Page, cx, useAsync, type IconName } from "@/ui";

function iconFor(kind: string): IconName {
  if (kind.includes("badge")) return "feather";
  if (kind.includes("xp") || kind.includes("zrnk")) return "check";
  if (kind.includes("escalat")) return "alert";
  if (kind.includes("kudos")) return "heart";
  if (kind.includes("team") || kind.includes("goal")) return "trophy";
  if (kind.includes("transport")) return "car";
  if (kind.includes("message")) return "chat";
  if (kind.includes("storage") || kind.includes("admin")) return "info";
  return "bird";
}

/** Odkaz z notifikace může být absolutní – v aplikaci chceme jen cestu. */
function pathOf(n: AppNotification): string | null {
  if (n.url) { try { const u = new URL(n.url, location.origin); return u.pathname + u.search; } catch { /* ignore */ } }
  return n.case_id ? `/pripad/${n.case_id}` : null;
}

export default function NotificationsScreen() {
  const { user, loading } = useAuth();
  const q = useAsync(async () => (user ? repo.listNotifications() : null), [user?.id]);

  useEffect(() => {
    if (!user) return;
    return repo.subscribeNotifications(user.id, () => void q.reload());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  // přečtené označíme až po zobrazení, aby nové zůstaly chvíli zvýrazněné
  useEffect(() => {
    if (q.data?.some((n) => !n.read_at)) { const t = window.setTimeout(() => void repo.markNotificationsRead().catch(() => {}), 1500); return () => window.clearTimeout(t); }
  }, [q.data]);

  if (loading) return <Page title="Oznámení" back><Loading /></Page>;
  if (!user) return <Page title="Oznámení" back><Empty icon="bell" title="Oznámení jsou pro přihlášené" action={<Link to="/prihlaseni"><Button>Přihlásit se</Button></Link>} /></Page>;

  return (
    <Page title="Oznámení" back action={<Link to="/nastaveni" aria-label="Nastavení oznámení" className="grid size-12 place-items-center rounded-full"><Icon name="settings" /></Link>} flush>
      {q.loading && !q.data ? <Loading /> : q.error && !q.data ? <div className="p-4"><Notice tone="warn" title="Nepodařilo se načíst">{q.error}</Notice></div>
        : !q.data?.length ? <Empty icon="bell" title="Zatím ticho">Až se v okolí objeví holub v nouzi nebo získáte pírko, dáme vědět tady.</Empty> : (
          <ul className="divide-y divide-line">
            {q.data.map((n) => {
              const to = pathOf(n);
              const body = (
                <>
                  <span className={cx("grid size-11 shrink-0 place-items-center rounded-2xl", n.read_at ? "bg-surface-2 text-dove" : "bg-primary-soft text-primary-strong")}><Icon name={iconFor(n.kind)} /></span>
                  <span className="min-w-0 flex-1">
                    <span className={cx("block", !n.read_at && "font-bold")}>{n.title}</span>
                    {n.body && <span className="block text-[0.9375rem] text-muted">{n.body}</span>}
                    <span className="block text-sm text-muted">{timeAgo(n.created_at)}</span>
                  </span>
                  {!n.read_at && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-primary" aria-label="Nové" />}
                </>
              );
              const cls = cx("flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left", !n.read_at && "bg-surface");
              return <li key={n.id}>{to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
            })}
          </ul>
        )}
    </Page>
  );
}
