"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button, Field, Input, errMsg } from "./ui";

export function MfaEnroll({ onDone }: { onDone?: () => void }) {
  const [factors, setFactors] = useState<{ id: string; friendly_name?: string; status: string }[] | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabaseBrowser().auth.mfa.listFactors();
    setFactors((data?.all ?? []).filter((f) => f.factor_type === "totp"));
  };
  useEffect(() => { load(); }, []);

  const start = async () => {
    setMsg(null); setBusy(true);
    const sb = supabaseBrowser();
    // remove tentativas não concluídas
    for (const f of factors ?? []) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Autenticador ${new Date().toLocaleDateString("pt-BR")}` });
    setBusy(false);
    if (error) return setMsg(errMsg(error));
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  };

  const verify = async () => {
    if (!enroll) return;
    setBusy(true);
    const { error } = await supabaseBrowser().auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.trim() });
    setBusy(false);
    if (error) return setMsg("Código inválido. Tente novamente.");
    setEnroll(null); setCode(""); setMsg("Autenticação em dois fatores ativada."); load(); onDone?.();
  };

  const remove = async (id: string) => {
    if (!confirm("Desativar a autenticação em dois fatores?")) return;
    const { error } = await supabaseBrowser().auth.mfa.unenroll({ factorId: id });
    if (error) setMsg(errMsg(error)); else load();
  };

  const verified = factors?.filter((f) => f.status === "verified") ?? [];
  return (
    <div className="space-y-4">
      {verified.length > 0 ? (
        <div className="flex items-center justify-between rounded-lg bg-green-500/10 p-3 text-sm text-green-700 dark:text-green-300">
          <span className="flex items-center gap-2"><ShieldCheck className="size-4" /> 2FA ativo ({verified[0].friendly_name})</span>
          <Button size="sm" variant="ghost" onClick={() => remove(verified[0].id)}>Desativar</Button>
        </div>
      ) : !enroll && (
        <>
          <p className="text-sm text-muted">Use um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy, 1Password…). A cada login será pedido um código de 6 dígitos.</p>
          <Button variant="primary" loading={busy} onClick={start}>Configurar 2FA</Button>
        </>
      )}
      {enroll && (
        <div className="space-y-3">
          <p className="text-sm">1. Escaneie o QR code no aplicativo autenticador:</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enroll.qr} alt="QR code do 2FA" className="size-44 rounded-lg bg-white p-2" />
          <p className="text-xs text-muted">Ou digite a chave: <code className="break-all rounded bg-surface-2 px-1">{enroll.secret}</code></p>
          <Field label="2. Digite o código exibido no aplicativo">
            <Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="max-w-40 text-center tracking-[0.4em]" />
          </Field>
          <Button variant="primary" loading={busy} onClick={verify}>Ativar</Button>
        </div>
      )}
      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}
