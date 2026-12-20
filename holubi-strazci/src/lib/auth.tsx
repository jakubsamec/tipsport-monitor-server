import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { repo } from "@/data";
import type { Profile, SessionUser } from "@/data/types";

interface AuthState {
  user: SessionUser | null;
  profile: Profile | null;
  /** první načtení relace ještě běží */
  loading: boolean;
  /** ověřený člen komunity (smí přebírat případy) */
  isHelper: boolean;
  /** koordinátor nebo admin */
  isStaff: boolean;
  refreshProfile: () => Promise<void>;
}
const Ctx = createContext<AuthState>({ user: null, profile: null, loading: true, isHelper: false, isStaff: false, refreshProfile: async () => {} });
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    repo.getSession().then((u) => { if (alive) { setUser(u); if (!u) setLoading(false); } });
    const off = repo.onAuthChange((u) => setUser((prev) => (prev?.id === u?.id ? prev : u)));
    return () => { alive = false; off(); };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) { setProfile(null); return; }
    try { setProfile(await repo.getProfile(user.id)); } catch { /* offline – necháme poslední známý */ }
  }, [user]);

  useEffect(() => {
    if (!user) { setProfile(null); return; }
    refreshProfile().finally(() => setLoading(false));
  }, [user, refreshProfile]);

  const isStaff = profile?.role === "coordinator" || profile?.role === "admin";
  const isHelper = !!profile && (isStaff || (profile.is_verified && profile.role !== "finder"));
  return <Ctx.Provider value={{ user, profile, loading, isHelper, isStaff, refreshProfile }}>{children}</Ctx.Provider>;
}
