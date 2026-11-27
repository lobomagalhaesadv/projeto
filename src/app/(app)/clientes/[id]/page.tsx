"use client";

import Link from "next/link";
import { Suspense, use, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  MessageCircle, Plus, CheckSquare, Paperclip, Pencil, Phone, Camera, MoreHorizontal, FileJson, Trash2, Clock, CalendarDays, Wallet,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, Empty, Select, Spinner, Tabs, errMsg, useToast } from "@/components/ui";
import { Timeline } from "@/components/movements";
import { NotesPanel } from "@/components/notes";
import { CasesPanel } from "@/components/cases";
import { DocumentsPanel } from "@/components/documents";
import { AuditPanel } from "@/components/audit";
import { signedUrl } from "@/lib/documents";
import { daysSince, fmtCEP, fmtCPF, fmtDate, fmtPhone, initials, whatsappLink } from "@/lib/format";
import type { Case, Client } from "@/lib/types";

type Tab = "dados" | "andamentos" | "anotacoes" | "processos" | "documentos" | "tarefas" | "agenda" | "financeiro" | "historico";

function Profile({ id }: { id: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const { byId, statuses, can } = useApp();
  const [c, setC] = useState<Client | null | undefined>(undefined);
  const [cases, setCases] = useState<Case[]>([]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>((sp.get("aba") as Tab) || "andamentos");
  const [newMov, setNewMov] = useState(false);
  const [menu, setMenu] = useState(false);

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [cl, ks] = await Promise.all([
      sb.from("clients").select("*").eq("id", id).maybeSingle(),
      sb.from("cases").select("*").eq("client_id", id).is("deleted_at", null).order("created_at"),
    ]);
    setC(cl.data); setCases(ks.data ?? []);
    if (cl.data?.photo_path) signedUrl(cl.data.photo_path).then(setPhoto).catch(() => setPhoto(null));
  }, [id]);

  useEffect(() => { load(); supabaseBrowser().rpc("log_access", { p_action: "view_client", p_client: id }); }, [load, id]);

  const changeTab = (t: Tab) => { setTab(t); const n = new URLSearchParams(sp.toString()); n.set("aba", t); router.replace(`/clientes/${id}?${n}`, { scroll: false }); };

  const changeStatus = async (statusId: string) => {
    const { error } = await supabaseBrowser().from("clients").update({ status_id: statusId || null }).eq("id", id);
    if (error) toast(errMsg(error), "erro"); else { toast("Situação atualizada."); load(); }
  };

  const uploadPhoto = async (f?: File) => {
    if (!f || !c) return;
    if (!f.type.startsWith("image/")) return toast("Envie uma imagem.", "erro");
    const sb = supabaseBrowser();
    const path = `clientes/${c.id}/foto-${crypto.randomUUID()}`;
    const up = await sb.storage.from("documentos").upload(path, f, { contentType: f.type });
    if (up.error) return toast(errMsg(up.error), "erro");
    const { error } = await sb.from("clients").update({ photo_path: path }).eq("id", c.id);
    if (error) return toast(errMsg(error), "erro");
    load();
  };

  const exportData = async () => {
    setMenu(false);
    const { data, error } = await supabaseBrowser().rpc("export_client_data", { p_client: id });
    if (error) return toast(errMsg(error), "erro");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `dados-titular-${c?.full_name.replace(/\s+/g, "-").toLowerCase()}.json`; a.click();
  };

  const remove = async () => {
    setMenu(false);
    if (!confirm(`Excluir o cliente “${c?.full_name}”? O cadastro sai das listagens, mas fica retido e auditado e pode ser restaurado pela administração.`)) return;
    const { error } = await supabaseBrowser().from("clients").update({ deleted_at: new Date().toISOString() }).eq("id", id);
    if (error) return toast(errMsg(error), "erro");
    toast("Cliente excluído."); router.replace("/clientes");
  };

  if (c === undefined) return <Spinner />;
  if (c === null) return <Card><Empty title="Cliente não encontrado">O cadastro não existe, foi excluído ou você não tem acesso.</Empty></Card>;

  const st = byId.status(c.status_id);
  const wa = whatsappLink(c.whatsapp || c.phone);
  const stale = daysSince(c.last_movement_at ?? c.created_at);

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "andamentos", label: "Andamentos" }, { id: "anotacoes", label: "Anotações" },
    { id: "processos", label: "Processos e requerimentos", count: cases.length }, { id: "documentos", label: "Documentos" },
    { id: "dados", label: "Dados cadastrais" }, { id: "tarefas", label: "Tarefas" }, { id: "agenda", label: "Agenda" },
    ...(can("view_financial") ? [{ id: "financeiro" as Tab, label: "Financeiro" }] : []),
    { id: "historico", label: "Histórico de alterações" },
  ];

  return (
    <>
      {c.deleted_at && <div className="mb-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-700">Este cliente foi excluído em {fmtDate(c.deleted_at)}.</div>}
      <Card className="mb-6 p-5">
        <div className="flex flex-col gap-5 md:flex-row md:items-start">
          <label className="group relative size-20 shrink-0 cursor-pointer overflow-hidden rounded-2xl bg-brand/12" title="Alterar fotografia">
            {photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={photo} alt="" className="size-full object-cover" />
              : <span className="flex size-full items-center justify-center font-serif text-2xl font-semibold text-brand">{initials(c.full_name)}</span>}
            <span className="absolute inset-0 hidden items-center justify-center bg-black/40 text-white group-hover:flex"><Camera className="size-5" /></span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadPhoto(e.target.files?.[0])} />
          </label>

          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-3xl font-semibold leading-tight">{c.full_name}</h1>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span>CPF: {fmtCPF(c.cpf)}</span>
              {(c.phone || c.whatsapp) && <span className="inline-flex items-center gap-1"><Phone className="size-3.5" />{fmtPhone(c.phone || c.whatsapp)}</span>}
              <span>Responsável: <span className="text-ink">{byId.user(c.responsible_id)?.full_name ?? "—"}</span></span>
              <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />Último andamento: <span className={stale !== null && stale > 30 ? "text-red-600" : "text-ink"}>{c.last_movement_at ? fmtDate(c.last_movement_at) : "nenhum"}</span></span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="relative">
                <Select value={c.status_id ?? ""} onChange={(e) => changeStatus(e.target.value)} aria-label="Situação atual"
                  className="w-auto rounded-full py-1 pl-3 text-xs font-medium" style={st ? { color: st.color, borderColor: st.color + "66", backgroundColor: st.color + "14" } : undefined}>
                  <option value="">Sem situação</option>
                  {statuses.filter((s) => s.active || s.id === c.status_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </div>
              {byId.area(c.practice_area_id) && <Badge color={byId.area(c.practice_area_id)!.color}>{byId.area(c.practice_area_id)!.name}</Badge>}
              {byId.demand(c.demand_type_id) && <Badge>{byId.demand(c.demand_type_id)!.name}</Badge>}
              {c.tags.map((t) => <Link key={t} href={`/clientes?etiqueta=${encodeURIComponent(t)}`}><Badge className="bg-surface-2 text-muted">#{t}</Badge></Link>)}
            </div>
          </div>

          <div className="no-print flex flex-wrap gap-2 md:max-w-xs md:justify-end">
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer"><Button className="border-green-600/40 text-green-700 dark:text-green-400"><MessageCircle className="size-4" /> WhatsApp</Button></a>}
            <Button variant="primary" onClick={() => { changeTab("andamentos"); setNewMov(true); }}><Plus className="size-4" /> Andamento</Button>
            <Link href={`/tarefas?cliente=${c.id}`}><Button title="Módulo de tarefas: Etapa 2"><CheckSquare className="size-4" /> Tarefa</Button></Link>
            <Button onClick={() => changeTab("documentos")}><Paperclip className="size-4" /> Anexar</Button>
            <Link href={`/clientes/${c.id}/editar`}><Button><Pencil className="size-4" /> Editar</Button></Link>
            <div className="relative">
              <Button variant="ghost" onClick={() => setMenu(!menu)} aria-label="Mais ações"><MoreHorizontal className="size-4" /></Button>
              {menu && (
                <div className="absolute right-0 z-20 mt-1 w-60 rounded-xl border border-line bg-surface p-1 shadow-lg">
                  {can("export_data") && <button onClick={exportData} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2"><FileJson className="size-4" /> Exportar dados do titular (LGPD)</button>}
                  {can("delete_clients") && !c.deleted_at && <button onClick={remove} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-surface-2"><Trash2 className="size-4" /> Excluir cliente</button>}
                  {!can("export_data") && !can("delete_clients") && <p className="px-3 py-2 text-xs text-muted">Sem ações adicionais para seu perfil.</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      <Tabs tabs={tabs} value={tab} onChange={changeTab} />
      <div className="mt-5">
        {tab === "andamentos" && <Timeline clientId={c.id} cases={cases} onChanged={load} openNew={newMov} setOpenNew={setNewMov} />}
        {tab === "anotacoes" && <NotesPanel clientId={c.id} />}
        {tab === "processos" && <CasesPanel clientId={c.id} cases={cases} reload={load} />}
        {tab === "documentos" && <DocumentsPanel clientId={c.id} cases={cases} clientName={c.full_name} />}
        {tab === "dados" && <ClientData c={c} />}
        {tab === "tarefas" && <Card><Empty icon={<CheckSquare className="size-8" />} title="Tarefas e pendências — Etapa 2">As tarefas vinculadas a este cliente aparecerão aqui.</Empty></Card>}
        {tab === "agenda" && <Card><Empty icon={<CalendarDays className="size-8" />} title="Agenda — Etapa 2">Audiências, perícias e prazos deste cliente aparecerão aqui.</Empty></Card>}
        {tab === "financeiro" && <Card><Empty icon={<Wallet className="size-8" />} title="Financeiro — Etapa 3">Honorários, parcelas e repasses deste cliente aparecerão aqui.</Empty></Card>}
        {tab === "historico" && <AuditPanel clientId={c.id} />}
      </div>
    </>
  );
}

function ClientData({ c }: { c: Client }) {
  const { byId } = useApp();
  const G = ({ title, rows }: { title: string; rows: [string, string | null | undefined][] }) => (
    <Card className="p-5">
      <h3 className="mb-3 font-semibold">{title}</h3>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows.map(([l, v]) => <div key={l}><dt className="text-xs text-muted">{l}</dt><dd className="text-sm">{v || "—"}</dd></div>)}
      </dl>
    </Card>
  );
  const addr = [c.street, c.street_number, c.complement, c.neighborhood, c.city && `${c.city}${c.state ? "/" + c.state : ""}`].filter(Boolean).join(", ");
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <G title="Identificação" rows={[["Nome completo", c.full_name], ["CPF", fmtCPF(c.cpf)], ["RG", c.rg], ["Data de nascimento", fmtDate(c.birth_date)],
        ["Nacionalidade", c.nationality], ["Estado civil", c.marital_status], ["Profissão", c.profession]]} />
      <G title="Contato e endereço" rows={[["Telefone", fmtPhone(c.phone)], ["WhatsApp", fmtPhone(c.whatsapp)],
        ["Telefone para recado", c.phone_message ? `${fmtPhone(c.phone_message)}${c.phone_message_contact ? ` (${c.phone_message_contact})` : ""}` : null],
        ["E-mail", c.email], ["CEP", fmtCEP(c.cep)], ["Endereço", addr]]} />
      <G title="Representante legal" rows={[["Nome", c.legal_rep_name], ["CPF", c.legal_rep_cpf && fmtCPF(c.legal_rep_cpf)], ["Vínculo", c.legal_rep_relationship],
        ["Telefone", c.legal_rep_phone && fmtPhone(c.legal_rep_phone)], ["Outros dados", c.legal_rep_details]]} />
      <G title="Atendimento" rows={[["Data de entrada", fmtDate(c.entry_date)], ["Origem/indicação", c.referral_source],
        ["Advogada responsável", byId.user(c.responsible_id)?.full_name], ["Área", byId.area(c.practice_area_id)?.name],
        ["Tipo de demanda", byId.demand(c.demand_type_id)?.name], ["Situação", byId.status(c.status_id)?.name],
        ["Cadastrado por", `${byId.user(c.created_by)?.full_name ?? "—"} em ${fmtDate(c.created_at)}`],
        ["Última alteração", `${byId.user(c.updated_by)?.full_name ?? "—"} em ${fmtDate(c.updated_at)}`]]} />
    </div>
  );
}

export default function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<Spinner />}><Profile id={id} /></Suspense>;
}
