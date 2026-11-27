"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { DemandType, Lookup, Perm, Profile, Settings } from "@/lib/types";

interface Lookups {
  statuses: Lookup[];
  categories: Lookup[];
  areas: Lookup[];
  demandTypes: DemandType[];
  team: Profile[];
}

interface Ctx extends Lookups {
  me: Profile;
  perms: Record<Perm, boolean>;
  can: (p: Perm) => boolean;
  settings: Settings;
  reloadLookups: () => Promise<void>;
  setSettings: (s: Settings) => void;
  byId: {
    status: (id?: string | null) => Lookup | undefined;
    category: (id?: string | null) => Lookup | undefined;
    area: (id?: string | null) => Lookup | undefined;
    demand: (id?: string | null) => DemandType | undefined;
    user: (id?: string | null) => Profile | undefined;
  };
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp fora do AppProvider");
  return c;
}

export function AppProvider({
  me, perms, settings: initialSettings, children,
}: { me: Profile; perms: Record<Perm, boolean>; settings: Settings; children: React.ReactNode }) {
  const [lk, setLk] = useState<Lookups>({ statuses: [], categories: [], areas: [], demandTypes: [], team: [] });
  const [settings, setSettings] = useState(initialSettings);

  const reloadLookups = useCallback(async () => {
    const sb = supabaseBrowser();
    const [s, c, a, d, t] = await Promise.all([
      sb.from("client_statuses").select("*").order("position"),
      sb.from("movement_categories").select("*").order("position"),
      sb.from("practice_areas").select("*").order("position"),
      sb.from("demand_types").select("*").order("position"),
      sb.from("profiles").select("id, full_name, email, role, active, permissions").order("full_name"),
    ]);
    setLk({
      statuses: s.data ?? [], categories: c.data ?? [], areas: a.data ?? [],
      demandTypes: d.data ?? [], team: (t.data as Profile[]) ?? [],
    });
  }, []);

  useEffect(() => { reloadLookups(); }, [reloadLookups]);

  useEffect(() => {
    document.documentElement.style.setProperty("--brand", settings.primary_color);
  }, [settings.primary_color]);

  const value = useMemo<Ctx>(() => {
    const find = <T extends { id: string }>(arr: T[]) => (id?: string | null) => (id ? arr.find((x) => x.id === id) : undefined);
    return {
      ...lk, me, perms, settings, setSettings, reloadLookups,
      can: (p) => !!perms[p],
      byId: {
        status: find(lk.statuses), category: find(lk.categories), area: find(lk.areas),
        demand: find(lk.demandTypes), user: find(lk.team),
      },
    };
  }, [lk, me, perms, settings, reloadLookups]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
