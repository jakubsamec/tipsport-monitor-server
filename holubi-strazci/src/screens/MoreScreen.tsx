import { Link, useNavigate } from "react-router-dom";
import { repo } from "@/data";
import { useAuth } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/labels";
import { titleFor } from "@shared/rules.ts";
import { Avatar, Card, Icon, Page, ProgressBar, Row, RowGroup, useAsync } from "@/ui";

export default function MoreScreen() {
  const { user, profile, isHelper, isStaff } = useAuth();
  const nav = useNavigate();
  const t = profile ? titleFor(profile.zrnka) : null;
  const extra = useAsync(async () => {
    if (!user) return { unread: 0, queue: 0 };
    const [n, queue] = await Promise.all([repo.listNotifications().catch(() => []), isHelper ? repo.listVerificationQueue().catch(() => []) : Promise.resolve([])]);
    return { unread: n.filter((x) => !x.read_at).length, queue: queue.length };
  }, [user?.id, isHelper]);
  const count = (n?: number) => (n ? <span className="tabular grid min-w-7 place-items-center rounded-full bg-primary px-2 py-0.5 text-sm font-bold text-on-primary">{n}</span> : undefined);

  return (
    <Page title="Více">
      {profile && t ? (
        <Card to="/profil" className="space-y-3">
          <div className="flex items-center gap-3">
            <Avatar name={profile.display_name} url={profile.avatar_url} size={56} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold">{profile.display_name}</p>
              <p className="truncate text-sm text-muted">{t.current.name} · {ROLE_LABEL[profile.role]}</p>
            </div>
            <span className="tabular shrink-0 text-right"><span className="block text-xl leading-none font-bold">{profile.zrnka.toLocaleString("cs-CZ")}</span><span className="text-sm text-muted">Zrnek</span></span>
          </div>
          <ProgressBar value={t.progress} tone="gold" className="h-2" />
        </Card>
      ) : (
        <Card to="/prihlaseni" className="flex items-center gap-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-strong"><Icon name="user" size={28} /></span>
          <span className="min-w-0 flex-1"><span className="block text-lg font-bold">Přihlásit se</span><span className="block text-sm text-muted">Přidejte se k hejnu a sbírejte Zrnka</span></span>
          <Icon name="chevron" size={20} className="text-muted" />
        </Card>
      )}

      <RowGroup>
        <Row icon="cross" tone="danger" title="První pomoc" subtitle="Funguje i bez signálu" to="/prvni-pomoc" />
        <Row icon="phone" title="Adresář pomoci" subtitle="Veterináři a záchranné stanice" to="/adresar" />
      </RowGroup>

      <RowGroup>
        <Row icon="feather" title="Profil zachránce" subtitle="Titul, pírka, letové karty" to="/profil" />
        <Row icon="home" title="Holubníky" subtitle="Směny, výměny vajec, sčítání" to="/holubniky" />
        <Row icon="users" title="Dobrovolníci a kapacity" subtitle={isHelper ? "Kdo může pomoct a kde je volno" : "Pro ověřené členy"} to="/dobrovolnici" />
        {isHelper && <Row icon="shield" title="K ověření" subtitle={isStaff ? "Fronta koordinátora" : "Potvrď parťákovi"} to="/overeni" right={count(extra.data?.queue)} />}
        <Row icon="chart" title="Statistiky" subtitle="Co hejno dokázalo" to="/statistiky" />
      </RowGroup>

      <RowGroup>
        {user && <Row icon="bell" title="Oznámení" to="/oznameni" right={count(extra.data?.unread)} />}
        <Row icon="settings" title="Nastavení" subtitle="Oznámení, okruh, vzhled" to="/nastaveni" />
        {user
          ? <Row icon="logout" title="Odhlásit se" onClick={async () => { await repo.signOut(); nav("/"); }} right={<span />} />
          : <Row icon="user" title="Přihlásit se" to="/prihlaseni" />}
      </RowGroup>

      <p className="px-2 text-center text-sm text-muted">
        Nouzové kontakty: InOH <a className="font-semibold underline" href="tel:+420705204206">+420 705 204 206</a> · dispečink záchranných stanic <a className="font-semibold underline" href="tel:774155155">774 155 155</a>
      </p>
      <p className="px-2 text-center text-xs text-muted"><Link to="/statistiky" className="underline">Holubí strážci</Link> · mapové podklady © přispěvatelé OpenStreetMap</p>
    </Page>
  );
}
