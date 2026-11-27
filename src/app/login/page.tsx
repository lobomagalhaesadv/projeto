"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button, Field, Input, errMsg } from "@/components/ui";
import { AuthFrame } from "@/components/auth-frame";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(() => {
    const m = params.get("motivo");
    if (m === "inatividade") return "Sua sessão foi encerrada por inatividade.";
    if (m === "pendente") return "Seu acesso ainda não foi liberado pela administração do escritório.";
    return null;
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError(null);
    const sb = supabaseBrowser();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) { setError(errMsg(error)); setLoading(false); return; }
    await sb.rpc("log_access", { p_action: "login" });
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    const next = params.get("next") || "/";
    router.replace(data?.nextLevel === "aal2" && data.currentLevel !== "aal2" ? `/mfa?next=${encodeURIComponent(next)}` : next);
    router.refresh();
  };

  const forgot = async () => {
    if (!email) { setError("Informe seu e-mail para receber o link de redefinição."); return; }
    setLoading(true);
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}/auth/confirm?next=/redefinir-senha`,
    });
    setLoading(false);
    if (error) setError(errMsg(error));
    else setInfo("Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.");
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {info && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">{info}</p>}
      <Field label="E-mail"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Senha"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" variant="primary" loading={loading} className="w-full">Entrar</Button>
      <button type="button" onClick={forgot} className="w-full text-center text-sm text-muted hover:text-ink">Esqueci minha senha</button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthFrame title="Acesso restrito" subtitle="Sistema interno de gestão jurídica">
      <Suspense><LoginForm /></Suspense>
    </AuthFrame>
  );
}
