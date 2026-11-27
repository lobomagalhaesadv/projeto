"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button, Field, Input, errMsg } from "@/components/ui";
import { AuthFrame } from "@/components/auth-frame";

function MfaForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabaseBrowser().auth.mfa.listFactors().then(({ data }) => {
      const f = data?.totp?.find((x) => x.status === "verified");
      if (f) setFactorId(f.id); else router.replace("/");
    });
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    setLoading(true); setError(null);
    const { error } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    setLoading(false);
    if (error) { setError("Código inválido ou expirado. " + errMsg(error)); return; }
    router.replace(params.get("next") || "/");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Código de 6 dígitos do aplicativo autenticador">
        <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="text-center text-lg tracking-[0.5em]" />
      </Field>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" variant="primary" loading={loading} className="w-full">Verificar</Button>
      <button type="button" className="w-full text-sm text-muted" onClick={async () => { await supabaseBrowser().auth.signOut(); router.replace("/login"); }}>
        Sair
      </button>
    </form>
  );
}

export default function MfaPage() {
  return (
    <AuthFrame title="Verificação em duas etapas" subtitle="Abra seu aplicativo autenticador">
      <Suspense><MfaForm /></Suspense>
    </AuthFrame>
  );
}
