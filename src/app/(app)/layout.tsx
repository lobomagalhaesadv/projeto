import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { AppProvider } from "@/components/app-context";
import { Shell } from "@/components/shell";
import { ToastProvider } from "@/components/ui";
import type { Perm, Profile, Settings } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: settings }, { data: perms }, { data: aal }] = await Promise.all([
    sb.from("profiles").select("id, full_name, email, role, active, permissions").eq("id", user.id).single(),
    sb.from("office_settings").select("*").single(),
    sb.rpc("my_permissions"),
    sb.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  if (!profile || !profile.active) redirect("/login?motivo=pendente");
  if (settings?.require_mfa && aal?.currentLevel !== "aal2") redirect("/ativar-2fa");

  return (
    <ToastProvider>
      <AppProvider me={profile as Profile} perms={perms as Record<Perm, boolean>} settings={settings as Settings}>
        <Shell>{children}</Shell>
      </AppProvider>
    </ToastProvider>
  );
}
