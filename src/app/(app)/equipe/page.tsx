"use client";

import { useEffect, useState } from "react";
import { UserPlus, ShieldCheck, Pencil } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, errMsg, useToast } from "@/components/ui";
import { fmtDateTime, initials } from "@/lib/format";
import { PERM_LABELS, ROLE_LABELS, type Perm, type Profile, type Role } from "@/lib/types";
import { inviteMember } from "./actions";

const DEFAULTS: Record<Role, Perm[]> = {
  admin: Object.keys(PERM_LABELS) as Perm[],
  advogada: ["view_private_notes", "delete_movements", "delete_documents", "view_audit", "export_data"],
  assistente: [],
};

type Access = { id: number; at: string; user_id: string; action: string; client_id: string | null };

export default function EquipePage() {
  const { team, can, me, reloadLookups, byId } = useApp();
  const toast = useToast();
  const [invite, setInvite] = useState(false);
  const [inv, setInv] = useState({ email: "", full_name: "", role: "assistente" as Role });
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Profile | null>(null);
  const [access, setAccess] = useState<Access[]>([]);

  const manage = can("manage_team");
  useEffect(() => {
    if (manage) supabaseBrowser().from("access_log").select("*").order("at", { ascending: false }).limit(50).then(({ data }) => setAccess(data ?? []));
  }, [manage]);

  const sendInvite = async () => {
    setBusy(true);
    const r = await inviteMember(inv);
    setBusy(false);
    if (r.error) return toast(r.error, "erro");
    toast("Convite enviado por e-mail."); setInvite(false); setInv({ email: "", full_name: "", role: "assistente" }); reloadLookups();
  };

  const saveEdit = async () => {
    if (!edit) return;
    const { error } = await supabaseBrowser().from("profiles")
      .update({ full_name: edit.full_name, role: edit.role, active: edit.active, permissions: edit.permissions }).eq("id", edit.id);
    if (error) return toast(errMsg(error), "erro");
    toast("Integrante atualizado."); setEdit(null); reloadLookups();
  };

  const effective = (p: Profile, k: Perm) => p.role === "admin" || (p.permissions[k] ?? DEFAULTS[p.role].includes(k));

  return (
    <>
      <PageHeader title="Equipe" subtitle="Usuários, perfis de acesso e permissões individuais"
        actions={manage && <Button variant="primary" onClick={() => setInvite(true)}><UserPlus className="size-4" /> Convidar integrante</Button>} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {team.map((u) => (
          <Card key={u.id} className="p-4">
            <div className="flex items-start gap-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-brand/15 text-sm font-semibold text-brand">{initials(u.full_name)}</span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{u.full_name} {u.id === me.id && <span className="text-xs text-muted">(você)</span>}</div>
                <div className="truncate text-xs text-muted">{u.email}</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  <Badge color={u.role === "admin" ? "#8a6a3b" : u.role === "advogada" ? "#2563eb" : "#64748b"}>{ROLE_LABELS[u.role]}</Badge>
                  {!u.active && <Badge color="#dc2626">Inativo</Badge>}
                </div>
              </div>
              {manage && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...u, permissions: { ...u.permissions } })}><Pencil className="size-3.5" /></Button>}
            </div>
            <ul className="mt-3 space-y-0.5 text-xs text-muted">
              {(Object.keys(PERM_LABELS) as Perm[]).filter((k) => effective(u, k)).map((k) => <li key={k}>✓ {PERM_LABELS[k]}</li>)}
              {u.role !== "admin" && !(Object.keys(PERM_LABELS) as Perm[]).some((k) => effective(u, k)) && <li>Acesso básico: clientes, andamentos, anotações gerais e documentos.</li>}
            </ul>
          </Card>
        ))}
      </div>

      {manage && (
        <Card className="mt-6">
          <h2 className="flex items-center gap-2 border-b border-line px-5 py-3 font-semibold"><ShieldCheck className="size-4 text-brand" /> Registro de acessos recentes</h2>
          {access.length === 0 ? <Empty title="Sem registros" /> : (
            <ul className="divide-y divide-line text-sm">
              {access.map((a) => (
                <li key={a.id} className="flex flex-wrap gap-x-3 px-5 py-2">
                  <span className="w-36 text-xs text-muted">{fmtDateTime(a.at)}</span>
                  <span className="font-medium">{byId.user(a.user_id)?.full_name ?? "—"}</span>
                  <span className="text-muted">{({ login: "entrou no sistema", view_client: "abriu pasta de cliente", download: "baixou documento", download_zip: "baixou documentos (.zip)", view_document: "visualizou documento", export: "exportou dados do titular", print: "imprimiu histórico" } as Record<string, string>)[a.action] ?? a.action}</span>
                  {a.client_id && <a className="text-brand" href={`/clientes/${a.client_id}`}>ver cliente</a>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Modal open={invite} onClose={() => setInvite(false)} title="Convidar integrante"
        footer={<><Button onClick={() => setInvite(false)}>Cancelar</Button><Button variant="primary" loading={busy} onClick={sendInvite}>Enviar convite</Button></>}>
        <div className="space-y-4">
          <Field label="Nome completo"><Input value={inv.full_name} onChange={(e) => setInv({ ...inv, full_name: e.target.value })} /></Field>
          <Field label="E-mail"><Input type="email" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></Field>
          <Field label="Perfil"><Select value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value as Role })}>{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <p className="text-xs text-muted">A pessoa receberá um e-mail para definir a própria senha.</p>
        </div>
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Editar integrante"
        footer={<><Button onClick={() => setEdit(null)}>Cancelar</Button><Button variant="primary" onClick={saveEdit}>Salvar</Button></>}>
        {edit && (
          <div className="space-y-4">
            <Field label="Nome"><Input value={edit.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></Field>
            <Field label="Perfil"><Select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Acesso ativo</label>
            {edit.role !== "admin" && (
              <div>
                <div className="mb-2 text-xs font-medium text-muted">Permissões individuais</div>
                <div className="space-y-2">
                  {(Object.keys(PERM_LABELS) as Perm[]).map((k) => (
                    <div key={k} className="flex items-center justify-between gap-2 text-sm">
                      <span>{PERM_LABELS[k]}</span>
                      <Select className="w-40 py-1 text-xs" value={edit.permissions[k] === undefined ? "" : String(edit.permissions[k])}
                        onChange={(e) => { const p = { ...edit.permissions }; if (e.target.value === "") delete p[k]; else p[k] = e.target.value === "true"; setEdit({ ...edit, permissions: p }); }}>
                        <option value="">Padrão ({DEFAULTS[edit.role].includes(k) ? "sim" : "não"})</option>
                        <option value="true">Permitir</option><option value="false">Negar</option>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
