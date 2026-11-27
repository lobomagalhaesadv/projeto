"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Pin, PinOff, Pencil, Trash2, Paperclip, History as HistoryIcon, Search, ArrowDownUp, FileDown, Plus, RotateCcw,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useApp } from "./app-context";
import { RichEditor, RichView } from "./rich-text";
import { Badge, Button, Card, Empty, Field, Input, Modal, Select, Spinner, Textarea, errMsg, useToast } from "./ui";
import { fmtDateTime, fromLocalInputs, htmlToText, toLocalInputs, cx, fmtBytes } from "@/lib/format";
import { uploadDocuments, signedUrl } from "@/lib/documents";
import type { Case, Doc, Movement } from "@/lib/types";

// ------------------------------------------------------------------
// Modal de criação/edição
// ------------------------------------------------------------------
export function MovementModal({
  open, onClose, onSaved, clientId, movement, cases, defaultCaseId, prefill,
}: {
  open: boolean; onClose: () => void; onSaved?: () => void;
  clientId?: string; movement?: Movement | null; cases?: Case[]; defaultCaseId?: string | null;
  prefill?: { title?: string; category?: string; body?: string };
}) {
  const { categories } = useApp();
  const toast = useToast();
  const [client, setClient] = useState<{ id: string; full_name: string } | null>(null);
  const [clientQuery, setClientQuery] = useState("");
  const [clientOpts, setClientOpts] = useState<{ id: string; full_name: string }[]>([]);
  const [caseList, setCaseList] = useState<Case[]>(cases ?? []);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [caseId, setCaseId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [html, setHtml] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const t = toLocalInputs(movement?.occurred_at);
    setDate(t.date); setTime(t.time);
    setTitle(movement?.title ?? prefill?.title ?? "");
    setCategory(movement?.category_id ?? (prefill?.category ? categories.find((c) => c.name === prefill.category)?.id ?? "" : ""));
    setCaseId(movement?.case_id ?? defaultCaseId ?? "");
    setHtml(movement?.body_html ?? prefill?.body ?? "");
    setText(movement?.body_text ?? "");
    setFiles([]);
    setClient(null); setClientQuery("");
  }, [open, movement, defaultCaseId, prefill, categories]);

  const cid = clientId ?? movement?.client_id ?? client?.id;

  useEffect(() => { if (cases) setCaseList(cases); }, [cases]);
  useEffect(() => {
    if (!open || cases || !cid) return;
    supabaseBrowser().from("cases").select("*").eq("client_id", cid).is("deleted_at", null).then(({ data }) => setCaseList(data ?? []));
  }, [open, cid, cases]);

  useEffect(() => {
    if (clientId || movement || clientQuery.trim().length < 2) { setClientOpts([]); return; }
    const t = setTimeout(async () => {
      const { data } = await supabaseBrowser().rpc("search_clients", { p_q: clientQuery, p_limit: 8 });
      setClientOpts(data ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [clientQuery, clientId, movement]);

  const save = async () => {
    if (!cid) return toast("Selecione o cliente.", "erro");
    const plain = text || htmlToText(html);
    if (!plain.trim() && !title.trim()) return toast("Escreva o andamento.", "erro");
    setSaving(true);
    const sb = supabaseBrowser();
    const payload = {
      title: title.trim() || null, category_id: category || null, case_id: caseId || null,
      occurred_at: fromLocalInputs(date, time), body_html: html, body_text: plain,
    };
    const res = movement
      ? await sb.from("movements").update(payload).eq("id", movement.id).select("id").single()
      : await sb.from("movements").insert({ ...payload, client_id: cid }).select("id").single();
    if (res.error) { setSaving(false); return toast(errMsg(res.error), "erro"); }
    if (files.length) {
      const up = await uploadDocuments(cid, files, { movementId: res.data.id, caseId: caseId || null });
      if (up.errors.length) toast("Alguns anexos falharam: " + up.errors.join("; "), "erro");
    }
    setSaving(false);
    toast(movement ? "Andamento atualizado. A versão anterior foi preservada." : "Andamento registrado.");
    onSaved?.();
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} wide title={movement ? "Editar andamento" : "Registrar andamento"}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <div className="grid gap-4 sm:grid-cols-6">
        {!clientId && !movement && (
          <div className="relative sm:col-span-6">
            <Field label="Cliente *">
              {client ? (
                <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm">
                  {client.full_name}<button className="text-xs text-brand" onClick={() => setClient(null)}>trocar</button>
                </div>
              ) : (
                <Input autoFocus placeholder="Digite o nome, CPF ou telefone…" value={clientQuery} onChange={(e) => setClientQuery(e.target.value)} />
              )}
            </Field>
            {!client && clientOpts.length > 0 && (
              <div className="absolute z-10 mt-1 w-full rounded-lg border border-line bg-surface shadow-lg">
                {clientOpts.map((c) => (
                  <button key={c.id} className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => { setClient(c); setClientOpts([]); }}>
                    {c.full_name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <Field label="Data" className="sm:col-span-2"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Horário" className="sm:col-span-1"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        <Field label="Categoria" className="sm:col-span-3">
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">— Sem categoria —</option>
            {categories.filter((c) => c.active || c.id === category).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Título (opcional)" className="sm:col-span-4"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Indeferimento administrativo" /></Field>
        <Field label="Processo/requerimento" className="sm:col-span-2">
          <Select value={caseId} onChange={(e) => setCaseId(e.target.value)} disabled={!cid}>
            <option value="">Geral do cliente</option>
            {caseList.map((k) => <option key={k.id} value={k.id}>{k.title}{k.process_number ? ` · ${k.process_number}` : ""}</option>)}
          </Select>
        </Field>
        <div className="sm:col-span-6">
          <span className="mb-1 block text-xs font-medium text-muted">Descrição</span>
          <RichEditor value={html} onChange={(h, t) => { setHtml(h); setText(t); }} placeholder="Descreva o que foi feito, orientado ou recebido…" />
        </div>
        <div className="sm:col-span-6">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-brand">
            <Paperclip className="size-4" /> Anexar arquivos
            <input type="file" multiple className="hidden" onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])])} />
          </label>
          {files.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {files.map((f, i) => (
                <li key={i} className="flex items-center justify-between rounded bg-surface-2 px-2 py-1">
                  <span className="truncate">{f.name} <span className="text-muted">({fmtBytes(f.size)})</span></span>
                  <button className="text-xs text-red-600" onClick={() => setFiles(files.filter((_, j) => j !== i))}>remover</button>
                </li>
              ))}
            </ul>
          )}
          {movement && <p className="mt-2 text-xs text-muted">Ao salvar, a versão atual fica guardada no histórico de edições.</p>}
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------
// Histórico de edições de um andamento
// ------------------------------------------------------------------
function RevisionsModal({ movement, onClose }: { movement: Movement | null; onClose: () => void }) {
  const { byId } = useApp();
  const [revs, setRevs] = useState<{ id: string; title: string | null; body_html: string; edited_at: string; edited_by: string; occurred_at: string }[] | null>(null);
  useEffect(() => {
    if (!movement) return;
    setRevs(null);
    supabaseBrowser().from("movement_revisions").select("*").eq("movement_id", movement.id).order("edited_at", { ascending: false })
      .then(({ data }) => setRevs(data ?? []));
  }, [movement]);
  return (
    <Modal open={!!movement} onClose={onClose} wide title="Versões anteriores do andamento">
      {!revs ? <Spinner /> : revs.length === 0 ? <p className="text-sm text-muted">Sem edições.</p> : (
        <ol className="space-y-4">
          {revs.map((r) => (
            <li key={r.id} className="rounded-lg border border-line p-3">
              <div className="mb-2 text-xs text-muted">
                Substituída em {fmtDateTime(r.edited_at)} por {byId.user(r.edited_by)?.full_name ?? "—"} · data original do registro: {fmtDateTime(r.occurred_at)}
              </div>
              {r.title && <div className="font-medium">{r.title}</div>}
              <RichView html={r.body_html} />
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------
// Linha do tempo
// ------------------------------------------------------------------
export function Timeline({ clientId, cases, onChanged, openNew, setOpenNew }: {
  clientId: string; cases: Case[]; onChanged?: () => void; openNew: boolean; setOpenNew: (v: boolean) => void;
}) {
  const { categories, team, byId, can, me } = useApp();
  const toast = useToast();
  const [items, setItems] = useState<Movement[] | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [asc, setAsc] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [author, setAuthor] = useState("");
  const [caseF, setCaseF] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [revOf, setRevOf] = useState<Movement | null>(null);
  const [deleting, setDeleting] = useState<Movement | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    let query = sb.from("movements").select("*").eq("client_id", clientId).order("occurred_at", { ascending: asc }).limit(1000);
    if (!showDeleted) query = query.is("deleted_at", null);
    if (cat) query = query.eq("category_id", cat);
    if (author) query = query.eq("author_id", author);
    if (caseF) query = query.eq("case_id", caseF);
    if (from) query = query.gte("occurred_at", fromLocalInputs(from, "00:00"));
    if (to) query = query.lte("occurred_at", fromLocalInputs(to, "23:59"));
    if (q.trim()) query = query.or(`body_text.ilike.%${q.trim().replace(/[%,()]/g, " ")}%,title.ilike.%${q.trim().replace(/[%,()]/g, " ")}%`);
    const [{ data, error }, d] = await Promise.all([
      query,
      sb.from("documents").select("*").eq("client_id", clientId).not("movement_id", "is", null).is("deleted_at", null),
    ]);
    if (error) toast(errMsg(error), "erro");
    setItems(data ?? []);
    setDocs(d.data ?? []);
  }, [clientId, asc, cat, author, caseF, from, to, q, showDeleted, toast]);

  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);

  const pinned = useMemo(() => (items ?? []).filter((m) => m.pinned && !m.deleted_at), [items]);
  const rest = useMemo(() => (items ?? []).filter((m) => !m.pinned || m.deleted_at), [items]);

  const togglePin = async (m: Movement) => {
    const { error } = await supabaseBrowser().rpc("toggle_movement_pin", { p_id: m.id, p_pinned: !m.pinned });
    if (error) toast(errMsg(error), "erro"); else load();
  };
  const doDelete = async () => {
    if (!deleting) return;
    if (!reason.trim()) return toast("Informe o motivo da exclusão.", "erro");
    const { error } = await supabaseBrowser().from("movements")
      .update({ deleted_at: new Date().toISOString(), delete_reason: reason.trim() }).eq("id", deleting.id);
    if (error) return toast(errMsg(error), "erro");
    toast("Andamento excluído. O registro permanece na auditoria.");
    setDeleting(null); setReason(""); load(); onChanged?.();
  };
  const restore = async (m: Movement) => {
    const { error } = await supabaseBrowser().from("movements").update({ deleted_at: null, delete_reason: null }).eq("id", m.id);
    if (error) toast(errMsg(error), "erro"); else { toast("Andamento restaurado."); load(); onChanged?.(); }
  };
  const openDoc = async (d: Doc) => {
    try { window.open(await signedUrl(d.storage_path), "_blank", "noopener"); } catch (e) { toast(errMsg(e), "erro"); }
  };

  const canEdit = (m: Movement) => m.author_id === me.id || can("delete_movements") || can("manage_team");

  const Item = (m: Movement) => {
    const c = byId.category(m.category_id);
    const k = cases.find((x) => x.id === m.case_id);
    const att = docs.filter((d) => d.movement_id === m.id);
    return (
      <li key={m.id} className="relative pl-8">
        <span className="absolute left-[7px] top-1.5 size-3 rounded-full border-2 border-surface ring-2" style={{ backgroundColor: c?.color ?? "var(--brand)", ["--tw-ring-color" as string]: (c?.color ?? "#8a6a3b") + "55" }} />
        <Card className={cx("p-4", m.pinned && !m.deleted_at && "border-brand/50 bg-brand/[0.03]", m.deleted_at && "opacity-60")}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="font-medium text-ink">{fmtDateTime(m.occurred_at)}</span>
                {c && <Badge color={c.color}>{c.name}</Badge>}
                {k && <Badge>{k.title}{k.process_number ? ` · ${k.process_number}` : ""}</Badge>}
                {m.pinned && !m.deleted_at && <span className="inline-flex items-center gap-1 text-brand"><Pin className="size-3" /> Fixado</span>}
                {m.deleted_at && <Badge color="#dc2626">Excluído</Badge>}
              </div>
              {m.title && <h3 className="mt-1 font-semibold">{m.title}</h3>}
            </div>
            <div className="no-print flex gap-0.5">
              {!m.deleted_at && <>
                <button title={m.pinned ? "Desafixar" : "Fixar no topo"} onClick={() => togglePin(m)} className="rounded p-1.5 text-muted hover:bg-surface-2 hover:text-ink">
                  {m.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                </button>
                {canEdit(m) && <button title="Editar" onClick={() => setEditing(m)} className="rounded p-1.5 text-muted hover:bg-surface-2 hover:text-ink"><Pencil className="size-4" /></button>}
                {can("delete_movements") && <button title="Excluir" onClick={() => setDeleting(m)} className="rounded p-1.5 text-muted hover:bg-surface-2 hover:text-red-600"><Trash2 className="size-4" /></button>}
              </>}
              {m.deleted_at && can("delete_movements") && <Button size="sm" onClick={() => restore(m)}><RotateCcw className="size-3" /> Restaurar</Button>}
            </div>
          </div>
          <RichView html={m.body_html} className="mt-2" />
          {att.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {att.map((d) => (
                <button key={d.id} onClick={() => openDoc(d)} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-xs hover:text-brand">
                  <Paperclip className="size-3" /> {d.name}
                </button>
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-x-3 text-xs text-muted">
            <span>Registrado por <span className="text-ink">{byId.user(m.author_id)?.full_name ?? "—"}</span></span>
            {m.edit_count > 0 && (
              <button className="no-print inline-flex items-center gap-1 hover:text-ink" onClick={() => setRevOf(m)}>
                <HistoryIcon className="size-3" /> editado {m.edit_count}× · última por {byId.user(m.updated_by)?.full_name ?? "—"}
              </button>
            )}
            {m.deleted_at && <span className="text-red-600">Excluído por {byId.user(m.deleted_by)?.full_name}: “{m.delete_reason}”</span>}
          </div>
        </Card>
      </li>
    );
  };

  return (
    <div>
      <div className="no-print mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto_auto_auto]">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input className="pl-9" placeholder="Pesquisar no histórico…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select value={author} onChange={(e) => setAuthor(e.target.value)} aria-label="Responsável">
          <option value="">Todos os responsáveis</option>
          {team.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </Select>
        {cases.length > 0 && (
          <Select value={caseF} onChange={(e) => setCaseF(e.target.value)} aria-label="Processo">
            <option value="">Todos os processos</option>
            {cases.map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}
          </Select>
        )}
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" title="De" />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" title="Até" />
        <Button onClick={() => setAsc(!asc)} title="Inverter ordem"><ArrowDownUp className="size-4" /> {asc ? "Mais antigos" : "Mais recentes"}</Button>
      </div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-sm text-muted">
          {items ? `${items.length} registro(s)` : ""}
          {can("delete_movements") && (
            <label className="inline-flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> mostrar excluídos
            </label>
          )}
        </div>
        <div className="flex gap-2">
          <Link href={`/clientes/${clientId}/imprimir`} target="_blank"><Button><FileDown className="size-4" /> Exportar PDF</Button></Link>
          <Button variant="primary" onClick={() => setOpenNew(true)}><Plus className="size-4" /> Novo andamento</Button>
        </div>
      </div>

      {!items ? <Spinner /> : items.length === 0 ? (
        <Card><Empty icon={<HistoryIcon className="size-8" />} title="Nenhum andamento encontrado">
          {q || cat || author || from || to ? "Ajuste os filtros." : "Registre o primeiro atendimento deste cliente."}
        </Empty></Card>
      ) : (
        <div className="relative">
          <div className="absolute bottom-2 left-3 top-2 w-px bg-line" />
          {pinned.length > 0 && <ol className="mb-6 space-y-3">{pinned.map(Item)}</ol>}
          <ol className="space-y-3">{rest.map(Item)}</ol>
        </div>
      )}

      <MovementModal open={openNew || !!editing} movement={editing} clientId={clientId} cases={cases}
        onClose={() => { setOpenNew(false); setEditing(null); }} onSaved={() => { load(); onChanged?.(); }} />
      <RevisionsModal movement={revOf} onClose={() => setRevOf(null)} />
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title="Excluir andamento"
        footer={<><Button onClick={() => setDeleting(null)}>Cancelar</Button><Button variant="danger" onClick={doDelete}>Excluir</Button></>}>
        <p className="mb-3 text-sm text-muted">O andamento deixará de aparecer na linha do tempo, mas continuará guardado na auditoria e poderá ser restaurado.</p>
        <Field label="Motivo da exclusão *"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}
