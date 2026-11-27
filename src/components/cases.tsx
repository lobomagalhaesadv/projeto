"use client";

import { useEffect, useState } from "react";
import { Plus, Pencil, Scale, Landmark, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "./app-context";
import { RichView } from "./rich-text";
import { Badge, Button, Card, Empty, Field, Input, Modal, Select, Textarea, errMsg, useToast } from "./ui";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/format";
import type { Case, Movement } from "@/lib/types";

const KIND_LABEL = { administrativo: "Administrativo", judicial: "Judicial", extrajudicial: "Extrajudicial" } as const;

export function CaseModal({ open, onClose, clientId, item, onSaved }: {
  open: boolean; onClose: () => void; clientId: string; item?: Case | null; onSaved: () => void;
}) {
  const { areas, demandTypes, team } = useApp();
  const toast = useToast();
  const [f, setF] = useState<Partial<Case>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setF(item ?? { kind: "administrativo" }); }, [open, item]);
  const inp = (k: keyof Case) => ({ value: (f[k] as string) ?? "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });

  const save = async () => {
    if (!f.title?.trim()) return toast("Informe o tipo de ação ou benefício.", "erro");
    setSaving(true);
    const p: Record<string, unknown> = { ...f };
    for (const k of ["id", "created_at", "updated_at", "created_by", "updated_by", "last_movement_at", "deleted_at", "deleted_by", "client_id"]) delete p[k];
    for (const [k, v] of Object.entries(p)) if (v === "") p[k] = null;
    if (p.claim_value) { const v = String(p.claim_value); p.claim_value = Number(v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v); }
    const sb = supabaseBrowser();
    const { error } = item ? await sb.from("cases").update(p).eq("id", item.id) : await sb.from("cases").insert({ ...p, client_id: clientId });
    setSaving(false);
    if (error) return toast(errMsg(error), "erro");
    toast("Demanda salva."); onSaved(); onClose();
  };

  const isJud = f.kind === "judicial";
  return (
    <Modal open={open} onClose={onClose} wide title={item ? "Editar processo/requerimento" : "Novo processo/requerimento"}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Natureza">
          <Select {...inp("kind")}>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        </Field>
        <Field label="Área">
          <Select value={f.practice_area_id ?? ""} onChange={(e) => setF({ ...f, practice_area_id: e.target.value || null, demand_type_id: null })}>
            <option value="">—</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label="Categoria">
          <Select value={f.demand_type_id ?? ""} onChange={(e) => {
            const d = demandTypes.find((x) => x.id === e.target.value);
            setF({ ...f, demand_type_id: e.target.value || null, title: f.title || d?.name || "" });
          }}>
            <option value="">—</option>{demandTypes.filter((d) => d.area_id === f.practice_area_id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        </Field>
        <Field label="Tipo de ação ou benefício *" className="sm:col-span-3"><Input {...inp("title")} placeholder="Ex.: BPC/LOAS à pessoa com deficiência" /></Field>
        <Field label="Nº do processo judicial"><Input {...inp("process_number")} placeholder="0000000-00.0000.0.00.0000" /></Field>
        <Field label="Nº do benefício (NB)"><Input {...inp("benefit_number")} /></Field>
        <Field label="Protocolo administrativo"><Input {...inp("admin_protocol")} /></Field>
        <Field label="DER"><Input type="date" {...inp("der")} /></Field>
        <Field label="Data de ajuizamento"><Input type="date" {...inp("filing_date")} /></Field>
        <Field label="Valor da causa (R$)"><Input inputMode="decimal" {...inp("claim_value")} /></Field>
        {isJud ? <>
          <Field label="Tribunal"><Input {...inp("court")} placeholder="TRF5, TRT7, TJCE…" /></Field>
          <Field label="Vara"><Input {...inp("court_division")} /></Field>
        </> : <Field label="Órgão administrativo"><Input {...inp("admin_body")} placeholder="INSS – APS…" /></Field>}
        <Field label="Parte contrária"><Input {...inp("opposing_party")} /></Field>
        <Field label="Advogada responsável">
          <Select value={f.responsible_id ?? ""} onChange={(e) => setF({ ...f, responsible_id: e.target.value || null })}>
            <option value="">—</option>{team.filter((u) => u.role !== "assistente").map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </Select>
        </Field>
        <Field label="Fase atual"><Input {...inp("phase")} placeholder="Instrução, sentença, recurso…" /></Field>
        <Field label="Situação"><Input {...inp("status")} placeholder="Ativo, suspenso, encerrado…" /></Field>
        <Field label="Observações específicas" className="sm:col-span-3"><Textarea {...inp("notes")} /></Field>
      </div>
    </Modal>
  );
}

function CaseHistory({ caseId }: { caseId: string }) {
  const { byId } = useApp();
  const [items, setItems] = useState<Movement[] | null>(null);
  useEffect(() => {
    supabaseBrowser().from("movements").select("*").eq("case_id", caseId).is("deleted_at", null).order("occurred_at", { ascending: false })
      .then(({ data }) => setItems(data ?? []));
  }, [caseId]);
  if (!items) return null;
  if (!items.length) return <p className="text-sm text-muted">Nenhum andamento vinculado a esta demanda.</p>;
  return (
    <ol className="space-y-3 border-l border-line pl-4">
      {items.map((m) => (
        <li key={m.id}>
          <div className="text-xs text-muted">{fmtDateTime(m.occurred_at)} · {byId.category(m.category_id)?.name ?? "Sem categoria"} · {byId.user(m.author_id)?.full_name}</div>
          {m.title && <div className="font-medium">{m.title}</div>}
          <RichView html={m.body_html} />
        </li>
      ))}
    </ol>
  );
}

export function CasesPanel({ clientId, cases, reload }: { clientId: string; cases: Case[]; reload: () => void }) {
  const { byId, can } = useApp();
  const toast = useToast();
  const [editing, setEditing] = useState<Case | null>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const remove = async (k: Case) => {
    if (!confirm(`Excluir “${k.title}”? O registro permanece na auditoria.`)) return;
    const { error } = await supabaseBrowser().from("cases").update({ deleted_at: new Date().toISOString() }).eq("id", k.id);
    if (error) toast(errMsg(error), "erro"); else { toast("Demanda excluída."); reload(); }
  };

  const Row = ({ l, v }: { l: string; v?: string | null }) => v ? <div><dt className="text-xs text-muted">{l}</dt><dd className="text-sm">{v}</dd></div> : null;

  return (
    <div>
      <div className="mb-4 flex justify-end"><Button variant="primary" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="size-4" /> Novo processo/requerimento</Button></div>
      {cases.length === 0 ? <Card><Empty icon={<Scale className="size-8" />} title="Nenhuma demanda cadastrada">Um mesmo cliente pode ter vários processos e requerimentos.</Empty></Card> : (
        <div className="space-y-3">
          {cases.map((k) => (
            <Card key={k.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-brand/10 p-2 text-brand">{k.kind === "judicial" ? <Scale className="size-5" /> : <Landmark className="size-5" />}</div>
                  <div>
                    <h3 className="font-semibold">{k.title}</h3>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge>{KIND_LABEL[k.kind]}</Badge>
                      {k.phase && <Badge color="#2563eb">{k.phase}</Badge>}
                      {k.status && <Badge color="#16a34a">{k.status}</Badge>}
                    </div>
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => { setEditing(k); setOpen(true); }}><Pencil className="size-3.5" /> Editar</Button>
                  {can("delete_clients") && <Button size="sm" variant="ghost" onClick={() => remove(k)}><Trash2 className="size-3.5" /></Button>}
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <Row l="Nº do processo" v={k.process_number} /><Row l="NB" v={k.benefit_number} /><Row l="Protocolo" v={k.admin_protocol} />
                <Row l="DER" v={k.der && fmtDate(k.der)} /><Row l="Ajuizamento" v={k.filing_date && fmtDate(k.filing_date)} />
                <Row l="Tribunal" v={k.court} /><Row l="Vara" v={k.court_division} /><Row l="Órgão" v={k.admin_body} />
                <Row l="Parte contrária" v={k.opposing_party} /><Row l="Responsável" v={byId.user(k.responsible_id)?.full_name} />
                <Row l="Valor da causa" v={k.claim_value ? fmtMoney(k.claim_value) : null} />
                <Row l="Última movimentação" v={k.last_movement_at && fmtDate(k.last_movement_at)} />
              </dl>
              {k.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-sm">{k.notes}</p>}
              <button className="mt-3 inline-flex items-center gap-1 text-sm text-brand" onClick={() => setExpanded(expanded === k.id ? null : k.id)}>
                {expanded === k.id ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />} Histórico desta demanda
              </button>
              {expanded === k.id && <div className="mt-3"><CaseHistory caseId={k.id} /></div>}
            </Card>
          ))}
        </div>
      )}
      <CaseModal open={open} onClose={() => setOpen(false)} clientId={clientId} item={editing} onSaved={reload} />
    </div>
  );
}
