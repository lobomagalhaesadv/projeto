"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button, Field, Input, errMsg } from "@/components/ui";
import { AuthFrame } from "@/components/auth-frame";

export default function ResetPage() {
  const router = useRouter();
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (p1.length < 10) return setError("Use ao menos 10 caracteres.");
    if (p1 !== p2) return setError("As senhas não conferem.");
    setLoading(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password: p1 });
    setLoading(false);
    if (error) return setError(errMsg(error));
    router.replace("/");
  };

  return (
    <AuthFrame title="Definir senha" subtitle="Crie uma senha forte, com ao menos 10 caracteres.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nova senha"><Input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></Field>
        <Field label="Confirmar senha"><Input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" variant="primary" loading={loading} className="w-full">Salvar senha</Button>
      </form>
    </AuthFrame>
  );
}
