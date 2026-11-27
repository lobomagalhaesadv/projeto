"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "./app-context";
import { Button, Card, Field, Input, Select, Textarea, errMsg, useToast } from "./ui";
import { digits, fmtCEP, fmtCPF, fmtPhone, isValidCPF, todayLocal } from "@/lib/format";
import type { Client } from "@/lib/types";

const EMPTY: Partial<Client> = {
  full_name: "", cpf: "", rg: "", birth_date: null, nationality: "Brasileira", marital_status: "", profession: "",
  phone: "", whatsapp: "", phone_message: "", phone_message_contact: "", email: "", cep: "", street: "", street_number: "",
  complement: "", neighborhood: "", city: "", state: "", legal_rep_name: "", legal_rep_cpf: "", legal_rep_relationship: "",
  legal_rep_phone: "", legal_rep_details: "", referral_source: "", responsible_id: null, practice_area_id: null,
  demand_type_id: null, status_id: null, tags: [],
};

const PHONE_FIELDS = ["phone", "whatsapp", "phone_message", "legal_rep_phone"] as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <h2 className="mb-4 font-semibold">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </Card>
  );
}

export function ClientForm({ client }: { client?: Client }) {
  const router = useRouter();
  const toast = useToast();
  const { team, statuses, areas, demandTypes, me } = useApp();
  const [f, setF] = useState<Partial<Client>>(() => client
    ? { ...client, cpf: fmtCPF(client.cpf), cep: fmtCEP(client.cep), ...Object.fromEntries(PHONE_FIELDS.map((k) => [k, client[k] ? fmtPhone(client[k]) : ""])) }
    : { ...EMPTY, entry_date: todayLocal(), responsible_id: me.role !== "assistente" ? me.id : null });
  const [dup, setDup] = useState<{ id: string; full_name: string } | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);

  const set = <K extends keyof Client>(k: K, v: Client[K] | string | null) => setF((s) => ({ ...s, [k]: v }));
  const inp = (k: keyof Client) => ({
    value: (f[k] as string) ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value),
  });

  // Verificação de CPF duplicado
  const cpfDigits = digits(f.cpf);
  useEffect(() => {
    setDup(null);
    if (cpfDigits.length !== 11) return;
    supabaseBrowser().rpc("find_client_by_cpf", { p_cpf: cpfDigits, p_exclude: client?.id ?? null })
      .then(({ data }) => setDup(data?.[0] ?? null));
  }, [cpfDigits, client?.id]);

  const lookupCep = async () => {
    const c = digits(f.cep);
    if (c.length !== 8) return;
    setCepLoading(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${c}/json/`).then((r) => r.json());
      if (!r.erro) setF((s) => ({ ...s, street: r.logradouro || s.street, neighborhood: r.bairro || s.neighborhood, city: r.localidade || s.city, state: r.uf || s.state, cep: fmtCEP(c) }));
    } catch { /* sem conexão: preenchimento manual */ }
    setCepLoading(false);
  };

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !f.tags?.includes(t)) set("tags", [...(f.tags ?? []), t]);
    setTagInput("");
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.full_name?.trim()) return toast("Informe o nome completo.", "erro");
    if (cpfDigits && cpfDigits.length !== 11) return toast("CPF deve ter 11 dígitos.", "erro");
    if (dup) return toast("Já existe cliente com este CPF.", "erro");
    setSaving(true);
    const payload: Record<string, unknown> = { ...f };
    for (const k of ["id", "created_at", "updated_at", "created_by", "updated_by", "deleted_at", "last_movement_at", "photo_path"]) delete payload[k];
    payload.cpf = cpfDigits || null;
    payload.cep = digits(f.cep) || null;
    payload.legal_rep_cpf = digits(f.legal_rep_cpf) || null;
    for (const k of PHONE_FIELDS) payload[k] = digits(f[k]) || null;
    for (const [k, v] of Object.entries(payload)) if (v === "") payload[k] = null;
    payload.full_name = f.full_name!.trim();

    const sb = supabaseBrowser();
    const res = client
      ? await sb.from("clients").update(payload).eq("id", client.id).select("id").single()
      : await sb.from("clients").insert(payload).select("id").single();
    setSaving(false);
    if (res.error) return toast(errMsg(res.error), "erro");
    toast(client ? "Cadastro atualizado." : "Cliente cadastrado.");
    router.push(`/clientes/${res.data.id}`);
    router.refresh();
  };

  const areaDemands = demandTypes.filter((d) => d.area_id === f.practice_area_id && d.active);

  return (
    <form onSubmit={save} className="space-y-4">
      <Section title="Identificação">
        <Field label="Nome completo *" className="sm:col-span-2 lg:col-span-4"><Input required {...inp("full_name")} /></Field>
        <Field label="CPF" hint={cpfDigits.length === 11 && !isValidCPF(cpfDigits) ? <span className="text-amber-600">Dígitos verificadores não conferem — confira o número.</span> : undefined}>
          <Input inputMode="numeric" {...inp("cpf")} onBlur={() => set("cpf", fmtCPF(f.cpf))} placeholder="000.000.000-00" />
        </Field>
        <Field label="RG"><Input {...inp("rg")} /></Field>
        <Field label="Data de nascimento"><Input type="date" {...inp("birth_date")} /></Field>
        <Field label="Nacionalidade"><Input {...inp("nationality")} /></Field>
        <Field label="Estado civil">
          <Select {...inp("marital_status")}>
            <option value="">—</option>
            {["Solteiro(a)", "Casado(a)", "União estável", "Divorciado(a)", "Separado(a)", "Viúvo(a)"].map((v) => <option key={v}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Profissão"><Input {...inp("profession")} /></Field>
        {dup && (
          <div className="flex items-start gap-2 rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300 sm:col-span-2 lg:col-span-4">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>Possível cadastro duplicado: este CPF já pertence a <Link className="font-semibold underline" href={`/clientes/${dup.id}`}>{dup.full_name}</Link>.</span>
          </div>
        )}
      </Section>

      <Section title="Contato">
        <Field label="Telefone"><Input inputMode="tel" {...inp("phone")} onBlur={() => set("phone", fmtPhone(f.phone) === "—" ? "" : fmtPhone(f.phone))} /></Field>
        <Field label="WhatsApp" hint={<button type="button" className="text-brand" onClick={() => set("whatsapp", f.phone ?? "")}>usar o mesmo telefone</button>}>
          <Input inputMode="tel" {...inp("whatsapp")} onBlur={() => set("whatsapp", fmtPhone(f.whatsapp) === "—" ? "" : fmtPhone(f.whatsapp))} />
        </Field>
        <Field label="Telefone para recado"><Input inputMode="tel" {...inp("phone_message")} /></Field>
        <Field label="Falar com (recado)"><Input {...inp("phone_message_contact")} placeholder="Ex.: filha Joana" /></Field>
        <Field label="E-mail" className="sm:col-span-2"><Input type="email" {...inp("email")} /></Field>
      </Section>

      <Section title="Endereço">
        <Field label="CEP" hint={cepLoading ? "Buscando…" : "Preenche o endereço automaticamente"}>
          <Input inputMode="numeric" {...inp("cep")} onBlur={lookupCep} placeholder="00000-000" />
        </Field>
        <Field label="Logradouro" className="sm:col-span-1 lg:col-span-2"><Input {...inp("street")} /></Field>
        <Field label="Número"><Input {...inp("street_number")} /></Field>
        <Field label="Complemento"><Input {...inp("complement")} /></Field>
        <Field label="Bairro"><Input {...inp("neighborhood")} /></Field>
        <Field label="Cidade"><Input {...inp("city")} /></Field>
        <Field label="UF"><Input maxLength={2} {...inp("state")} onBlur={() => set("state", (f.state ?? "").toUpperCase())} /></Field>
      </Section>

      <Section title="Representante legal (quando houver)">
        <Field label="Nome" className="sm:col-span-2"><Input {...inp("legal_rep_name")} /></Field>
        <Field label="CPF"><Input inputMode="numeric" {...inp("legal_rep_cpf")} onBlur={() => set("legal_rep_cpf", fmtCPF(f.legal_rep_cpf) === "—" ? "" : fmtCPF(f.legal_rep_cpf))} /></Field>
        <Field label="Parentesco/vínculo"><Input {...inp("legal_rep_relationship")} placeholder="Mãe, curador(a)…" /></Field>
        <Field label="Telefone"><Input inputMode="tel" {...inp("legal_rep_phone")} /></Field>
        <Field label="Outros dados do representante" className="sm:col-span-2 lg:col-span-3"><Textarea className="min-h-16" {...inp("legal_rep_details")} placeholder="RG, endereço, estado civil, profissão…" /></Field>
      </Section>

      <Section title="Atendimento">
        <Field label="Data de entrada"><Input type="date" {...inp("entry_date")} /></Field>
        <Field label="Origem / indicação"><Input {...inp("referral_source")} placeholder="Instagram, indicação de…" /></Field>
        <Field label="Advogada responsável">
          <Select value={f.responsible_id ?? ""} onChange={(e) => set("responsible_id", e.target.value || null)}>
            <option value="">—</option>
            {team.filter((u) => u.active && u.role !== "assistente").map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </Select>
        </Field>
        <Field label="Situação atual">
          <Select value={f.status_id ?? ""} onChange={(e) => set("status_id", e.target.value || null)}>
            <option value="">—</option>
            {statuses.filter((s) => s.active || s.id === f.status_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Área de atuação">
          <Select value={f.practice_area_id ?? ""} onChange={(e) => setF((s) => ({ ...s, practice_area_id: e.target.value || null, demand_type_id: null }))}>
            <option value="">—</option>
            {areas.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label="Tipo de demanda">
          <Select value={f.demand_type_id ?? ""} onChange={(e) => set("demand_type_id", e.target.value || null)} disabled={!f.practice_area_id}>
            <option value="">—</option>
            {areaDemands.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </Field>
        <Field label="Etiquetas" className="sm:col-span-2">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1.5">
            {f.tags?.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 rounded-full bg-brand/12 px-2 py-0.5 text-xs text-brand">
                {t}<button type="button" onClick={() => set("tags", f.tags!.filter((x) => x !== t))} aria-label={`Remover ${t}`}><X className="size-3" /></button>
              </span>
            ))}
            <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} placeholder="Digite e tecle Enter"
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); } }}
              onBlur={addTag} className="min-w-28 flex-1 bg-transparent py-0.5 text-sm outline-none" />
          </div>
        </Field>
      </Section>

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <Button type="button" onClick={() => router.back()}>Cancelar</Button>
        <Button type="submit" variant="primary" loading={saving} disabled={!!dup}>{client ? "Salvar alterações" : "Cadastrar cliente"}</Button>
      </div>
    </form>
  );
}
