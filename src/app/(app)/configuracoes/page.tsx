"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, Upload } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { Button, Card, Empty, Field, Input, PageHeader, Select, Tabs, errMsg, useToast } from "@/components/ui";
import type { Settings } from "@/lib/types";

type Tab = "escritorio" | "situacoes" | "categorias" | "areas" | "demandas" | "pastas";
type Row = { id: string; name: string; color?: string; position: number; active: boolean; is_final?: boolean; area_id?: string };

function LookupEditor({ table, hasColor = true, hasFinal, areaId, onChange }: {
  table: string; hasColor?: boolean; hasFinal?: boolean; areaId?: string; onChange: () => void;
}) {
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [name, setName] = useState("");

  const load = async () => {
    let q = supabaseBrowser().from(table).select("*").order("position");
    if (areaId) q = q.eq("area_id", areaId);
    const { data } = await q; setRows(data ?? []);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [table, areaId]);

  const done = (error: unknown) => { if (error) toast(errMsg(error), "erro"); else { load(); onChange(); } };
  const update = async (id: string, patch: Partial<Row>) => done((await supabaseBrowser().from(table).update(patch).eq("id", id)).error);
  const add = async () => {
    if (!name.trim()) return;
    const pos = Math.max(0, ...rows.map((r) => r.position)) + 1;
    done((await supabaseBrowser().from(table).insert({ name: name.trim(), position: pos, ...(areaId ? { area_id: areaId } : {}) })).error);
    setName("");
  };
  const remove = async (r: Row) => {
    if (!confirm(`Remover “${r.name}”?`)) return;
    const { error } = await supabaseBrowser().from(table).delete().eq("id", r.id);
    if (error?.code === "23503") toast("Este item está em uso. Desative-o em vez de remover.", "erro"); else done(error);
  };
  const move = async (i: number, dir: -1 | 1) => {
    const a = rows[i], b = rows[i + dir];
    if (!a || !b) return;
    const sb = supabaseBrowser();
    await sb.from(table).update({ position: b.position }).eq("id", a.id);
    done((await sb.from(table).update({ position: a.position === b.position ? a.position + dir : a.position }).eq("id", b.id)).error);
  };

  return (
    <Card className="divide-y divide-line">
      {rows.length === 0 && <Empty title="Nenhum item" />}
      {rows.map((r, i) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
          <div className="flex flex-col">
            <button onClick={() => move(i, -1)} className="text-muted hover:text-ink" aria-label="Subir"><ArrowUp className="size-3.5" /></button>
            <button onClick={() => move(i, 1)} className="text-muted hover:text-ink" aria-label="Descer"><ArrowDown className="size-3.5" /></button>
          </div>
          {hasColor && <input type="color" value={r.color ?? "#64748b"} onChange={(e) => setRows(rows.map((x) => x.id === r.id ? { ...x, color: e.target.value } : x))}
            onBlur={(e) => update(r.id, { color: e.target.value })} className="h-8 w-8 cursor-pointer rounded border border-line" aria-label="Cor" />}
          <Input className="min-w-40 flex-1" defaultValue={r.name} onBlur={(e) => e.target.value.trim() && e.target.value !== r.name && update(r.id, { name: e.target.value.trim() })} />
          {hasFinal && <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" checked={!!r.is_final} onChange={(e) => update(r.id, { is_final: e.target.checked })} /> conta como finalizado</label>}
          <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" checked={r.active} onChange={(e) => update(r.id, { active: e.target.checked })} /> ativo</label>
          <button onClick={() => remove(r)} className="rounded p-1.5 text-muted hover:text-red-600" aria-label="Remover"><Trash2 className="size-4" /></button>
        </div>
      ))}
      <div className="flex gap-2 p-3">
        <Input placeholder="Novo item…" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <Button onClick={add}><Plus className="size-4" /> Adicionar</Button>
      </div>
    </Card>
  );
}

export default function ConfigPage() {
  const { can, settings, setSettings, reloadLookups, areas } = useApp();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("escritorio");
  const [s, setS] = useState<Settings>(settings);
  const [area, setArea] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!area && areas[0]) setArea(areas[0].id); }, [areas, area]);

  if (!can("manage_settings")) return <><PageHeader title="Configurações" /><Card><Empty title="Acesso restrito">Somente a administração pode alterar as configurações.</Empty></Card></>;

  const save = async () => {
    setSaving(true);
    const { error } = await supabaseBrowser().from("office_settings").update({
      office_name: s.office_name, primary_color: s.primary_color, logo_url: s.logo_url,
      idle_timeout_minutes: s.idle_timeout_minutes, require_mfa: s.require_mfa, stale_days: s.stale_days,
    }).eq("id", true);
    setSaving(false);
    if (error) return toast(errMsg(error), "erro");
    setSettings(s); toast("Configurações salvas.");
  };

  const uploadLogo = async (f?: File) => {
    if (!f) return;
    const sb = supabaseBrowser();
    const path = `logo-${Date.now()}.${f.name.split(".").pop()}`;
    const { error } = await sb.storage.from("marca").upload(path, f, { contentType: f.type });
    if (error) return toast(errMsg(error), "erro");
    setS({ ...s, logo_url: sb.storage.from("marca").getPublicUrl(path).data.publicUrl });
  };

  return (
    <>
      <PageHeader title="Configurações" subtitle="Identidade visual, segurança e listas personalizáveis" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "escritorio", label: "Escritório e segurança" }, { id: "situacoes", label: "Situações do cliente" },
        { id: "categorias", label: "Categorias de andamento" }, { id: "areas", label: "Áreas de atuação" },
        { id: "demandas", label: "Tipos de demanda" }, { id: "pastas", label: "Pastas iniciais" },
      ]} />
      <div className="mt-5">
        {tab === "escritorio" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-4 p-5">
              <h2 className="font-semibold">Identidade visual</h2>
              <Field label="Nome do escritório"><Input value={s.office_name} onChange={(e) => setS({ ...s, office_name: e.target.value })} /></Field>
              <Field label="Cor principal">
                <div className="flex items-center gap-2">
                  <input type="color" value={s.primary_color} onChange={(e) => { setS({ ...s, primary_color: e.target.value }); document.documentElement.style.setProperty("--brand", e.target.value); }} className="h-10 w-14 cursor-pointer rounded border border-line" />
                  <Input value={s.primary_color} onChange={(e) => setS({ ...s, primary_color: e.target.value })} className="w-32" />
                  {["#8a6a3b", "#1e3a5f", "#5b2a3c", "#2f5d50", "#3f3f46"].map((c) => (
                    <button key={c} onClick={() => { setS({ ...s, primary_color: c }); document.documentElement.style.setProperty("--brand", c); }} className="size-7 rounded-full border-2 border-surface ring-1 ring-line" style={{ background: c }} aria-label={c} />
                  ))}
                </div>
              </Field>
              <Field label="Logomarca" hint="PNG, JPG, SVG ou WebP, até 2 MB. Aparece no menu lateral.">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {s.logo_url && <img src={s.logo_url} alt="Logo" className="size-14 rounded border border-line object-contain" />}
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-surface-2">
                    <Upload className="size-4" /> Enviar logo
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadLogo(e.target.files?.[0])} />
                  </label>
                  {s.logo_url && <Button size="sm" variant="ghost" onClick={() => setS({ ...s, logo_url: null })}>Remover</Button>}
                </div>
              </Field>
            </Card>
            <Card className="space-y-4 p-5">
              <h2 className="font-semibold">Segurança e rotina</h2>
              <Field label="Encerrar sessão após inatividade (minutos)"><Input type="number" min={5} max={480} value={s.idle_timeout_minutes} onChange={(e) => setS({ ...s, idle_timeout_minutes: Number(e.target.value) })} /></Field>
              <Field label="Alertar clientes sem atualização há (dias)"><Input type="number" min={1} max={365} value={s.stale_days} onChange={(e) => setS({ ...s, stale_days: Number(e.target.value) })} /></Field>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={s.require_mfa} onChange={(e) => setS({ ...s, require_mfa: e.target.checked })} />
                <span><span className="font-medium">Exigir autenticação em dois fatores de toda a equipe</span><br />
                  <span className="text-xs text-muted">Aplicado no banco de dados: sem o segundo fator, nenhum dado é retornado. Ative depois que todas tiverem configurado o 2FA em “Minha conta”.</span></span>
              </label>
            </Card>
            <div className="lg:col-span-2"><Button variant="primary" loading={saving} onClick={save}>Salvar configurações</Button></div>
          </div>
        )}
        {tab === "situacoes" && <LookupEditor table="client_statuses" hasFinal onChange={reloadLookups} />}
        {tab === "categorias" && <LookupEditor table="movement_categories" onChange={reloadLookups} />}
        {tab === "areas" && <LookupEditor table="practice_areas" onChange={reloadLookups} />}
        {tab === "demandas" && (
          <>
            <Field label="Área" className="mb-3 max-w-xs"><Select value={area} onChange={(e) => setArea(e.target.value)}>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
            {area && <LookupEditor table="demand_types" hasColor={false} areaId={area} onChange={reloadLookups} />}
          </>
        )}
        {tab === "pastas" && <><p className="mb-3 text-sm text-muted">Pastas criadas automaticamente para cada novo cliente.</p><LookupEditor table="folder_templates" hasColor={false} onChange={() => {}} /></>}
      </div>
    </>
  );
}
