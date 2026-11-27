"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { MfaEnroll } from "@/components/mfa-enroll";
import { Button, Card, Field, Input, PageHeader, errMsg, useToast } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/types";

export default function ContaPage() {
  const { me, reloadLookups } = useApp();
  const toast = useToast();
  const [name, setName] = useState(me.full_name);
  const [p1, setP1] = useState(""); const [p2, setP2] = useState("");

  const saveName = async () => {
    const { error } = await supabaseBrowser().from("profiles").update({ full_name: name.trim() }).eq("id", me.id);
    if (error) toast(errMsg(error), "erro"); else { toast("Nome atualizado."); reloadLookups(); }
  };
  const savePass = async () => {
    if (p1.length < 10) return toast("A senha deve ter ao menos 10 caracteres.", "erro");
    if (p1 !== p2) return toast("As senhas não conferem.", "erro");
    const { error } = await supabaseBrowser().auth.updateUser({ password: p1 });
    if (error) toast(errMsg(error), "erro"); else { toast("Senha alterada."); setP1(""); setP2(""); }
  };

  return (
    <>
      <PageHeader title="Minha conta" subtitle={`${me.email} · ${ROLE_LABELS[me.role]}`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">Dados pessoais</h2>
          <Field label="Nome exibido nos registros"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Button onClick={saveName}>Salvar nome</Button>
          <h2 className="pt-4 font-semibold">Alterar senha</h2>
          <Field label="Nova senha"><Input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></Field>
          <Field label="Confirmar nova senha"><Input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></Field>
          <Button onClick={savePass}>Alterar senha</Button>
        </Card>
        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Autenticação em dois fatores (2FA)</h2>
          <MfaEnroll />
        </Card>
      </div>
    </>
  );
}
