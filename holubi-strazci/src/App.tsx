import { lazy, Suspense, useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Icon, Loading, cx, type IconName } from "./ui";
import { getQueue, onQueueChange } from "./lib/offlineQueue";
import { plural } from "./lib/labels";
// Mapa a nahlášení jsou v hlavním balíčku (musí naběhnout okamžitě), zbytek se načítá až při otevření.
import MapScreen from "./screens/MapScreen";
import ReportScreen from "./screens/ReportScreen";
import FirstAidScreen from "./screens/FirstAidScreen";

const CaseScreen = lazy(() => import("./screens/CaseScreen"));
const TrackScreen = lazy(() => import("./screens/TrackScreen"));
const MyCasesScreen = lazy(() => import("./screens/MyCasesScreen"));
const DirectoryScreen = lazy(() => import("./screens/DirectoryScreen"));
const LoftsScreen = lazy(() => import("./screens/LoftsScreen"));
const CommunityScreen = lazy(() => import("./screens/CommunityScreen"));
const ProfileScreen = lazy(() => import("./screens/ProfileScreen"));
const ProfileEditScreen = lazy(() => import("./screens/ProfileEditScreen"));
const VolunteersScreen = lazy(() => import("./screens/VolunteersScreen"));
const VerifyQueueScreen = lazy(() => import("./screens/VerifyQueueScreen"));
const StatsScreen = lazy(() => import("./screens/StatsScreen"));
const SettingsScreen = lazy(() => import("./screens/SettingsScreen"));
const NotificationsScreen = lazy(() => import("./screens/NotificationsScreen"));
const AuthScreen = lazy(() => import("./screens/AuthScreen"));
const MoreScreen = lazy(() => import("./screens/MoreScreen"));

const NAV: { to: string; label: string; icon: IconName }[] = [
  { to: "/", label: "Mapa", icon: "map" },
  { to: "/pripady", label: "Případy", icon: "list" },
  { to: "/komunita", label: "Hejno", icon: "users" },
  { to: "/vice", label: "Více", icon: "menu" },
];

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

function StatusStrip() {
  const online = useOnline();
  const [queued, setQueued] = useState(0);
  useEffect(() => {
    const load = () => getQueue().then((q) => setQueued(q.length));
    void load();
    return onQueueChange(load);
  }, []);
  if (online && !queued) return null;
  return (
    <div className="safe-t flex items-center justify-center gap-2 bg-ink px-3 py-1.5 text-center text-sm font-semibold text-bg" role="status">
      <Icon name="wifiOff" size={16} />
      {!online ? "Jste offline. První pomoc funguje, hlášení se odešle po připojení." : null}
      {online && queued ? `Odesílám ${queued} ${plural(queued, "uložené hlášení", "uložená hlášení", "uložených hlášení")}…` : null}
      {!online && queued ? ` (${queued} ve frontě)` : null}
    </div>
  );
}

function BottomNav() {
  const item = (n: (typeof NAV)[number]) => (
    <NavLink key={n.to} to={n.to} end={n.to === "/"}
      className={({ isActive }) => cx("flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold", isActive ? "text-primary-strong" : "text-muted")}>
      <Icon name={n.icon} size={26} />
      {n.label}
    </NavLink>
  );
  return (
    <nav className="safe-b relative z-30 border-t border-line bg-surface" aria-label="Hlavní navigace">
      <div className="mx-auto flex max-w-2xl items-stretch">
        {NAV.slice(0, 2).map(item)}
        <div className="flex flex-1 justify-center">
          <NavLink to="/nahlasit" aria-label="Našel jsem holuba – nahlásit"
            className="-mt-6 grid size-[4.5rem] place-items-center rounded-full border-4 border-bg bg-primary text-on-primary shadow-card active:scale-95">
            <Icon name="plus" size={34} strokeWidth={2.6} />
          </NavLink>
        </div>
        {NAV.slice(2).map(item)}
      </div>
    </nav>
  );
}

export function App() {
  const { pathname } = useLocation();
  // průvodce nahlášením a přihlášení jsou na celou obrazovku
  const bare = pathname.startsWith("/nahlasit") || pathname.startsWith("/prihlaseni") || pathname.startsWith("/sledovani");
  return (
    <div className={cx("flex h-dvh flex-col", !bare && "hs-has-nav")}>
      <StatusStrip />
      <div className="min-h-0 flex-1">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<MapScreen />} />
            <Route path="/nahlasit" element={<ReportScreen />} />
            <Route path="/sledovani/:token" element={<TrackScreen />} />
            <Route path="/pripad/:id" element={<CaseScreen />} />
            <Route path="/pripady" element={<MyCasesScreen />} />
            <Route path="/prvni-pomoc" element={<FirstAidScreen />} />
            <Route path="/prvni-pomoc/:topic" element={<FirstAidScreen />} />
            <Route path="/adresar" element={<DirectoryScreen />} />
            <Route path="/holubniky" element={<LoftsScreen />} />
            <Route path="/holubniky/:id" element={<LoftsScreen />} />
            <Route path="/komunita" element={<CommunityScreen />} />
            <Route path="/profil" element={<ProfileScreen />} />
            <Route path="/profil/upravit" element={<ProfileEditScreen />} />
            <Route path="/profil/:id" element={<ProfileScreen />} />
            <Route path="/dobrovolnici" element={<VolunteersScreen />} />
            <Route path="/overeni" element={<VerifyQueueScreen />} />
            <Route path="/statistiky" element={<StatsScreen />} />
            <Route path="/nastaveni" element={<SettingsScreen />} />
            <Route path="/oznameni" element={<NotificationsScreen />} />
            <Route path="/prihlaseni" element={<AuthScreen />} />
            <Route path="/vice" element={<MoreScreen />} />
            <Route path="*" element={<MapScreen />} />
          </Routes>
        </Suspense>
      </div>
      {!bare && <BottomNav />}
    </div>
  );
}
