"use client";

import { useRouter } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { MfaEnroll } from "@/components/mfa-enroll";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function Ativar2FA() {
  const router = useRouter();
  return (
    <AuthFrame title="2FA obrigatório" subtitle="O escritório exige autenticação em dois fatores. Configure para continuar.">
      <MfaEnroll onDone={() => { router.replace("/"); router.refresh(); }} />
      <button className="mt-4 w-full text-sm text-muted" onClick={async () => { await supabaseBrowser().auth.signOut(); router.replace("/login"); }}>Sair</button>
    </AuthFrame>
  );
}
