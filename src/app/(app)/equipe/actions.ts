"use server";

import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Role } from "@/lib/types";

/** Convida um novo integrante. Verifica a permissão no servidor antes de usar a service_role. */
export async function inviteMember(input: { email: string; full_name: string; role: Role }) {
  const sb = await supabaseServer();
  const { data: allowed } = await sb.rpc("has_perm", { p: "manage_team" });
  if (!allowed) return { error: "Sem permissão para gerenciar a equipe." };

  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "E-mail inválido." };
  if (!["admin", "advogada", "assistente"].includes(input.role)) return { error: "Perfil inválido." };

  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: input.full_name.trim() },
    redirectTo: `${origin}/auth/confirm`,
  });
  if (error) return { error: error.message.includes("already") ? "Este e-mail já possui cadastro." : error.message };

  const { error: e2 } = await admin.from("profiles")
    .update({ role: input.role, active: true, full_name: input.full_name.trim() })
    .eq("id", data.user.id);
  if (e2) return { error: e2.message };
  return { ok: true };
}
